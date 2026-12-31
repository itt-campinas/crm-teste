// A porta aberta ao público: o que ela grava, o que recusa e como resiste a ataques.
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { FORMULARIOS } from '../netlify/lib/formularios.js'
import { responder } from '../netlify/lib/rotas.js'
import { AUTOR, LIMITES, origemAceita, receber, textoDaConfirmacao } from '../netlify/lib/site.js'
import { diasUteis, hojeAqui, protocolo } from '../src/dominio.js'
import { ENTIDADES } from '../src/entidades.js'
import { COMO_CONHECEU } from '../netlify/lib/formularios.js'
import { pool, recriarBanco } from './apoio.js'

const EU = 'eu@itt.test'
const SITE = 'https://site-piloto-toov.netlify.app'
let enviados = []
const carteiro = async (m) => { enviados.push(m) }
const base = (mais = {}) => ({ formulario: 'contato', envio: crypto.randomUUID(), segundos: 20, nome: 'Rita Nova', email: 'rita@exemplo.test', telefone: '(19) 99999-0000', aceite: true, assunto: 'Cursos', mensagem: 'Quando abre a turma?', conheceu: 'Instagram', ...mais })
async function enviar(corpo, { origem = SITE, metodo = 'POST', enviarEmail = carteiro } = {}) {
  const r = await receber(new Request('http://local/site/entrada', { method: metodo, headers: { origin: origem }, body: metodo === 'GET' ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }), () => pool, enviarEmail)
  return { status: r.status, ...(await r.json()) }
}
async function crm(metodo, caminho, corpo, enviarEmail = carteiro) {
  const r = await responder(new Request(`http://local/api/${caminho}`, { method: metodo, body: corpo && JSON.stringify(corpo) }), EU, pool, { enviar: enviarEmail })
  return { status: r.status, ...(await r.json()) }
}
const um = async (sql, ...v) => (await pool.query(sql, v)).rows[0]
const conta = async (t) => (await um(`SELECT count(*)::int AS n FROM ${t}`)).n
const ultima = () => um('SELECT e.*, t.id AS tarefa, t.versao, t.situacao, t.motivo, t.responsavel, t.prazo::text, t.descricao FROM entradas e JOIN tarefas t ON t.entrada_id = e.id ORDER BY e.id DESC LIMIT 1')

before(recriarBanco)
beforeEach(async () => {
  enviados = []
  await recriarBanco()
  await pool.query("INSERT INTO usuarios (email, nome, perfil) VALUES ($1, 'Eu', 'Administrador')", [EU])
})
after(() => pool.end())

test('site: contato novo vira ficha, entrada, tarefa e e-mail com protocolo', async () => {
  const r = await enviar(base())
  const e = await ultima()
  assert.deepEqual([r.status, r.protocolo], [201, protocolo(e.id)])
  assert.deepEqual([e.canal, e.assunto, e.autor, e.situacao, e.responsavel, e.prazo], ['Site', 'Cursos', AUTOR, 'Aberta', null, diasUteis(hojeAqui(), 2)])
  assert.match(e.conteudo, /^Quando abre a turma\?\nAssunto escolhido: Cursos\nComo conheceu o ITT: Instagram$/)
  const p = await um('SELECT * FROM pessoas WHERE id = $1', e.pessoa_id)
  assert.deepEqual([p.nome, p.email, p.origem, p.papeis, p.pode_contatar], ['Rita Nova', 'rita@exemplo.test', 'Instagram', ['Lead'], null])
  assert.equal(enviados.length, 1)
  assert.deepEqual([enviados[0].to.address, enviados[0].publico, enviados[0].headers['Auto-Submitted']], ['rita@exemplo.test', true, 'auto-replied'])
  assert.ok(enviados[0].subject.includes(r.protocolo) && enviados[0].text.includes('até 2 dias úteis'))
  assert.ok(e.confirmada_em)
  assert.ok((await crm('GET', 'fila')).tarefas.find((t) => t.id === e.tarefa).entrada.confirmada)
})

