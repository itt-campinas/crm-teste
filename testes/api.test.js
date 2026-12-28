// Precisa de um Postgres vazio em DATABASE_URL.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { getDatabase } from '@netlify/database'
import { responder } from '../netlify/lib/rotas.js'
import { hojeAqui } from '../src/dominio.js'

const { pool } = getDatabase({ connectionString: process.env.DATABASE_URL })
const EU = 'teste@example.com'
const hoje = hojeAqui()
const daqui = (n) => new Date(Date.parse(hoje) + n * 864e5).toISOString().slice(0, 10)
const pasta = new URL('../netlify/database/migrations/', import.meta.url)
const base = { nome: 'Fábio Exemplo', email: 'fabio@example.com', telefone: '', papel: 'Lead', situacao: 'Ativo', pode_contatar: true, observacoes: '' }

async function chamar(metodo, caminho, corpo, usuario = EU) {
  const req = new Request(`http://local/api/${caminho}`, { method: metodo, body: corpo && JSON.stringify(corpo) })
  const r = await responder(req, usuario, pool)
  return { status: r.status, ...(await r.json()) }
}
const total = async (tabela) => (await pool.query(`SELECT count(*)::int AS n FROM ${tabela}`)).rows[0].n
const tarefa = async (nome) => (await chamar('GET', 'fila')).tarefas.find((t) => t.nome.startsWith(nome))
const registro = (t, mais = {}) => ({
  envio: crypto.randomUUID(), pessoa_id: t.pessoa_id, canal: 'Telefone', data: hoje, resumo: 'Conversamos.',
  concluir: [{ id: t.id, versao: t.versao }], pendencia: 'nao', ...mais,
})
const passo = (mais = {}) => ({ pendencia: 'sim', proxima: { descricao: 'Ligar de novo', responsavel: EU, prazo: daqui(3), ...mais } })

beforeEach(async () => {
  await pool.query('DROP TABLE IF EXISTS tarefas, interacoes, usuarios, pessoas, historico')
  for (const f of readdirSync(pasta).sort()) await pool.query(readFileSync(new URL(f, pasta), 'utf8'))
  await chamar('GET', 'fila')
})
after(() => pool.end())

test('sem login nada é lido nem gravado', async () => {
  for (const [m, c, d] of [['GET', 'pessoas'], ['GET', 'pessoas/1'], ['GET', 'fila'], ['POST', 'pessoas', base], ['PUT', 'pessoas/1', base],
    ['DELETE', 'pessoas/1', { versao: 1 }], ['POST', 'registros', {}], ['PUT', 'tarefas/1', {}]]) {
    const r = await chamar(m, c, d, null)
    assert.deepEqual([r.status, Object.keys(r)], [401, ['status', 'erro']], `${m} ${c}`)
  }
})

test('pessoas: cria, altera, registra o histórico e exclui', async () => {
  const { status, pessoa } = await chamar('POST', 'pessoas', base)
  assert.deepEqual([status, pessoa.telefone], [201, null])
  assert.equal((await chamar('PUT', `pessoas/${pessoa.id}`, { ...base, situacao: 'Inativo', versao: 1 })).pessoa.versao, 2)
  const { historico } = await chamar('GET', `pessoas/${pessoa.id}`)
  assert.deepEqual(historico.map((h) => h.acao), ['alterou', 'criou'])
  assert.deepEqual(historico[0].mudancas, { situacao: { de: 'Ativo', para: 'Inativo' } })
  assert.equal((await chamar('DELETE', `pessoas/${pessoa.id}`, { versao: 2 })).status, 200)
  assert.equal((await chamar('PUT', `pessoas/${pessoa.id}`, { ...base, versao: 2 })).status, 404)
})

test('pessoas: duas gravações simultâneas, só uma vale', async () => {
  const [ana] = (await chamar('GET', 'pessoas')).pessoas
  const rs = await Promise.all([1, 2].map((n) => chamar('PUT', `pessoas/${ana.id}`, { ...ana, telefone: `(19) 5555-020${n}` })))
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409])
})

test('pessoas: recusa dados inválidos e guarda código como texto', async () => {
  const r = await chamar('POST', 'pessoas', { ...base, nome: '  ', email: 'semarroba', papel: 'Outro' })
  assert.deepEqual([r.status, Object.keys(r.erros).sort()], [422, ['email', 'nome', 'papel']])
  assert.equal((await chamar('GET', 'pessoas/1%20OR%201=1')).status, 404)
  assert.equal((await chamar('PATCH', 'pessoas/1', {})).status, 404)
  const nome = `O'Neil <img src=x onerror=alert(1)>; DROP TABLE pessoas;--`
  assert.equal((await chamar('POST', 'pessoas', { ...base, nome })).pessoa.nome, nome)
})

