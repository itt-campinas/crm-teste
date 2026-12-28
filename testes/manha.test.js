// Precisa de um Postgres vazio em DATABASE_URL.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, beforeEach, test } from 'node:test'
import { getDatabase } from '@netlify/database'
import { avisarEquipe } from '../netlify/lib/avisos.js'

const { pool } = getDatabase({ connectionString: process.env.DATABASE_URL })
const pasta = new URL('../netlify/database/migrations/', import.meta.url)
const HOJE = '2027-03-10'

beforeEach(async () => {
  await pool.query('DROP TABLE IF EXISTS tarefas, interacoes, usuarios, pessoas, historico')
  for (const f of readdirSync(pasta).sort()) await pool.query(readFileSync(new URL(f, pasta), 'utf8'))
  await pool.query("INSERT INTO usuarios (email, nome) VALUES ('a@itt.test', 'A'), ('b@itt.test', 'B'), ('c@itt.test', 'C')")
  const { rows: [{ id }] } = await pool.query('SELECT min(id) AS id FROM pessoas')
  for (const [quem, prazo, oque] of [['a', '2027-03-08', 'vencida'], ['a', HOJE, 'de hoje'], ['a', '2027-03-11', 'de amanhã'], ['b', HOJE, 'do B'], ['c', '2027-03-11', 'do C']]) {
    await pool.query(
      `INSERT INTO tarefas (pessoa_id, fila, descricao, responsavel, prazo_original, prazo) VALUES ($1, 'Agradecer', $2, $3, $4, $4)`,
      [id, `Tarefa ${oque}`, `${quem}@itt.test`, prazo])
  }
})
after(() => pool.end())

test('manhã: uma mensagem por pessoa, só com o que venceu ou vence hoje', async () => {
  const enviados = []
  const r = await avisarEquipe(pool, 'https://crm.test', async (m) => { enviados.push(m) }, HOJE)
  assert.deepEqual(r, { enviados: 2, falhas: 0 })
  assert.deepEqual(enviados.map((m) => m.to).sort(), ['a@itt.test', 'b@itt.test'])
  const a = enviados.find((m) => m.to === 'a@itt.test')
  assert.equal(a.subject, 'CRM do ITT: 2 tarefas para hoje')
  assert.match(a.text, /vencida[\s\S]*de hoje/)
  assert.doesNotMatch(a.text, /amanhã|do B/)
})

test('manhã: não repete no mesmo dia, e volta no dia seguinte', async () => {
  const enviar = async () => {}
  await avisarEquipe(pool, '', enviar, HOJE)
  assert.equal((await avisarEquipe(pool, '', enviar, HOJE)).enviados, 0)
  assert.equal((await avisarEquipe(pool, '', enviar, '2027-03-11')).enviados, 3)
})

test('manhã: a falha de um não impede o outro, e só ele é tentado de novo', async () => {
  const falhar = async (m) => { if (m.to === 'a@itt.test') throw new Error('fora do ar') }
  assert.deepEqual(await avisarEquipe(pool, '', falhar, HOJE), { enviados: 1, falhas: 1 })
  const depois = []
  await avisarEquipe(pool, '', async (m) => { depois.push(m.to) }, HOJE)
  assert.deepEqual(depois, ['a@itt.test'])
})