const EXEMPLOS = {
  contato: [{}, 'Cursos'],
  voluntario: [{ areas: ['Educação e mentoria', 'Comunicação'], experiencia: 'Professora', tempo: 'Até 2 horas', dias: ['Segunda de manhã'], forma: 'A distância', maior: 'Sim', cidade: 'Campinas, SP' }, 'Voluntariado'],
  padrinho: [{ jovens: '2', inicio: 'Já', contato: 'WhatsApp', cidade: 'Campinas, SP' }, 'Doação'],
  parceiro: [{ empresa: 'Fábrica Teste', cargo: 'Diretora', apoio: ['Patrocínio de projeto'], cidade: 'Campinas, SP' }, 'Parceria'],
  doador: [{ pedido: ['Recibo da doação'], doacao: '30/12, R$ 50', contato: 'E-mail' }, 'Doação'],
}
test('site: os cinco formulários geram entrada com o assunto certo e todas as respostas', async () => {
  assert.deepEqual(Object.keys(EXEMPLOS), Object.keys(FORMULARIOS))
  for (const [formulario, [respostas, assunto]] of Object.entries(EXEMPLOS)) {
    const r = await enviar(base({ formulario, email: `${formulario}@exemplo.test`, ...respostas }))
    assert.equal(r.status, 201, formulario)
    const e = await ultima()
    assert.equal(e.assunto, assunto)
    for (const v of Object.values(respostas).flat()) assert.ok(e.conteudo.includes(v), `${formulario}: ${v}`)
  }
  assert.equal(await conta('empresas'), 2, 'parceiro não cria empresa')
})

test('site: toda resposta de "Como conheceu" existe na lista de origens da ficha', () => {
  const origens = ENTIDADES.pessoas.campos.find((c) => c.nome === 'origem').opcoes
  for (const o of Object.values(COMO_CONHECEU)) assert.ok(origens.includes(o), o)
})

test('site: quem já tem ficha não a tem alterada, e a tarefa vai para quem cuida dela', async () => {
  await pool.query("UPDATE pessoas SET responsavel = $1 WHERE nome = 'Ana Exemplo'", [EU])
  const antes = await um("SELECT * FROM pessoas WHERE nome = 'Ana Exemplo'")
  const n = await conta('pessoas')
  const r = await enviar(base({ nome: 'Impostor', email: 'ANA@example.com' }))
  const e = await ultima()
  assert.deepEqual([e.pessoa_id, e.responsavel, await conta('pessoas')], [antes.id, EU, n])
  assert.deepEqual(await um('SELECT * FROM pessoas WHERE id = $1', antes.id), antes)
  assert.match(e.conteudo, /Nome informado: Impostor\nCelular informado: \(19\) 99999-0000$/)
  // A resposta é igual à de um desconhecido: não revela que a ficha existe.
  assert.deepEqual(Object.keys(r), Object.keys(await enviar(base({ email: 'zoe@exemplo.test' }))))
})

test('site: só notícias fica registrado, mas não ocupa a fila', async () => {
  const doador = (pedido) => base({ formulario: 'doador', pedido, contato: 'E-mail' })
  assert.equal((await enviar(doador(['Notícias dos projetos']))).semPrazo, true)
  const e = await ultima()
  assert.deepEqual([e.situacao, e.motivo], ['Cancelada', 'Pediu só notícias: não há o que responder.'])
  assert.doesNotMatch(enviados[0].text, /dias úteis/)
  await enviar(doador(['Notícias dos projetos', 'Recibo da doação']))
  assert.equal((await ultima()).situacao, 'Aberta')
})

test('site: envio repetido ou simultâneo não duplica nada', async () => {
  const corpo = base()
  const rs = await Promise.all([1, 2, 3].map(() => enviar(corpo)))
  assert.deepEqual([new Set(rs.map((r) => r.protocolo)).size, await conta('entradas'), enviados.length], [1, 1, 1])
  await Promise.all([1, 2, 3].map(() => enviar(base({ email: 'junto@exemplo.test' }))))
  assert.equal((await um("SELECT count(*)::int AS n FROM pessoas WHERE email = 'junto@exemplo.test'")).n, 1)
})

test('site: recusa campos inválidos e diz quais', async () => {
  const r = await enviar(base({ nome: ' ', email: 'semarroba', telefone: '123', aceite: false, mensagem: '', envio: 'x' }))
  assert.deepEqual([r.status, Object.keys(r.erros).sort()], [422, ['aceite', 'email', 'envio', 'mensagem', 'nome', 'telefone']])
  for (const email of ['a@b.c,d@e.f', 'a@b.c\nBcc: x@y.z', '"x" <a@b.c>', 'a@b']) assert.equal((await enviar(base({ email }))).status, 422, email)
  for (const formulario of ['inscricao', '__proto__', 'constructor', undefined, 5]) assert.equal((await enviar(base({ formulario }))).status, 422)
  assert.equal((await enviar(base({ mensagem: 'x'.repeat(2001) }))).status, 422)
  assert.equal(await conta('entradas'), 0)
})

