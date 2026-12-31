import { diasUteis, hojeAqui, protocolo } from '../../src/dominio.js'
import { INSTITUTO } from './avisos.js'
import { anotar, json, transacao } from './comum.js'
import { COMO_CONHECEU, FORMULARIOS, SO_NOTICIAS } from './formularios.js'

// A única porta do CRM aberta ao público. Só grava: nunca lê o cadastro nem conta a quem escreveu se já existe uma ficha.
export const AUTOR = 'Formulário do site'
const TAMANHO = 30_000
export const LIMITES = { entradas: 200, confirmacoes: 40, porEndereco: 3 } // por hora, por hora e por dia
const ORIGENS = [
  /^https:\/\/([a-z0-9-]+--)?site-piloto-toov\.netlify\.app$/, // o site e as suas prévias
  /^https:\/\/(www\.)?institutotadao-itt\.org\.br$/,
]
export const origemAceita = (origem) => ORIGENS.some((o) => o.test(origem ?? ''))

// Sem caracteres de controle, que o banco recusa e que serviriam para forjar linhas.
const limpar = (v) => (typeof v === 'string' ? v : '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\0-\x09\x0b-\x1f\x7f\u2028\u2029]/g, ' ').trim()
const linha = (v) => limpar(v).replace(/\s+/g, ' ')
const resposta = (v) => (Array.isArray(v) ? v.slice(0, 30).map(linha).filter(Boolean).join(', ') : limpar(v))
const grande = (s, n) => [...s].length > n

export function validarFormulario(r) {
  const f = Object.hasOwn(FORMULARIOS, r?.formulario ?? '') ? FORMULARIOS[r.formulario] : null
  if (!f) return { erros: { formulario: 'Formulário desconhecido.' } }
  const erros = {}
  const dados = { envio: r.envio, nome: linha(r.nome), email: linha(r.email).toLowerCase(), telefone: linha(r.telefone) || null, origem: null, linhas: [] }
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(r.envio ?? '')) erros.envio = 'Atualize a página e tente de novo.'
  if (!dados.nome) erros.nome = 'Escreva o seu nome.'
  else if (grande(dados.nome, 120)) erros.nome = 'Use no máximo 120 caracteres.'
  if (grande(dados.email, 200) || !/^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]+$/.test(dados.email)) erros.email = 'Confira o e-mail: falta o @ ou o domínio.'
  if (dados.telefone && (grande(dados.telefone, 30) || dados.telefone.replace(/\D/g, '').length < 10)) erros.telefone = 'Confira o número, com o DDD.'
  if (r.aceite !== true) erros.aceite = 'Para enviar, é preciso autorizar o uso dos dados.'
  for (const [nome, rotulo, obrigatorio] of f.campos) {
    const v = resposta(r[nome])
    if (!v && obrigatorio) erros[nome] = 'Responda a esta pergunta.'
    else if (grande(v, nome === 'mensagem' || nome === 'experiencia' ? 2000 : 500)) erros[nome] = 'O texto está longo demais.'
    else if (v) dados.linhas.push(rotulo ? `${rotulo}: ${v}` : v)
  }
  const conheceu = linha(r.conheceu)
  if (conheceu) {
    dados.origem = Object.hasOwn(COMO_CONHECEU, conheceu) ? COMO_CONHECEU[conheceu] : 'Outro'
    dados.linhas.push(`Como conheceu o ITT: ${conheceu.slice(0, 100)}`)
  }
  dados.assunto = f.assunto(r)
  dados.soNoticias = r.formulario === 'doador' && resposta(r.pedido) === SO_NOTICIAS
  return { dados, erros: Object.keys(erros).length ? erros : null }
}

const recusar = (texto, status, erros) => json({ erro: texto, erros }, status)
const MUITOS = 'Estamos recebendo mensagens demais agora. Tente mais tarde ou escreva para contato@institutotadao-itt.org.br.'

export async function receber(req, abrirBanco, enviar) {
  if (req.method !== 'POST') return recusar('Operação não disponível.', 405)
  if (!origemAceita(req.headers.get('origin'))) return recusar('Pedido recusado: origem desconhecida.', 403)
  if (Number(req.headers.get('content-length')) > TAMANHO) return recusar('O texto está longo demais.', 413)
  let r
  try {
    const texto = await req.text()
    if (texto.length > TAMANHO) return recusar('O texto está longo demais.', 413)
    r = JSON.parse(texto)
  } catch {
    return recusar('Pedido inválido.', 400)
  }
  if (!r || typeof r !== 'object' || Array.isArray(r)) return recusar('Pedido inválido.', 400)
  // Robôs preenchem o campo que as pessoas não veem ou enviam em um instante. Eles recebem um "deu certo" e nada é gravado.
  if (r.sobrenome2 || !(Number(r.segundos) >= 3)) return json({ recebido: true }, 201)
  const { dados, erros } = validarFormulario(r)
  if (erros) return recusar('Confira os campos indicados.', 422, erros)

  const pool = abrirBanco()
  const { entrada, repetido, cheio } = await gravar(pool, dados)
  if (cheio) return recusar(MUITOS, 429)
  if (!repetido) await confirmar(pool, entrada, dados, enviar)
  return json({ recebido: true, protocolo: protocolo(entrada), semPrazo: dados.soNoticias }, 201)
}

