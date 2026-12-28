import { CAMPOS, validar } from '../../src/dominio.js'

const json = (corpo, status = 200) =>
  Response.json(corpo, { status, headers: { 'Cache-Control': 'no-store' } })

const COLUNAS = ['id', ...CAMPOS, 'versao', 'criado_em', 'alterado_em'].join(', ')

function diferencas(antes, depois) {
  const mudancas = {}
  for (const campo of CAMPOS) {
    const de = antes?.[campo] ?? null
    const para = depois?.[campo] ?? null
    if (de !== para) mudancas[campo] = { de, para }
  }
  return mudancas
}

async function transacao(pool, trabalho) {
  const con = await pool.connect()
  try {
    await con.query('BEGIN')
    const resultado = await trabalho(con)
    await con.query('COMMIT')
    return resultado
  } catch (erro) {
    await con.query('ROLLBACK').catch(() => {})
    throw erro
  } finally {
    con.release()
  }
}

const registrar = (con, id, acao, usuario, mudancas) =>
  con.query('INSERT INTO historico (pessoa_id, acao, usuario, mudancas) VALUES ($1, $2, $3, $4)',
    [id, acao, usuario, JSON.stringify(mudancas)])

const CONFLITO = { erro: 'Outra pessoa alterou esta ficha enquanto ela estava aberta. Feche, abra de novo e refaça a mudança.' }

// Toda rota exige usuário identificado; o login em si é verificado em functions/pessoas.js.
export async function responder(req, id, usuario, pool) {
  if (!usuario) return json({ erro: 'Entre para continuar.' }, 401)
  if (id !== undefined && !/^[1-9]\d{0,8}$/.test(id)) return json({ erro: 'Ficha não encontrada.' }, 404)

  if (req.method === 'GET' && id === undefined) {
    const { rows } = await pool.query(`SELECT ${COLUNAS} FROM pessoas ORDER BY lower(nome), id`)
    return json({ pessoas: rows })
  }
  if (req.method === 'GET') {
    const { rows } = await pool.query(
      'SELECT acao, usuario, mudancas, em FROM historico WHERE pessoa_id = $1 ORDER BY id DESC LIMIT 50', [id])
    return json({ historico: rows })
  }

  let entrada
  try {
    entrada = await req.json()
  } catch {
    return json({ erro: 'Pedido inválido.' }, 400)
  }

  if (req.method === 'POST' && id === undefined) {
    const { dados, erros } = validar(entrada)
    if (erros) return json({ erro: 'Confira os campos.', erros }, 422)
    const pessoa = await transacao(pool, async (con) => {
      const { rows: [nova] } = await con.query(
        `INSERT INTO pessoas (${CAMPOS.join(', ')}) VALUES (${CAMPOS.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${COLUNAS}`,
        CAMPOS.map((c) => dados[c]))
      await registrar(con, nova.id, 'criou', usuario, diferencas(null, nova))
      return nova
    })
    return json({ pessoa }, 201)
  }

  if ((req.method === 'PUT' || req.method === 'DELETE') && id !== undefined) {
    const excluir = req.method === 'DELETE'
    const { dados, erros } = excluir ? {} : validar(entrada)
    if (erros) return json({ erro: 'Confira os campos.', erros }, 422)
    return transacao(pool, async (con) => {
      const { rows: [atual] } = await con.query(`SELECT ${COLUNAS} FROM pessoas WHERE id = $1 FOR UPDATE`, [id])
      if (!atual) return json({ erro: 'Esta ficha já foi excluída.' }, 404)
      if (atual.versao !== entrada?.versao) return json(CONFLITO, 409)
      if (excluir) {
        await con.query('DELETE FROM pessoas WHERE id = $1', [id])
        await registrar(con, atual.id, 'excluiu', usuario, diferencas(atual, null))
        return json({ excluida: atual.id })
      }
      const mudancas = diferencas(atual, dados)
      if (!Object.keys(mudancas).length) return json({ pessoa: atual })
      const { rows: [nova] } = await con.query(
        `UPDATE pessoas SET ${CAMPOS.map((c, i) => `${c} = $${i + 2}`).join(', ')}, versao = versao + 1, alterado_em = now()
          WHERE id = $1 RETURNING ${COLUNAS}`,
        [id, ...CAMPOS.map((c) => dados[c])])
      await registrar(con, nova.id, 'alterou', usuario, mudancas)
      return json({ pessoa: nova })
    })
  }
  return json({ erro: 'Operação não disponível.' }, 405)
}