test('site: só aceita envio, e só do endereço do site', async () => {
  for (const o of [SITE, 'https://deploy-preview-7--site-piloto-toov.netlify.app', 'https://www.institutotadao-itt.org.br']) assert.ok(origemAceita(o), o)
  for (const o of [null, '', 'null', 'http://site-piloto-toov.netlify.app', 'https://site-piloto-toov.netlify.app.mau.com', 'https://mau.com/https://site-piloto-toov.netlify.app', 'https://xsite-piloto-toov.netlify.app', 'https://institutotadao-ittXorg.br']) {
    assert.ok(!origemAceita(o), o)
  }
  assert.equal((await enviar(base(), { origem: 'https://mau.com' })).status, 403)
  assert.equal((await enviar(null, { metodo: 'GET' })).status, 405)
  for (const lixo of ['', '{', 'null', '[]', '"oi"']) assert.equal((await enviar(lixo)).status, 400, lixo)
  assert.equal((await enviar(JSON.stringify(base({ lixo: 'x'.repeat(40_000) })))).status, 413)
  assert.equal(await conta('entradas'), 0)
})

test('site: robô recebe um "deu certo", e nada é gravado', async () => {
  for (const r of [{ sobrenome2: 'x' }, { segundos: 1 }, { segundos: undefined }]) {
    const x = await enviar(base(r))
    assert.deepEqual([x.status, x.protocolo], [201, undefined])
  }
  assert.deepEqual([await conta('entradas'), enviados.length], [0, 0])
})

