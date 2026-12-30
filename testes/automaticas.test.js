import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { somarDias, ultimoVencimento, verificarMensais } from '../netlify/lib/automaticas.js'
import { avisarEquipe } from '../netlify/lib/avisos.js'
import { responder } from '../netlify/lib/rotas.js'
import { hojeAqui } from '../src/dominio.js'
import { pool, recriarBanco } from './apoio.js'

const [ADM, A, B] = ['adm', 'a', 'b'].map((n) => `${n}@itt.test`)
const hoje = hojeAqui()
let ana

async function chamar(quem, metodo, caminho, corpo) {
  const r = await responder(new Request(`http://local/api/${caminho}`, { method: metodo, body: corpo && JSON.stringify(corpo) }), quem, pool)
  return { status: r.status, ...(await r.json()) }
}
const tarefasDe = async (id) => (await pool.query('SELECT * FROM tarefas WHERE pessoa_id = $1 AND (doacao_id IS NOT NULL OR mensal_de IS NOT NULL) ORDER BY id', [id])).rows
const doar = (mais = {}) => chamar(A, 'POST', 'doacoes', { recebida_em: hoje, tipo: 'Financeira', pessoa_id: ana, valor: 777, ...mais })
const entrada = (mais = {}) => chamar(A, 'POST', 'entradas', {
  envio: crypto.randomUUID(), assunto: 'Cursos', canal: 'E-mail', recebida_em: hoje, conteudo: 'Quero saber do curso.', prazo: hoje, pessoa_id: ana, ...mais,
})
const solta = async () => (await chamar(A, 'GET', 'fila')).tarefas.find((t) => !t.responsavel)

beforeEach(async () => {
  await recriarBanco()
  await pool.query("INSERT INTO usuarios (email, nome, perfil) VALUES ($1, 'Adm', 'Administrador'), ($2, 'A', 'Equipe'), ($3, 'B', 'Equipe')", [ADM, A, B])
  ana = (await pool.query("SELECT id FROM pessoas WHERE nome = 'Ana Exemplo'")).rows[0].id
})
after(() => pool.end())

test('sem dono: aparece para todos, e só um consegue pegar', async () => {
  assert.equal((await entrada()).status, 201)
  assert.equal((await chamar(B, 'GET', 'cadastros')).entradas[0].situacao, 'Sem dono')
  const t = await solta()
  const rs = await Promise.all([A, B].map((q) => chamar(q, 'POST', `pegar/${t.id}`, {})))
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409])
  assert.equal((await chamar(B, 'GET', 'cadastros')).entradas[0].situacao, 'Aguardando resposta')
  assert.equal((await chamar(A, 'POST', 'pegar/9999', {})).status, 409)
})

test('sem dono: atribuir dispensa motivo; cancelar exige motivo, mas não dono', async () => {
  await entrada()
  let t = await solta()
  const mudar = (mais) => chamar(ADM, 'PUT', `tarefas/${t.id}`, { versao: t.versao, situacao: 'Aberta', prazo: t.prazo, responsavel: '', motivo: '', ...mais })
  assert.deepEqual(Object.keys((await mudar({})).erros), ['responsavel'])
  assert.deepEqual(Object.keys((await mudar({ situacao: 'Cancelada' })).erros), ['motivo'])
  assert.equal((await mudar({ responsavel: B })).status, 200)
  t = (await chamar(A, 'GET', 'fila')).tarefas.find((x) => x.id === t.id)
  assert.equal(t.responsavel, B)
  assert.deepEqual(Object.keys((await mudar({ responsavel: A })).erros), ['motivo'])
  await entrada()
  t = await solta()
  assert.equal((await mudar({ situacao: 'Cancelada', motivo: 'Propaganda' })).status, 200)
  assert.equal((await chamar(B, 'GET', 'cadastros')).entradas[0].situacao, 'Encerrada sem resposta')
})

