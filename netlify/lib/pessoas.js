import { CAMPOS, validar } from '../../src/dominio.js'
import { anotar, conflito, Desistir, diferencas, invalido, json, transacao } from './comum.js'

const COLUNAS = ['id', ...CAMPOS, 'versao', 'criado_em', 'alterado_em'].join(', ')

export async function listar(pool) {
  const { rows } = await pool.query(`SELECT ${COLUNAS} FROM pessoas ORDER BY lower(nome), id`)
  return json({ pessoas: rows })
}

export async function acompanhamento(pool, id) {
  const [conversas, historico] = await Promise.all([
    pool.query(
      `SELECT i.id, i.data::text, i.canal, i.resumo, coalesce(u.nome, i.autor) AS autor
         FROM interacoes i LEFT JOIN usuarios u ON u.email = i.autor
        WHERE i.pessoa_id = $1 ORDER BY i.data DESC, i.id DESC LIMIT 50`, [id]),
    pool.query(
      `SELECT h.acao, coalesce(u.nome, h.usuario) AS usuario, h.assunto, h.mudancas, h.motivo, h.em
         FROM historico h LEFT JOIN usuarios u ON u.email = h.usuario
        WHERE h.pessoa_id = $1 ORDER BY h.id DESC LIMIT 50`, [id]),
  ])
  return json({ conversas: conversas.rows, historico: historico.rows })
}

export async function criar(pool, usuario, entrada) {
  const { dados, erros } = validar(entrada)
  if (erros) return invalido(erros)
  return transacao(pool, async (con) => {
    const { rows: [nova] } = await con.query(
      `INSERT INTO pessoas (${CAMPOS.join(', ')}) VALUES (${CAMPOS.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${COLUNAS}`,
      CAMPOS.map((c) => dados[c]))
    await anotar(con, { pessoa: nova.id, acao: 'criou', usuario, mudancas: diferencas(CAMPOS, null, nova) })
    return json({ pessoa: nova }, 201)
  })
}

async function travar(con, id, versao) {
  const { rows: [atual] } = await con.query(`SELECT ${COLUNAS} FROM pessoas WHERE id = $1 FOR UPDATE`, [id])
  if (!atual) throw new Desistir(json({ erro: 'Esta ficha já foi excluída.' }, 404))
  if (atual.versao !== versao) throw new Desistir(conflito('esta ficha'))
  return atual
}

export async function alterar(pool, usuario, id, entrada) {
  const { dados, erros } = validar(entrada)
  if (erros) return invalido(erros)
  return transacao(pool, async (con) => {
    const atual = await travar(con, id, entrada.versao)
    const mudancas = diferencas(CAMPOS, atual, dados)
    if (!Object.keys(mudancas).length) return json({ pessoa: atual })
    const { rows: [nova] } = await con.query(
      `UPDATE pessoas SET ${CAMPOS.map((c, i) => `${c} = $${i + 2}`).join(', ')}, versao = versao + 1, alterado_em = now()
        WHERE id = $1 RETURNING ${COLUNAS}`,
      [id, ...CAMPOS.map((c) => dados[c])])
    await anotar(con, { pessoa: nova.id, acao: 'alterou', usuario, mudancas })
    return json({ pessoa: nova })
  })
}

export async function excluir(pool, usuario, id, entrada) {
  return transacao(pool, async (con) => {
    const atual = await travar(con, id, entrada?.versao)
    await con.query('DELETE FROM pessoas WHERE id = $1', [id])
    await anotar(con, { pessoa: atual.id, acao: 'excluiu', usuario, mudancas: diferencas(CAMPOS, atual, null) })
    return json({ excluida: atual.id })
  })
}
