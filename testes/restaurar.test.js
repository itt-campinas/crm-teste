// A cópia só vale se der para voltar a partir dela. Estes testes fazem o caminho inteiro.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { ORDEM, restaurar } from '../ferramentas/restaurar.js'
import { copiar, TABELAS } from '../netlify/lib/copia.js'
import { gerarPlanilha } from '../netlify/lib/planilha.js'
import { responder } from '../netlify/lib/rotas.js'
import { hojeAqui } from '../src/dominio.js'
import { pool, recriarBanco } from './apoio.js'

const ADM = 'adm@itt.test'
const hoje = hojeAqui()
const DIFICIL = 'Ação "urgente" & <b>João</b>;\n\tlinha 2 =SOMA(1;2) 😀 Não'

async function chamar(metodo, caminho, corpo) {
  const r = await responder(new Request(`http://local/api/${caminho}`, { method: metodo, body: JSON.stringify(corpo) }), ADM, pool)
  const d = await r.json()
  assert.ok(r.status < 300, `${caminho}: ${JSON.stringify(d)}`)
  return d
}
const baixar = async () => Buffer.from(await (await copiar(pool, ADM, 'Administrador')).arrayBuffer())
// O retrato vem direto do banco, em texto, sem passar pelo código da cópia.
async function retrato() {
  const tudo = {}
  for (const t of TABELAS) tudo[t] = (await pool.query(`SELECT t::text AS l FROM ${t} t ${t === 'historico' ? "WHERE entidade <> 'copia'" : ''} ORDER BY 1`)).rows.map((r) => r.l)
  return tudo
}

before(async () => {
  await recriarBanco()
  await pool.query("INSERT INTO usuarios (email, nome, perfil) VALUES ($1, 'Adm', 'Administrador')", [ADM])
  const { entrada } = await chamar('POST', 'entradas', { envio: crypto.randomUUID(), nome: DIFICIL.slice(0, 40).replace(/\s/g, ' '), email: 'n@exemplo.test', assunto: 'Cursos', canal: 'Site', recebida_em: hoje, conteudo: DIFICIL, prazo: hoje, responsavel: ADM })
  const { rows: [t] } = await pool.query('SELECT id, versao, pessoa_id FROM tarefas WHERE entrada_id = $1', [entrada])
  await chamar('POST', 'registros', { envio: crypto.randomUUID(), pessoa_id: t.pessoa_id, canal: 'Telefone', data: hoje, resumo: DIFICIL, resultado: '007', concluir: [{ id: t.id, versao: t.versao }], pendencia: 'sim', proxima: { descricao: 'Voltar', responsavel: ADM, prazo: hoje } })
  await pool.query("UPDATE pessoas SET contato_itt_id = $1, papeis = '{Lead,Doador}', cpf = '529.982.247-25', mensal_valor = 0.1, mensal_dia = 5, mensal_desde = '2026-01-31' WHERE nome = 'Ana Exemplo'", [t.pessoa_id])
  await chamar('POST', 'doacoes', { recebida_em: hoje, tipo: 'Financeira', pessoa_id: t.pessoa_id, valor: '1234,56' })
  // Uma ficha excluída, que era a de maior número: esse número não pode voltar a ser usado.
  const { ficha } = await chamar('POST', 'pessoas', { nome: 'Vai Sair' })
  await chamar('DELETE', `pessoas/${ficha.id}`, { versao: ficha.versao })
})
after(() => pool.end())

test('restaurar: depois de perder tudo, volta tudo, igual', async () => {
  const antes = await retrato()
  for (const t of TABELAS) assert.ok(antes[t].length, `${t} está vazia, e o teste não provaria nada`)
  const copia = await baixar()
  const { rows: [{ usado }] } = await pool.query("SELECT max(registro_id) AS usado FROM historico WHERE entidade = 'pessoas'")

  await pool.query(`TRUNCATE ${TABELAS.join(', ')} RESTART IDENTITY`)
  await pool.query("INSERT INTO pessoas (nome) VALUES ('Não deveria ficar')")
  const estrago = await retrato()
  await restaurar(pool, copia)
  assert.deepEqual(await retrato(), estrago, 'o ensaio mudou o banco')

  await restaurar(pool, copia, { gravar: true })
  assert.deepEqual(await retrato(), antes)

  // E o CRM continua funcionando, sem reaproveitar números.
  const { ficha } = await chamar('POST', 'pessoas', { nome: 'Depois da volta' })
  assert.equal(ficha.id, usado + 1)
  const { historico } = await chamar('GET', `pessoas/${ficha.id}`)
  assert.equal(historico.length, 1)
})

test('restaurar: num banco sem tabela nenhuma, cria tudo', async () => {
  const antes = await retrato()
  const copia = await baixar()
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  await restaurar(pool, copia, { gravar: true })
  assert.deepEqual(await retrato(), antes)
})

test('restaurar: planilha com problema não muda nada', async () => {
  const antes = await retrato()
  const abas = (muda) => gerarPlanilha(TABELAS.map((t) => ({ nome: t === 'interacoes' ? 'conversas' : t, colunas: [t === 'usuarios' ? 'email' : 'id'], linhas: [], ...muda[t] })).filter((a) => a.colunas))
  const casos = [
    [Buffer.from('nada'), /não é uma planilha/],
    [(await baixar()).subarray(0, -30), /não é uma planilha/],
    [abas({ pessoas: { colunas: null } }), /Falta a aba pessoas/],
    [abas({ pessoas: { colunas: ['id', 'inventada'] } }), /não tem a coluna inventada/],
    [abas({ pessoas: { colunas: ['id', 'nome', 'pode_contatar'], linhas: [{ id: 1, nome: 'X', pode_contatar: 'Talvez' }] } }), /linha 2, pode_contatar: valor inesperado/],
    [abas({ pessoas: { colunas: ['id', 'nome', 'empresa_id'], linhas: [{ id: 1, nome: 'X', empresa_id: 99 }] } }), /foreign key/],
    [abas({ pessoas: { colunas: ['id', 'nome', 'observacoes'], linhas: [{ id: 1, nome: 'X', observacoes: 'a'.repeat(40000) }] } }), /cortado/],
  ]
  for (const [arquivo, erro] of casos) await assert.rejects(restaurar(pool, arquivo, { gravar: true }), erro)
  assert.deepEqual(await retrato(), antes)
})

// Sincronia: quem muda a estrutura é avisado aqui do que mais precisa mudar.
test('sincronia: a planilha sabe levar e trazer todos os tipos de coluna do banco', async () => {
  const conhecidos = ['ARRAY', 'boolean', 'character varying', 'date', 'integer', 'jsonb', 'numeric', 'smallint', 'timestamp with time zone', 'uuid']
  const { rows } = await pool.query("SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public'")
  assert.deepEqual(rows.filter((c) => !conhecidos.includes(c.data_type)), [], 'tipo novo: ensaie a ida e a volta em copia.js e restaurar.js antes de incluí-lo aqui')
})

test('sincronia: o roteiro RESTAURAR.md lista as tabelas na ordem em que o programa grava', () => {
  const roteiro = readFileSync(new URL('../ferramentas/RESTAURAR.md', import.meta.url), 'utf8')
  assert.ok(roteiro.includes(`por causa das ligações: ${ORDEM.join(', ')}.`), 'atualize a ordem de gravação no roteiro')
})
