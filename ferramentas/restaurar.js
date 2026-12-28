// Restaura o CRM a partir da planilha gerada por "Baixar cópia dos dados". Último recurso, para quando o Restore da
// Netlify não resolve. Fica fora do aplicativo de propósito: um botão deixaria um arquivo velho apagar dados novos.
//
//   node ferramentas/restaurar.js copia.xlsx                ensaia e não muda nada
//   node ferramentas/restaurar.js copia.xlsx --substituir   apaga tudo e restaura
//
// O programa pergunta o endereço do banco. O passo a passo, para uma pessoa ou uma IA, está em RESTAURAR.md.
import { readdirSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { getDatabase } from '@netlify/database'
import { anotar } from '../netlify/lib/comum.js'
import { TABELAS } from '../netlify/lib/copia.js'
import { lerPlanilha } from './ler-planilha.js'

// Primeiro o que é apontado, depois o que aponta.
export const ORDEM = ['usuarios', 'empresas', 'pessoas', 'projetos', 'eventos', 'doacoes', 'documentos', 'entradas', 'interacoes', 'tarefas', 'historico']
const LIMITE_DA_CELULA = 32767
const abaDe = (t) => (t === 'interacoes' ? 'conversas' : t)

const LER = {
  boolean: (v) => ({ Sim: true, Não: false })[v],
  ARRAY: (v) => String(v).split('; '),
  jsonb: (v) => JSON.parse(v),
}
const instante = (tipo, v) => (tipo.startsWith('timestamp') && v !== null ? Date.parse(v) : v)
// A ordem das chaves de um objeto não importa na comparação.
const ordenado = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenado(v[k])])) : v)
const igual = (a, b) => JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b))

async function colunasDe(con, t) {
  const { rows } = await con.query(
    'SELECT column_name AS nome, data_type AS tipo FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position', [t])
  return rows
}

function converter(t, aba, colunas, erros, avisos) {
  if (!aba) {
    erros.push(`Falta a aba ${abaDe(t)}.`)
    return { usadas: [], linhas: [] }
  }
  const nomes = colunas.map((c) => c.nome)
  for (const c of aba.colunas) if (!nomes.includes(c) && !c.endsWith('_nome')) erros.push(`${abaDe(t)}: o banco não tem a coluna ${c}.`)
  const usadas = colunas.filter((c) => aba.colunas.includes(c.nome))
  for (const c of colunas) if (!usadas.includes(c)) avisos.push(`${abaDe(t)}: a planilha não tem a coluna ${c.nome}, que ficará com o valor padrão.`)
  const linhas = aba.linhas.map((l, i) => Object.fromEntries(usadas.map(({ nome, tipo }) => {
    const v = l[nome]
    // Na planilha, a lista vazia aparece como célula vazia. No banco, toda lista é obrigatória.
    if (v === null) return [nome, tipo === 'ARRAY' ? [] : null]
    const onde = `${abaDe(t)}, linha ${i + 2}, ${nome}`
    if (typeof v === 'string' && v.length >= LIMITE_DA_CELULA) erros.push(`${onde}: o texto foi cortado pelo limite da planilha.`)
    try {
      const lido = LER[tipo] ? LER[tipo](v) : v
      if (lido === undefined) throw new Error()
      return [nome, lido]
    } catch {
      erros.push(`${onde}: valor inesperado.`)
      return [nome, null]
    }
  })))
  return { usadas, linhas }
}

