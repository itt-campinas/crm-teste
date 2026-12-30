import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { carregar } from '../netlify/lib/carga.js'
import { somarDias } from '../netlify/lib/automaticas.js'
import { pegar } from '../netlify/lib/tarefas.js'
import { hojeAqui } from '../src/dominio.js'
import { pool, recriarBanco } from './apoio.js'

const cod = (n) => `rec${String(n).padStart(14, '0')}`
const pacote = () => ({
  empresas: [{ codigo: cod(1), nome: 'Firma Fictícia' }],
  pessoas: [
    { codigo: cod(2), nome: 'Um Fictício', contato_itt_id: cod(3), empresa_id: cod(1), criado_em: '2026-05-16T22:47:37.000Z' },
    { codigo: cod(3), nome: 'Dois Fictício', papeis: ['Doador'] },
  ],
  projetos: [{ codigo: cod(4), nome: 'Projeto Fictício', responsavel_id: cod(3) }],
  doacoes: [{ codigo: cod(5), recebida_em: '2026-01-02', tipo: 'Financeira', pessoa_id: cod(3), valor: 10.5 }],
  tarefas: [{ pessoa: cod(3), descricao: 'Completar a ficha: doador sem e-mail e sem telefone', dias: 7 }],
})
const fazer = async (p, perfil = 'Administrador') => {
  const r = await carregar(pool, 'adm@itt.test', perfil, p)
  return { status: r.status, ...(await r.json()) }
}
const nomes = async () => (await pool.query('SELECT nome FROM pessoas ORDER BY id')).rows.map((r) => r.nome)

beforeEach(recriarBanco)
after(() => pool.end())

test('carga: troca os exemplos pelos dados e refaz as ligações', async () => {
  const r = await fazer(pacote())
  assert.deepEqual([r.status, r.total, r.soma], [200, { empresas: 1, pessoas: 2, projetos: 1, doacoes: 1, tarefas: 1 }, 10.5])
  const { rows: [p] } = await pool.query(
    `SELECT p.nome, c.nome AS contato, e.nome AS empresa, p.criado_em FROM pessoas p JOIN pessoas c ON c.id = p.contato_itt_id JOIN empresas e ON e.id = p.empresa_id`)
  assert.deepEqual([p.nome, p.contato, p.empresa, p.criado_em.toISOString()], ['Um Fictício', 'Dois Fictício', 'Firma Fictícia', '2026-05-16T22:47:37.000Z'])
  assert.equal((await pool.query("SELECT 1 FROM usuarios WHERE email LIKE '%@example.com'")).rowCount, 0)
  assert.equal((await fazer(pacote())).status, 409)
})

test('carga: cria as tarefas de completar cadastro, sem dono, e qualquer um pode pegá-las', async () => {
  await fazer(pacote())
  const { rows } = await pool.query('SELECT t.id, p.nome, t.fila, t.responsavel, t.situacao, t.prazo::text, t.prazo_original::text AS original FROM tarefas t JOIN pessoas p ON p.id = t.pessoa_id')
  const prazo = somarDias(hojeAqui(), 7)
  assert.deepEqual(rows.map(({ id, ...t }) => t), [{ nome: 'Dois Fictício', fila: 'Completar cadastro', responsavel: null, situacao: 'Aberta', prazo, original: prazo }])
  await pool.query("INSERT INTO usuarios (email, nome) VALUES ('a@itt.test', 'A'), ('b@itt.test', 'B')")
  assert.deepEqual([(await pegar(pool, 'a@itt.test', rows[0].id)).status, (await pegar(pool, 'b@itt.test', rows[0].id)).status], [200, 409])
})

test('carga: sem nada a completar, a lista de tarefas pode vir vazia', async () => {
  assert.equal((await fazer({ ...pacote(), tarefas: [] })).total.tarefas, 0)
})

test('carga: com qualquer problema, nada muda', async () => {
  const antes = await nomes()
  const quebrar = [
    (p) => { p.pessoas[0].cpf = '111' },
    (p) => { p.pessoas[0].nome = '' },
    (p) => { p.doacoes[0].pessoa_id = cod(99) },
    (p) => { p.pessoas[1].codigo = p.pessoas[0].codigo },
    (p) => { delete p.projetos },
    (p) => { delete p.tarefas },
    (p) => { p.tarefas[0].pessoa = cod(99) },
    (p) => { p.tarefas.push({ ...p.tarefas[0] }) },
    (p) => { p.tarefas[0].descricao = ' ' },
    (p) => { p.tarefas[0].descricao = 'x'.repeat(301) },
    (p) => { p.tarefas[0].dias = 0 },
  ]
  for (const q of quebrar) {
    const p = pacote()
    q(p)
    assert.equal((await fazer(p)).status, 422, String(q))
  }
  for (const perfil of ['Equipe', 'Captação']) assert.equal((await fazer(pacote(), perfil)).status, 403)
  assert.deepEqual(await nomes(), antes)
})
