import nodemailer from 'nodemailer'
import { hojeAqui } from '../../src/dominio.js'
import { json, soExemplos } from './comum.js'

const dataBR = (iso) => iso.split('-').reverse().join('/')

export const INSTITUTO = 'Instituto Tadao Takahashi'
const CONTATO = 'contato@institutotadao-itt.org.br'

// Envia pelo Gmail. A conta e a senha de app ficam nas variáveis da Netlify, nunca no código.
// "publico": mensagem a quem escreveu ao ITT. Vai em nome do instituto, e a réplica volta para o endereço de contato.
export async function enviarPeloGmail({ publico = false, ...mensagem }) {
  const { EMAIL_USUARIO: user, EMAIL_SENHA: senha } = process.env
  if (!user || !senha) throw Object.assign(new Error('conta de envio ausente'), { semConta: true })
  await nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass: senha.replace(/\s/g, '') },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
  }).sendMail({ from: { name: publico ? INSTITUTO : 'CRM do ITT', address: user }, ...(publico && { replyTo: { name: INSTITUTO, address: CONTATO } }), ...mensagem })
}

const juntar = (partes) => partes.filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' e $1')
const contar = (n) => `${n} ${n === 1 ? 'tarefa aberta' : 'tarefas abertas'}`

export function montar(tarefas, hoje, endereco, total = contar(tarefas.length), semDono = [], ficticios = false, completar = 0) {
  const grupos = [
    ['SEM DONO, À ESPERA DE ALGUÉM', semDono],
    ['VENCIDAS', tarefas.filter((t) => t.prazo < hoje)],
    ['PARA HOJE', tarefas.filter((t) => t.prazo === hoje)],
    ['PRÓXIMAS', tarefas.filter((t) => t.prazo > hoje)],
  ].filter(([, lista]) => lista.length)
  return {
    subject: `CRM do ITT: ${total}`,
    text: [
      `Você tem ${total}.`,
      ...grupos.map(([titulo, lista]) =>
        [titulo, ...lista.map((t) => `Pessoa: ${t.nome}\nTarefa: ${t.descricao}\nPrazo: ${dataBR(t.prazo)}`)].join('\n\n')),
      // São muitas e sem urgência: uma a uma, esconderiam o que espera resposta.
      ...(completar ? [`Cadastros a completar: ${completar} sem dono.`] : []),
      `Para registrar a conversa ou adiar, abra a sua fila:\n${endereco}`,
      ...(ficticios ? ['Ambiente de teste, com pessoas fictícias.'] : []),
    ].join('\n\n'),
  }
}

const relatar = (erro) => console.error('Falha no envio do aviso:', erro.code ?? erro.message, erro.responseCode ?? '')

// O aviso vai só para quem pediu, com as próprias tarefas. Se falhar, nada muda na fila.
export async function avisarMe(pool, usuario, endereco, enviar) {
  const { rows } = await pool.query(
    `SELECT p.nome, t.descricao, t.prazo::text FROM tarefas t JOIN pessoas p ON p.id = t.pessoa_id
      WHERE t.responsavel = $1 AND t.situacao IN ('Aberta', 'Aguardando') ORDER BY t.prazo, t.id`, [usuario])
  if (!rows.length) return json({ erro: 'Você não tem tarefas abertas. Transfira uma para você e tente de novo.' }, 422)
  try {
    await enviar({ to: usuario, ...montar(rows, hojeAqui(), endereco, undefined, undefined, await soExemplos(pool)) })
  } catch (erro) {
    relatar(erro)
    if (erro.semConta) return json({ erro: 'O envio de e-mail ainda não foi configurado.' }, 503)
    const motivo = erro.code === 'EAUTH' ? 'O Gmail recusou a conta ou a senha de app.' : 'O serviço de e-mail não respondeu.'
    return json({ erro: `O aviso não foi enviado. ${motivo} As tarefas continuam na fila.` }, 502)
  }
  return json({ para: usuario })
}

// Resposta escrita por alguém da equipe a uma entrada.
export const montarResposta = ({ numero, texto, autor, recebida_em, conteudo }) => ({
  subject: `[${numero}] Resposta do ${INSTITUTO}`,
  text: [texto, `${autor}\n${INSTITUTO}`, `Em ${dataBR(recebida_em)}, você nos escreveu:\n${conteudo.split('\n').map((l) => `> ${l}`).join('\n')}`].join('\n\n'),
})

// Aviso da manhã: cada pessoa recebe uma só mensagem, com o que venceu ou vence hoje. Sem tarefa, sem mensagem.
// O dia só é marcado depois do envio: se falhar, a próxima execução tenta de novo.
export async function avisarEquipe(pool, endereco, enviar, hoje = hojeAqui()) {
  const { rows } = await pool.query(
    `SELECT t.responsavel, p.nome, t.descricao, t.prazo::text
       FROM tarefas t JOIN pessoas p ON p.id = t.pessoa_id JOIN usuarios u ON u.email = t.responsavel
      WHERE t.situacao IN ('Aberta', 'Aguardando') AND t.prazo <= $1 AND u.ativo
        AND u.ultimo_aviso IS DISTINCT FROM $1 AND u.email NOT LIKE '%@example.com'
      ORDER BY t.prazo, t.id`, [hoje])
  const pessoas = Map.groupBy(rows, (t) => t.responsavel)
  // O que passou a noite sem dono vai para os administradores, que fazem o papel de coordenador.
  const { rows: soltasTodas } = await pool.query(
    `SELECT t.fila, p.nome, t.descricao, t.prazo::text FROM tarefas t JOIN pessoas p ON p.id = t.pessoa_id
      WHERE t.responsavel IS NULL AND t.situacao IN ('Aberta', 'Aguardando')
        AND (t.criado_em AT TIME ZONE 'America/Sao_Paulo')::date < $1 ORDER BY t.prazo, t.id`, [hoje])
  const semDono = soltasTodas.filter((t) => t.fila !== 'Completar cadastro')
  const aCompletar = soltasTodas.length - semDono.length
  const { rows: administradores } = soltasTodas.length ? await pool.query(
    `SELECT email FROM usuarios WHERE perfil = 'Administrador' AND ativo
        AND ultimo_aviso IS DISTINCT FROM $1 AND email NOT LIKE '%@example.com'`, [hoje]) : { rows: [] }
  const coordenam = new Set(administradores.map((u) => u.email))
  const destinos = [...new Set([...pessoas.keys(), ...coordenam])]
  const ficticios = await soExemplos(pool)
  const resultados = await Promise.allSettled(destinos.map(async (email) => {
    const tarefas = pessoas.get(email) ?? []
    const soltas = coordenam.has(email) ? semDono : []
    const completar = coordenam.has(email) ? aCompletar : 0
    const n = tarefas.length
    const total = juntar([
      n && `${n} ${n === 1 ? 'tarefa' : 'tarefas'} para hoje`, soltas.length && `${soltas.length} sem dono`,
      completar && `${completar} ${completar === 1 ? 'cadastro' : 'cadastros'} a completar`,
    ])
    await enviar({ to: email, ...montar(tarefas, hoje, endereco, total, soltas, ficticios, completar) })
    await pool.query('UPDATE usuarios SET ultimo_aviso = $2 WHERE email = $1', [email, hoje])
  }))
  const falhas = resultados.filter((r) => r.status === 'rejected')
  for (const { reason } of falhas) relatar(reason)
  return { enviados: resultados.length - falhas.length, falhas: falhas.length }
}