// Ficha, entrada e tarefa de responder: ou grava tudo, ou não grava nada.
const gravar = (pool, d) => transacao(pool, async (con) => {
  // Um formulário por vez: sem isso, dois envios juntos criariam duas fichas ou furariam o limite.
  await con.query("SELECT pg_advisory_xact_lock(hashtext('formularios do site'))")
  const { rows: [ja] } = await con.query('SELECT id FROM entradas WHERE envio = $1', [d.envio])
  if (ja) return { entrada: ja.id, repetido: true }
  const { rows: [{ n }] } = await con.query("SELECT count(*)::int AS n FROM entradas WHERE autor = $1 AND criado_em > now() - interval '1 hour'", [AUTOR])
  if (n >= LIMITES.entradas) return { cheio: true }

  const hoje = hojeAqui()
  let { rows: [pessoa] } = await con.query(
    `SELECT p.id, p.nome, (SELECT u.email FROM usuarios u WHERE u.email = p.responsavel AND u.ativo) AS responsavel
       FROM pessoas p WHERE lower(p.email) = $1 ORDER BY p.id LIMIT 1`, [d.email])
  const linhas = [...d.linhas]
  if (pessoa) {
    // A ficha que já existe não é alterada: qualquer um pode digitar o e-mail de outra pessoa. O que veio fica na mensagem.
    linhas.push(`Nome informado: ${d.nome}`)
    if (d.telefone) linhas.push(`Celular informado: ${d.telefone}`)
  } else {
    ;({ rows: [pessoa] } = await con.query(
      `INSERT INTO pessoas (nome, email, telefone, papeis, situacao, origem) VALUES ($1, $2, $3, '{Lead}', 'Em prospecção', $4) RETURNING id, responsavel`,
      [d.nome, d.email, d.telefone, d.origem ?? 'Formulário web']))
    await anotar(con, { registro: pessoa.id, acao: 'criou', usuario: AUTOR })
  }
  const conteudo = [...linhas.join('\n')].slice(0, 4000).join('')
  const { rows: [e] } = await con.query(
    "INSERT INTO entradas (envio, recebida_em, assunto, canal, conteudo, pessoa_id, autor) VALUES ($1, $2, $3, 'Site', $4, $5, $6) RETURNING id",
    [d.envio, hoje, d.assunto, conteudo, pessoa.id, AUTOR])
  const resumo = [...conteudo.replace(/\s+/g, ' ')]
  const descricao = `Responder (${d.assunto}): ${resumo.slice(0, 120).join('')}${resumo.length > 120 ? '…' : ''}`
  // Quem só pede notícias não espera resposta: fica registrado, mas não ocupa a fila.
  const motivo = d.soNoticias ? 'Pediu só notícias: não há o que responder.' : null
  const { rows: [t] } = await con.query(
    `INSERT INTO tarefas (pessoa_id, entrada_id, fila, descricao, responsavel, prazo_original, prazo, situacao, motivo)
     VALUES ($1, $2, 'Responder entradas', $3, $4, $5, $5, $6, $7) RETURNING id`,
    [pessoa.id, e.id, descricao, pessoa.responsavel, diasUteis(hoje, 2), motivo ? 'Cancelada' : 'Aberta', motivo])
  await anotar(con, { registro: pessoa.id, tarefa: t.id, assunto: descricao, acao: 'criou', usuario: AUTOR, motivo })
  return { entrada: e.id }
})

// O e-mail não repete nada do que a pessoa escreveu, nem o nome: senão, serviria para mandar propaganda a terceiros em nome do ITT.
export const textoDaConfirmacao = (numero, soNoticias) => ({
  subject: `[${numero}] Recebemos sua mensagem`,
  text: [
    'Olá!',
    soNoticias
      ? 'Recebemos o seu pedido e vamos enviar as notícias dos nossos projetos. Você pode pedir para não receber mais quando quiser.'
      : 'Recebemos o seu contato. Uma pessoa do instituto vai responder em até 2 dias úteis.',
    `Protocolo: ${numero}`,
    'Este é um aviso automático. Se você não entrou em contato conosco, desconsidere esta mensagem.',
    INSTITUTO,
  ].join('\n\n'),
})

// Se o e-mail falhar ou o limite for atingido, a entrada continua valendo, e a tarefa mostra que a confirmação não saiu.
async function confirmar(pool, entrada, { email, soNoticias }, enviar) {
  try {
    const { rows: [n] } = await pool.query(
      `SELECT (SELECT count(*)::int FROM entradas WHERE confirmada_em > now() - interval '1 hour') AS hora,
              (SELECT count(*)::int FROM entradas e JOIN pessoas p ON p.id = e.pessoa_id WHERE lower(p.email) = $1 AND e.confirmada_em > now() - interval '1 day') AS dia`, [email])
    if (n.hora >= LIMITES.confirmacoes || n.dia >= LIMITES.porEndereco) return
    await enviar({
      ...textoDaConfirmacao(protocolo(entrada), soNoticias), to: { name: '', address: email }, publico: true,
      headers: { 'Auto-Submitted': 'auto-replied', 'X-Auto-Response-Suppress': 'All' }, // outros robôs não respondem a este aviso
    })
    await pool.query('UPDATE entradas SET confirmada_em = now() WHERE id = $1', [entrada])
  } catch (erro) {
    console.error('Falha na confirmação:', erro.code ?? erro.message, erro.responseCode ?? '')
  }
}