// Grava tudo ou nada. Sem "gravar", faz o trabalho inteiro, confere e desfaz.
export async function restaurar(pool, arquivo, { gravar = false } = {}) {
  const abas = lerPlanilha(arquivo)
  const con = await pool.connect()
  try {
    await con.query('BEGIN')
    // Num banco vazio, fora da Netlify, cria as tabelas.
    if (!(await colunasDe(con, 'pessoas')).length) {
      const pasta = new URL('../netlify/database/migrations/', import.meta.url)
      for (const f of readdirSync(pasta).sort()) await con.query(readFileSync(new URL(f, pasta), 'utf8'))
    }
    const erros = []
    const avisos = []
    const dados = {}
    for (const t of ORDEM) dados[t] = converter(t, abas[abaDe(t)], await colunasDe(con, t), erros, avisos)
    if (erros.length) throw new Error(`A planilha não pode ser restaurada:\n${erros.slice(0, 20).join('\n')}`)

    const antes = {}
    for (const t of ORDEM) antes[t] = (await con.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n
    await con.query(`TRUNCATE ${ORDEM.join(', ')}`)
    for (const t of ORDEM) {
      const cs = dados[t].usadas.map((c) => c.nome).join(', ')
      await con.query(`INSERT INTO ${t} (${cs}) OVERRIDING SYSTEM VALUE SELECT ${cs} FROM json_populate_recordset(null::${t}, $1::json)`, [JSON.stringify(dados[t].linhas)])
    }
    // A numeração continua depois do maior número já usado, inclusive por fichas excluídas:
    // senão, uma ficha nova herdaria o histórico de uma antiga.
    for (const t of ORDEM.filter((x) => x !== 'usuarios')) {
      await con.query(
        `SELECT setval(pg_get_serial_sequence($1, 'id'), greatest(1, max(n)), max(n) IS NOT NULL) FROM (
           SELECT max(id) AS n FROM ${t} UNION ALL SELECT max(registro_id) FROM historico WHERE entidade = $1
           UNION ALL SELECT max(tarefa_id) FROM historico WHERE $1 = 'tarefas') AS usados`, [t])
    }
    // Confere o que ficou no banco com a planilha, campo por campo.
    const depois = {}
    for (const t of ORDEM) {
      const chave = t === 'usuarios' ? 'email' : 'id'
      const { rows } = await con.query(`SELECT row_to_json(t) AS linha FROM ${t} t`)
      const noBanco = new Map(rows.map(({ linha }) => [linha[chave], linha]))
      depois[t] = rows.length
      if (rows.length !== dados[t].linhas.length) throw new Error(`${abaDe(t)}: a quantidade não confere.`)
      for (const l of dados[t].linhas) {
        for (const { nome, tipo } of dados[t].usadas) {
          if (!igual(instante(tipo, l[nome]), instante(tipo, noBanco.get(l[chave])?.[nome] ?? null))) throw new Error(`${abaDe(t)} ${l[chave]}, ${nome}: o valor gravado não confere.`)
        }
      }
    }
    if (gravar) await anotar(con, { entidade: 'copia', assunto: 'Dados restaurados da planilha', acao: 'criou', usuario: 'restauração', mudancas: depois })
    await con.query(gravar ? 'COMMIT' : 'ROLLBACK')
    return { antes, depois, avisos, doacoes: dados.doacoes.linhas.reduce((s, d) => s + Math.round((d.valor ?? 0) * 100), 0) / 100 }
  } catch (erro) {
    await con.query('ROLLBACK').catch(() => {})
    throw erro
  } finally {
    con.release()
  }
}

if (TABELAS.length !== ORDEM.length || TABELAS.some((t) => !ORDEM.includes(t))) throw new Error('Há tabela na cópia que a restauração não conhece.')

// O endereço do banco contém a senha: não aparece na tela nem fica no histórico de comandos.
async function perguntarEndereco() {
  process.stdout.write('Cole o endereço do banco e tecle Enter (ele não aparece na tela): ')
  const mudo = new Writable({ write: (_, __, pronto) => pronto() })
  const pergunta = createInterface({ input: process.stdin, output: mudo, terminal: process.stdin.isTTY })
  const resposta = await pergunta.question('')
  pergunta.close()
  console.log()
  return resposta.trim()
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [caminho, opcao] = process.argv.slice(2)
  if (!caminho || (opcao && opcao !== '--substituir')) {
    console.error('Uso: node ferramentas/restaurar.js copia.xlsx [--substituir]')
    process.exit(1)
  }
  const endereco = process.env.DATABASE_URL || await perguntarEndereco()
  if (!URL.canParse(endereco) || !/^postgres(ql)?:$/.test(new URL(endereco).protocol)) {
    console.error('Isto não é o endereço de um banco Postgres. Ele começa com postgres:// ou postgresql://\nNada foi mudado.')
    process.exit(1)
  }
  const { pool } = getDatabase({ connectionString: endereco })
  try {
    const gravar = opcao === '--substituir'
    console.log(`Banco: ${new URL(endereco).host}`)
    const { antes, depois, avisos, doacoes } = await restaurar(pool, readFileSync(caminho), { gravar })
    console.table(Object.fromEntries(ORDEM.map((t) => [abaDe(t), { 'no banco, antes': antes[t], 'na planilha': depois[t] }])))
    console.log(`Doações: ${doacoes.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`)
    for (const a of avisos) console.log(`Atenção: ${a}`)
    console.log(gravar ? 'Restaurado e conferido campo por campo.' : 'Ensaio concluído e conferido. Nada foi mudado. Para restaurar de verdade, repita com --substituir.')
  } catch (erro) {
    console.error(`${erro.message}\nNada foi mudado.`)
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}
