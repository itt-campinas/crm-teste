// Precisa de um Postgres vazio em DATABASE_URL.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { getDatabase } from '@netlify/database'
import { responder } from '../netlify/lib/pessoas.js'

const { pool } = getDatabase({ connectionString: process.env.DATABASE_URL })
const base = { nome: 'Fábio Exemplo', email: 'fabio@example.com', telefone: '', papel: 'Lead', situacao: 'Ativo', pode_contatar: true, observacoes: '' }

async function chamar(metodo, id, corpo, usuario = 'teste@example.com') {
  const req = new Request('http://local/api/pessoas', { method: metodo, body: corpo && JSON.stringify(corpo) })
  const r = await responder(req, id === undefined ? undefined : String(id), usuario, pool)
  return { status: r.status, ...(await r.json()) }
}

before(async () => {
  await pool.query('DROP TABLE IF EXISTS pessoas, historico')
  await pool.query(readFileSync(new URL('../netlify/database/migrations/0001_pessoas.sql', import.meta.url), 'utf8'))
})
after(() => pool.end())

test('sem login nada é lido nem gravado', async () => {
  for (const [m, id, c] of [['GET'], ['GET', 1], ['POST', undefined, base], ['PUT', 1, base], ['DELETE', 1, { versao: 1 }]]) {
    const r = await chamar(m, id, c, null)
    assert.equal(r.status, 401)
    assert.equal(r.pessoas, undefined)
  }
})

test('lista as cinco pessoas em ordem', async () => {
  const r = await chamar('GET')
  assert.deepEqual(r.pessoas.map((p) => p.nome.split(' ')[0]), ['Ana', 'Bruno', 'Carla', 'Davi', 'Elisa'])
})

test('cria, altera, registra o histórico e exclui', async () => {
  const { status, pessoa } = await chamar('POST', undefined, base)
  assert.equal(status, 201)
  assert.equal(pessoa.telefone, null)
  const alt = await chamar('PUT', pessoa.id, { ...base, situacao: 'Inativo', versao: 1 })
  assert.equal(alt.pessoa.versao, 2)
  let { historico } = await chamar('GET', pessoa.id)
  assert.deepEqual(historico.map((h) => h.acao), ['alterou', 'criou'])
  assert.deepEqual(historico[0].mudancas, { situacao: { de: 'Ativo', para: 'Inativo' } })
  assert.equal((await chamar('DELETE', pessoa.id, { versao: 2 })).status, 200)
  assert.equal((await chamar('PUT', pessoa.id, { ...base, versao: 2 })).status, 404)
  ;({ historico } = await chamar('GET', pessoa.id))
  assert.equal(historico[0].acao, 'excluiu')
})

test('duas gravações simultâneas: só uma vale', async () => {
  const ana = (await chamar('GET')).pessoas[0]
  const rs = await Promise.all([1, 2].map((n) => chamar('PUT', ana.id, { ...ana, telefone: `(19) 5555-020${n}` })))
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409])
})

test('recusa dados inválidos', async () => {
  const r = await chamar('POST', undefined, { ...base, nome: '  ', email: 'semarroba', papel: 'Outro' })
  assert.equal(r.status, 422)
  assert.deepEqual(Object.keys(r.erros).sort(), ['email', 'nome', 'papel'])
  assert.equal((await chamar('GET', "1' OR 1=1")).status, 404)
  assert.equal((await chamar('PATCH', 1, {})).status, 405)
})

test('texto com aspas e código é guardado como texto', async () => {
  const nome = `O'Neil <img src=x onerror=alert(1)>; DROP TABLE pessoas;--`
  const { pessoa } = await chamar('POST', undefined, { ...base, nome })
  assert.equal(pessoa.nome, nome)
})