test('sem dono: quem responde fica como responsável', async () => {
  await entrada()
  const t = await solta()
  const r = await chamar(B, 'POST', 'registros', {
    envio: crypto.randomUUID(), pessoa_id: ana, canal: 'E-mail', data: hoje, resumo: 'Respondi.', concluir: [{ id: t.id, versao: t.versao }], pendencia: 'nao',
  })
  assert.equal(r.status, 201)
  assert.equal((await pool.query('SELECT responsavel FROM tarefas WHERE id = $1', [t.id])).rows[0].responsavel, B)
})

test('sem dono: depois de uma noite, o administrador é avisado, uma vez', async () => {
  await entrada()
  const enviados = []
  const enviar = async (m) => { enviados.push(m) }
  await avisarEquipe(pool, '', enviar, hoje)
  assert.equal(enviados.length, 0)
  const amanha = somarDias(hoje, 1)
  await avisarEquipe(pool, '', enviar, amanha)
  await avisarEquipe(pool, '', enviar, amanha)
  assert.deepEqual(enviados.map((m) => [m.to, m.subject]), [[ADM, 'CRM do ITT: 1 sem dono']])
  assert.match(enviados[0].text, /SEM DONO[^\n]*\n\nPessoa: Ana Exemplo\nTarefa: Responder/)
})

test('agradecer: a doação cria a tarefa, e a conversa marca a doação', async () => {
  await pool.query('UPDATE pessoas SET responsavel = $1 WHERE id = $2', [B, ana])
  const d = await doar()
  assert.deepEqual([d.status, d.agradecimento], [201, 'criada'])
  const [t] = await tarefasDe(ana)
  assert.deepEqual([t.fila, t.responsavel, t.situacao], ['Agradecer', B, 'Aberta'])
  assert.doesNotMatch(t.descricao, /777/)
  await chamar(B, 'POST', 'registros', {
    envio: crypto.randomUUID(), pessoa_id: ana, canal: 'Telefone', data: hoje, resumo: 'Agradeci.', concluir: [{ id: t.id, versao: t.versao }], pendencia: 'nao',
  })
  const feita = (await chamar(ADM, 'GET', 'cadastros')).doacoes.find((x) => x.id === d.ficha.id)
  assert.deepEqual([feita.agradecida, feita.agradecida_por, feita.versao], [true, 'B', 2])
})

test('agradecer: marcar a doação encerra a tarefa; antiga, agradecida ou sem contato não cria', async () => {
  const d = await doar()
  await chamar(A, 'PUT', `doacoes/${d.ficha.id}`, { ...d.ficha, agradecida: true })
  assert.deepEqual((await tarefasDe(ana)).map((t) => t.situacao), ['Cancelada'])
  assert.equal((await doar({ recebida_em: somarDias(hoje, -31) })).agradecimento, null)
  assert.equal((await doar({ agradecida: true })).agradecimento, null)
  assert.equal((await tarefasDe(ana)).length, 1)
  const { rows: [empresa] } = await pool.query("SELECT id FROM empresas WHERE nome = 'Escola Exemplo'")
  const daEmpresa = { pessoa_id: null, empresa_id: empresa.id }
  assert.equal((await doar(daEmpresa)).agradecimento, 'sem contato')
  await pool.query('UPDATE pessoas SET empresa_id = $1 WHERE id = $2', [empresa.id, ana])
  assert.equal((await doar(daEmpresa)).agradecimento, 'criada')
})

