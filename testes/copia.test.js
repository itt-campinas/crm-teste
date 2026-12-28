import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { inflateRawSync } from 'node:zlib'
import { copiar, TABELAS } from '../netlify/lib/copia.js'
import { gerarPlanilha } from '../netlify/lib/planilha.js'
import { pool, recriarBanco } from './apoio.js'

// Abre o .zip pela ordem dos arquivos.
function abrir(b) {
  const partes = {}
  for (let i = 0; b.readUInt32LE(i) === 0x04034b50;) {
    const [tamanho, nome] = [b.readUInt32LE(i + 18), b.readUInt16LE(i + 26)]
    const inicio = i + 30 + nome
    partes[b.toString('utf8', i + 30, inicio)] = inflateRawSync(b.subarray(inicio, inicio + tamanho)).toString()
    i = inicio + tamanho
  }
  return partes
}

before(recriarBanco)
after(() => pool.end())

test('planilha: tipos, acentos e sinais especiais', () => {
  const { 'xl/worksheets/sheet1.xml': aba } = abrir(gerarPlanilha([{ nome: 'x', colunas: ['a'], linhas: [{ a: 1.5 }, { a: true }, { a: ['Lead', 'Doador'] }, { a: '=1+1 <é> & "\u0001"' }, { a: null }] }]))
  for (const t of ['<v>1.5</v>', '>Sim<', '>Lead; Doador<', '>=1+1 &lt;é&gt; &amp; &quot;&quot;<', '<row><c/></row>']) assert.ok(aba.includes(t), t)
})

test('cópia: nenhuma tabela fica de fora', async () => {
  const { rows } = await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")
  assert.deepEqual(rows.map((r) => r.table_name).sort(), [...TABELAS].sort())
})

test('cópia: traz tudo, com o nome ao lado da ligação, e só o administrador baixa', async () => {
  await pool.query("UPDATE pessoas SET cpf = '529.982.247-25' WHERE nome = 'Bruno Exemplo'")
  for (const perfil of ['Equipe', 'Captação']) assert.equal((await copiar(pool, 'x@itt.test', perfil)).status, 403)
  const r = await copiar(pool, 'adm@itt.test', 'Administrador')
  const partes = abrir(Buffer.from(await r.arrayBuffer()))
  TABELAS.forEach((t, i) => assert.ok(partes['xl/workbook.xml'].includes(`name="${t === 'interacoes' ? 'conversas' : t}" sheetId="${i + 1}"`)))
  assert.ok(partes['xl/worksheets/sheet1.xml'].includes('529.982.247-25'))
  const doacoes = partes['xl/worksheets/sheet3.xml']
  for (const t of ['>pessoa_nome<', '>Bruno Exemplo<', '<v>150</v>', '>2026-12-15<']) assert.ok(doacoes.includes(t), t)
  const { rows } = await pool.query("SELECT usuario FROM historico WHERE entidade = 'copia'")
  assert.deepEqual(rows, [{ usuario: 'adm@itt.test' }])
})