// Os mesmos ataques, na porta pública e nas telas de quem está dentro.
const ATAQUES = [
  "'; DROP TABLE pessoas; --", "' OR '1'='1", "Robert'); DELETE FROM entradas; --", '$1', '${1+1}', '\\', '%_%', "$$; TRUNCATE pessoas CASCADE; $$", '<script>alert(1)</script>', 'a\0b', '\u2028x',
]
test('ataques: SQL e código digitados em qualquer campo são guardados como texto, e as tabelas continuam lá', async () => {
  const tabelas = async () => (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1")).rows.map((t) => t.table_name)
  const antes = await tabelas()
  const pessoas = await conta('pessoas')
  let i = 0
  for (const a of ATAQUES) {
    const r = await enviar(base({ nome: a, email: `ataque${i++}@exemplo.test`, mensagem: a, assunto: a, conheceu: a, extra: a, [a]: a }))
    assert.equal(r.status, 201, JSON.stringify(a))
    const e = await ultima()
    const p = await um('SELECT nome FROM pessoas WHERE id = $1', e.pessoa_id)
    const guardado = a.replace(/[\0\u2028]/g, ' ').trim()
    assert.equal(p.nome, guardado)
    assert.ok(e.conteudo.startsWith(`${guardado}\n`), JSON.stringify(e.conteudo))
    // Por dentro: ficha, conversa e identificação no endereço.
    if (!a.includes('\0')) {
      assert.equal((await crm('POST', 'pessoas', { nome: a, email: '', telefone: '', papeis: [], observacoes: a })).ficha?.observacoes, a.trim())
      assert.equal((await crm('POST', 'registros', { envio: crypto.randomUUID(), pessoa_id: e.pessoa_id, canal: 'E-mail', data: hojeAqui(), resumo: a, concluir: [], pendencia: 'nao' })).status, 201)
    }
    assert.equal((await crm('GET', `pessoas/${encodeURIComponent(`1${a}`)}`)).status, 404)
    for (const campo of ['envio', 'email']) assert.equal((await enviar(base({ [campo]: a }))).status, 422)
  }
  assert.deepEqual(await tabelas(), antes)
  assert.ok(await conta('pessoas') > pessoas)
})

test('ataques: o e-mail automático não repete nada do que foi digitado', async () => {
  await enviar(base({ nome: 'Compre em golpe.example', mensagem: 'http://golpe.example', email: 'vitima@exemplo.test' }))
  assert.doesNotMatch(JSON.stringify(enviados), /golpe/)
  assert.deepEqual(Object.keys(enviados[0]).sort(), ['headers', 'publico', 'subject', 'text', 'to'])
  assert.equal(enviados[0].text, textoDaConfirmacao(protocolo((await ultima()).id), false).text)
})

test('ataques: enxurrada respeita os limites de e-mail e de entradas', async () => {
  for (let n = 0; n < LIMITES.porEndereco + 2; n++) assert.equal((await enviar(base({ email: 'alvo@exemplo.test' }))).status, 201)
  assert.equal(enviados.length, LIMITES.porEndereco)
  assert.equal((await ultima()).confirmada_em, null)
  assert.equal((await crm('GET', 'fila')).tarefas.filter((t) => t.entrada).at(-1).entrada.confirmada, false)
  for (let n = 0; n < LIMITES.confirmacoes; n++) await enviar(base({ email: `m${n}@exemplo.test` }))
  assert.equal(enviados.length, LIMITES.confirmacoes)
  const faltam = LIMITES.entradas - await conta('entradas')
  for (let n = 0; n < faltam; n++) assert.equal((await enviar(base({ email: `z${n}@exemplo.test` }))).status, 201)
  assert.equal((await enviar(base({ email: 'fim@exemplo.test' }))).status, 429)
  assert.equal(await conta('entradas'), LIMITES.entradas)
})

test('site: se o e-mail falhar, a entrada continua valendo e a tarefa avisa', async () => {
  const r = await enviar(base(), { enviarEmail: async () => { throw new Error('fora do ar') } })
  assert.equal(r.status, 201)
  const e = await ultima()
  assert.deepEqual([e.situacao, e.confirmada_em], ['Aberta', null])
})

// ---- Responder por e-mail ----

test('responder: envia, registra a conversa e conclui a tarefa', async () => {
  await enviar(base())
  const e = await ultima()
  enviados = []
  const corpo = { envio: crypto.randomUUID(), versao: e.versao, texto: ' A turma abre em março. ' }
  assert.equal((await crm('POST', `responder/${e.tarefa}`, corpo)).status, 201)
  assert.deepEqual([enviados.length, enviados[0].to.address, enviados[0].publico], [1, 'rita@exemplo.test', true])
  assert.ok(enviados[0].subject.includes(protocolo(e.id)))
  assert.match(enviados[0].text, /^A turma abre em março\.\n\nEu\nInstituto Tadao Takahashi\n\nEm .* você nos escreveu:\n> Quando abre a turma\?/)
  assert.deepEqual([(await ultima()).situacao, (await ultima()).responsavel], ['Concluída', EU])
  const c = await um('SELECT * FROM interacoes ORDER BY id DESC LIMIT 1')
  assert.deepEqual([c.canal, c.resumo, c.autor, c.entrada_id], ['E-mail', 'A turma abre em março.', EU, e.id])
  assert.equal((await crm('GET', 'cadastros')).entradas[0].situacao, 'Respondida')
  // Clicar duas vezes não manda duas mensagens, e tarefa já concluída não é respondida de novo.
  assert.equal((await crm('POST', `responder/${e.tarefa}`, corpo)).repetido, true)
  assert.equal((await crm('POST', `responder/${e.tarefa}`, { ...corpo, envio: crypto.randomUUID() })).status, 409)
  assert.equal(enviados.length, 1)
})

test('responder: dois cliques ao mesmo tempo mandam uma só mensagem', async () => {
  await enviar(base())
  const e = await ultima()
  enviados = []
  const corpo = { envio: crypto.randomUUID(), versao: e.versao, texto: 'Oi.' }
  await Promise.all([1, 2].map(() => crm('POST', `responder/${e.tarefa}`, corpo)))
  await Promise.all([1, 2].map(() => crm('POST', `responder/${e.tarefa}`, { ...corpo, envio: crypto.randomUUID() })))
  assert.equal(enviados.length, 1)
})

test('responder: se o envio falhar, nada é gravado e a tarefa continua aberta', async () => {
  await enviar(base())
  const e = await ultima()
  const corpo = { envio: crypto.randomUUID(), versao: e.versao, texto: 'Oi.' }
  const falha = (props) => async () => { throw Object.assign(new Error('x'), props) }
  assert.equal((await crm('POST', `responder/${e.tarefa}`, corpo, falha({}))).status, 502)
  assert.equal((await crm('POST', `responder/${e.tarefa}`, corpo, falha({ semConta: true }))).status, 503)
  assert.deepEqual([(await ultima()).situacao, (await ultima()).versao, await conta('interacoes')], ['Aberta', e.versao, 0])
  assert.equal((await crm('POST', `responder/${e.tarefa}`, corpo)).status, 201)
})

test('responder: recusa texto vazio ou longo, pessoa sem e-mail e tarefa que não veio de entrada', async () => {
  await enviar(base())
  const e = await ultima()
  enviados = []
  const tentar = (texto, id = e.tarefa) => crm('POST', `responder/${id}`, { envio: crypto.randomUUID(), versao: e.versao, texto })
  for (const t of ['', '  ', 'x'.repeat(2001), null]) assert.equal((await tentar(t)).status, 422)
  assert.equal((await tentar('Oi.', 1)).status, 422)
  await pool.query('UPDATE pessoas SET email = NULL WHERE id = $1', [e.pessoa_id])
  assert.equal((await tentar('Oi.')).status, 422)
  assert.equal(enviados.length, 0)
})