test('mensal: uma tarefa por falta, que se encerra quando a doação chega', async () => {
  await pool.query("UPDATE pessoas SET mensal_dia = 10, mensal_desde = '2027-01-10' WHERE id = $1", [ana])
  assert.equal(await verificarMensais(pool, '2027-01-14'), 0) // ainda na tolerância
  assert.equal(await verificarMensais(pool, '2027-01-15'), 1)
  assert.equal(await verificarMensais(pool, '2027-01-16'), 0)
  assert.equal(await verificarMensais(pool, '2027-02-20'), 0) // a primeira continua aberta
  await pool.query("UPDATE tarefas SET situacao = 'Cancelada', motivo = 'x' WHERE mensal_de IS NOT NULL")
  assert.equal(await verificarMensais(pool, '2027-01-20'), 0)
  await pool.query("INSERT INTO doacoes (recebida_em, tipo, pessoa_id) VALUES ('2027-02-08', 'Financeira', $1)", [ana])
  assert.equal(await verificarMensais(pool, '2027-02-20'), 0) // doou dois dias antes da data
  assert.equal(await verificarMensais(pool, '2027-03-20'), 1)
  await pool.query("UPDATE tarefas SET mensal_de = $1 WHERE situacao = 'Aberta' AND mensal_de IS NOT NULL", [hoje])
  await doar({ agradecida: true })
  assert.equal((await tarefasDe(ana)).at(-1).motivo, 'A doação chegou.')
})

test('mensal: datas e preenchimento', async () => {
  assert.deepEqual([ultimoVencimento(31, '2027-03-05'), ultimoVencimento(10, '2027-01-03'), ultimoVencimento(10, '2027-01-15'), ultimoVencimento(31, '2027-01-04')],
    ['2027-02-28', '2026-12-10', '2027-01-10', '2026-11-30'])
  const ficha = (await chamar(A, 'GET', 'cadastros')).pessoas.find((p) => p.id === ana)
  const erros = async (mais) => Object.keys((await chamar(A, 'PUT', `pessoas/${ana}`, { ...ficha, ...mais })).erros ?? {})
  assert.deepEqual(await erros({ mensal_dia: 32 }), ['mensal_dia'])
  assert.deepEqual(await erros({ mensal_dia: 5 }), ['mensal_desde'])
  assert.deepEqual(await erros({ mensal_valor: 50 }), ['mensal_dia'])
  assert.deepEqual(await erros({ mensal_dia: '5', mensal_desde: hoje, mensal_valor: '50' }), [])
  const vista = (await chamar(A, 'GET', 'cadastros')).pessoas.find((p) => p.id === ana)
  assert.deepEqual([vista.mensal_dia, vista.mensal_valor, vista.ocultos], [5, null, ['mensal_valor']])
})

test('completar cadastro: conclui sem conversa, sem mudar o último contato, e exige dizer o que foi feito', async () => {
  const { rows: [t] } = await pool.query(
    `INSERT INTO tarefas (pessoa_id, fila, descricao, prazo_original, prazo) VALUES ($1, 'Completar cadastro', 'Falta o telefone', $2, $2) RETURNING id, versao`, [ana, hoje])
  const concluir = (corpo) => chamar(B, 'POST', `concluir/${t.id}`, corpo)
  const contato = async () => (await chamar(ADM, 'GET', 'cadastros')).pessoas.find((p) => p.id === ana).ultimo_contato
  const antes = await contato()
  assert.equal((await concluir({ versao: t.versao, nota: ' ' })).status, 422)
  assert.equal((await concluir({ versao: t.versao, nota: 'x'.repeat(501) })).status, 422)
  assert.equal((await concluir({ versao: t.versao + 1, nota: 'Feito' })).status, 409)
  assert.equal((await concluir({ versao: t.versao, nota: 'Dado não localizado' })).status, 200)
  assert.equal((await concluir({ versao: t.versao, nota: 'De novo' })).status, 409)
  const { rows: [depois] } = await pool.query('SELECT situacao, responsavel, motivo, conclusao_id FROM tarefas WHERE id = $1', [t.id])
  assert.deepEqual(depois, { situacao: 'Concluída', responsavel: B, motivo: 'Dado não localizado', conclusao_id: null })
  assert.equal(await contato(), antes)
  // O próprio banco recusa o atalho nas outras filas.
  await assert.rejects(pool.query("UPDATE tarefas SET fila = 'Agradecer' WHERE id = $1", [t.id]), /tarefas_concluida/)
})
