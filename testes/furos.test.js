import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { ronda, verificarMensais } from '../netlify/lib/automaticas.js'
import { responder } from '../netlify/lib/rotas.js'
import { hojeAqui } from '../src/dominio.js'
import { pool, recriarBanco } from './apoio.js'

const [ADM, A, B] = ['adm', 'a', 'b'].map((n) => `${n}@itt.test`)
const hoje = hojeAqui()
let ana, davi
async function chamar(metodo, caminho, corpo) {
  const r = await responder(new Request(`http://local/api/${caminho}`, { method: metodo, body: corpo && JSON.stringify(corpo) }), ADM, pool)
  return { status: r.status, ...(await r.json()) }
}
const doacao = async (id) => (await chamar('GET', 'cadastros')).doacoes.find((d) => d.id === id)
const doar = async (mais = {}) => (await chamar('POST', 'doacoes', { recebida_em: hoje, tipo: 'Financeira', pessoa_id: ana, ...mais })).ficha.id
const mudarDoacao = async (id, mais) => { const d = await doacao(id); const r = await chamar('PUT', `doacoes/${id}`, { ...d, ...mais }); assert.equal(r.status, 200); return r }
const tarefa = async (id) => (await pool.query('SELECT * FROM tarefas WHERE doacao_id = $1', [id])).rows[0]

beforeEach(async () => {
  await recriarBanco()
  await pool.query("INSERT INTO usuarios (email, nome, perfil) VALUES ($1, 'Adm', 'Administrador'), ($2, 'A', 'Equipe'), ($3, 'B', 'Equipe')", [ADM, A, B])
  const { rows } = await pool.query("SELECT id, nome FROM pessoas")
  ;[ana, davi] = ['Ana', 'Davi'].map((n) => rows.find((p) => p.nome === `${n} Exemplo`).id)
})
after(() => pool.end())

test('quem sai da equipe devolve as tarefas abertas: ficam sem dono, com registro no histórico', async () => {
  const { entrada } = await chamar('POST', 'entradas', { envio: crypto.randomUUID(), assunto: 'Cursos', canal: 'E-mail', recebida_em: hoje, conteudo: 'Oi', prazo: hoje, pessoa_id: ana, responsavel: A })
  await chamar('PUT', 'usuarios', { email: A, nome: 'A', perfil: 'Equipe', ativo: false })
  const { rows: [t] } = await pool.query('SELECT * FROM tarefas WHERE entrada_id = $1', [entrada])
  assert.equal(t.responsavel, null)
  const { rowCount } = await pool.query("SELECT 1 FROM historico WHERE tarefa_id = $1 AND mudancas ? 'responsavel'", [t.id])
  assert.equal(rowCount, 1)
})

test('doação com o doador corrigido: a tarefa de agradecer passa para a pessoa certa', async () => {
  const id = await doar()
  await mudarDoacao(id, { pessoa_id: davi })
  assert.equal((await tarefa(id)).pessoa_id, davi)
})

test('doação desmarcada como agradecida: a tarefa volta', async () => {
  const id = await doar()
  await mudarDoacao(id, { agradecida: true })
  assert.equal((await tarefa(id)).situacao, 'Cancelada')
  await mudarDoacao(id, { agradecida: false })
  assert.equal((await tarefa(id)).situacao, 'Aberta')
  const outra = await doar({ agradecida: true })
  assert.equal(await tarefa(outra), undefined)
  await mudarDoacao(outra, { agradecida: false })
  assert.equal((await tarefa(outra)).situacao, 'Aberta')
})

test('doação mensal apagada depois de registrada: a pergunta sobre ela volta', async () => {
  await pool.query("UPDATE pessoas SET mensal_dia = 10, mensal_desde = '2026-01-01' WHERE id = $1", [ana])
  assert.equal(await verificarMensais(pool, '2026-12-20'), 1)
  const id = await doar({ recebida_em: '2026-12-10' })
  const mensal = async () => (await pool.query('SELECT situacao FROM tarefas WHERE pessoa_id = $1 AND mensal_de IS NOT NULL', [ana])).rows
  assert.deepEqual(await mensal(), [{ situacao: 'Cancelada' }])
  assert.equal((await chamar('DELETE', `doacoes/${id}`, { versao: (await doacao(id)).versao })).status, 200)
  assert.equal(await verificarMensais(pool, '2026-12-21'), 1)
  assert.deepEqual(await mensal(), [{ situacao: 'Aberta' }])
})

test('doação de empresa sem contato: quando o contato é cadastrado, a ronda cria a tarefa', async () => {
  const { ficha: emp } = await chamar('POST', 'empresas', { nome: 'Nova Exemplo' })
  const r = await chamar('POST', 'doacoes', { recebida_em: hoje, tipo: 'Material', empresa_id: emp.id })
  assert.equal(r.agradecimento, 'sem contato')
  await ronda(pool) // o exemplo do Bruno, que já vem sem agradecimento
  assert.equal((await ronda(pool)).agradecimentos, 0)
  await pool.query('UPDATE pessoas SET empresa_id = $1 WHERE id = $2', [emp.id, davi])
  assert.deepEqual(await ronda(pool), { inativos: 0, mensais: 0, agradecimentos: 1 })
  assert.equal((await tarefa(r.ficha.id)).pessoa_id, davi)
  assert.equal((await ronda(pool)).agradecimentos, 0)
})

test('doação: mudar outro campo não reabre a tarefa que alguém cancelou', async () => {
  const id = await doar()
  const t = await tarefa(id)
  await chamar('PUT', `tarefas/${t.id}`, { versao: t.versao, situacao: 'Cancelada', prazo: hoje, responsavel: ADM, motivo: 'Pediu anonimato' })
  await mudarDoacao(id, { descricao: 'Pix' })
  assert.deepEqual([(await tarefa(id)).situacao, (await tarefa(id)).motivo], ['Cancelada', 'Pediu anonimato'])
})