test('fila: vencidas primeiro, e quem entra passa a fazer parte da equipe', async () => {
  const f = await chamar('GET', 'fila')
  assert.deepEqual(f.tarefas.map((t) => t.nome.split(' ')[0]), ['Ana', 'Bruno', 'Carla', 'Davi'])
  assert.ok(f.tarefas[0].prazo < hoje)
  assert.ok(f.equipe.some((u) => u.email === EU))
})

test('registro: grava a conversa, conclui a tarefa e cria o próximo passo', async () => {
  const ana = await tarefa('Ana')
  assert.equal((await chamar('POST', 'registros', registro(ana, passo()))).status, 201)
  const nova = await tarefa('Ana')
  assert.notEqual(nova.id, ana.id)
  assert.deepEqual([nova.descricao, nova.prazo, nova.prazo_original, nova.responsavel], ['Ligar de novo', daqui(3), daqui(3), EU])
  const r = await chamar('GET', `pessoas/${ana.pessoa_id}`)
  assert.equal(r.conversas[0].resumo, 'Conversamos.')
  assert.deepEqual(r.historico.map((h) => h.acao), ['criou', 'concluiu'])
})

test('registro: se o próximo passo falha, nada é gravado', async () => {
  const ana = await tarefa('Ana')
  const r = await chamar('POST', 'registros', registro(ana, passo({ responsavel: 'ninguem@example.com' })))
  assert.deepEqual([r.status, Object.keys(r.erros)], [422, ['responsavel']])
  assert.equal(await total('interacoes'), 0)
  assert.equal(await total('historico'), 0)
  assert.deepEqual(await tarefa('Ana'), ana)
})

test('registro: o mesmo envio repetido não duplica nada', async () => {
  const corpo = registro(await tarefa('Ana'), passo())
  const rs = await Promise.all([1, 2, 3].map(() => chamar('POST', 'registros', corpo)))
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 200, 201])
  assert.equal(await total('interacoes'), 1)
  assert.equal(await total('tarefas'), 5)
})

test('registro: exige dizer se ficou algo pendente', async () => {
  const ana = await tarefa('Ana')
  assert.deepEqual(Object.keys((await chamar('POST', 'registros', registro(ana, { pendencia: undefined }))).erros), ['pendencia'])
  assert.deepEqual(Object.keys((await chamar('POST', 'registros', registro(ana, passo({ prazo: daqui(-1) })))).erros), ['prazo'])
  assert.deepEqual(Object.keys((await chamar('POST', 'registros', registro(ana, { data: daqui(1) }))).erros), ['data'])
  assert.deepEqual(Object.keys((await chamar('POST', 'registros', registro(ana, { data: '2026-02-30' }))).erros), ['data'])
})

test('registro: não conclui tarefa de outra pessoa', async () => {
  const [ana, bruno] = [await tarefa('Ana'), await tarefa('Bruno')]
  assert.equal((await chamar('POST', 'registros', registro(ana, { concluir: [{ id: bruno.id, versao: bruno.versao }] }))).status, 404)
  assert.equal(await total('interacoes'), 0)
})

test('tarefa: adiar guarda o prazo original, o autor e o motivo', async () => {
  const ana = await tarefa('Ana')
  const corpo = { ...ana, prazo: daqui(5), responsavel: EU, motivo: 'Ela pediu' }
  assert.deepEqual(Object.keys((await chamar('PUT', `tarefas/${ana.id}`, { ...corpo, motivo: ' ' })).erros), ['motivo'])
  assert.equal((await chamar('PUT', `tarefas/${ana.id}`, corpo)).status, 200)
  const nova = await tarefa('Ana')
  assert.deepEqual([nova.prazo, nova.prazo_original, nova.responsavel], [daqui(5), ana.prazo_original, EU])
  const [h] = (await chamar('GET', `pessoas/${ana.pessoa_id}`)).historico
  assert.deepEqual([h.motivo, Object.keys(h.mudancas).sort()], ['Ela pediu', ['prazo', 'responsavel']])
  assert.equal((await chamar('PUT', `tarefas/${ana.id}`, corpo)).status, 409)
  assert.equal((await chamar('POST', 'registros', registro(ana))).status, 409)
})

test('tarefa: cancelada sai da fila; excluir a pessoa leva as tarefas dela', async () => {
  const [ana, bruno] = [await tarefa('Ana'), await tarefa('Bruno')]
  await chamar('PUT', `tarefas/${ana.id}`, { ...ana, situacao: 'Cancelada', motivo: 'Repetida' })
  assert.equal(await tarefa('Ana'), undefined)
  await chamar('POST', 'registros', registro(bruno, passo()))
  assert.equal((await chamar('DELETE', `pessoas/${bruno.pessoa_id}`, { versao: 1 })).status, 200)
  assert.equal(await tarefa('Bruno'), undefined)
})
