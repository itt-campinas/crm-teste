import assert from 'node:assert/strict'
import { test } from 'node:test'
import { avisarMe, montar } from '../netlify/lib/avisos.js'

const EU = 'teste@example.com'
const linhas = [
  { nome: 'Ana Exemplo', descricao: 'Ligar de novo', prazo: '2026-12-24' },
  { nome: 'Bruno Exemplo', descricao: 'Agradecer', prazo: '2026-12-28' },
]
const banco = (rows) => ({ pedidos: [], async query(sql, valores) { this.pedidos.push([sql, valores]); return { rows } } })

test('aviso: separa vencidas, de hoje e próximas', () => {
  const { subject, text } = montar(linhas, '2026-12-28', 'https://crm.example.com')
  assert.equal(subject, 'CRM do ITT: 2 tarefas abertas')
  assert.match(text, /VENCIDAS\n\nPessoa: Ana Exemplo\nTarefa: Ligar de novo\nPrazo: 24\/12\/2026\n/)
  assert.match(text, /PARA HOJE\n\nPessoa: Bruno Exemplo/)
  assert.doesNotMatch(text, /PRÓXIMAS/)
  assert.match(text, /https:\/\/crm\.example\.com/)
})

test('aviso: vai só para quem pediu, e só com as tarefas dessa pessoa', async () => {
  const pool = banco(linhas)
  const enviados = []
  const r = await avisarMe(pool, EU, 'https://crm.example.com', async (m) => { enviados.push(m) })
  assert.deepEqual([r.status, enviados.length, enviados[0].to, pool.pedidos[0][1]], [200, 1, EU, [EU]])
})

test('aviso: sem tarefas, nada é enviado', async () => {
  const r = await avisarMe(banco([]), EU, '', () => assert.fail('não deveria enviar'))
  assert.equal(r.status, 422)
})

test('aviso: falha de envio é informada e não grava nada', async () => {
  const pool = banco(linhas)
  const casos = [[{}, 502], [{ code: 'EAUTH' }, 502], [{ semConta: true }, 503]]
  for (const [erro, status] of casos) {
    const r = await avisarMe(pool, EU, '', async () => { throw Object.assign(new Error('falhou'), erro) })
    assert.equal(r.status, status)
  }
  assert.ok(pool.pedidos.every(([sql]) => sql.trimStart().startsWith('SELECT')))
})
