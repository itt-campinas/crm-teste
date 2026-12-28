export const json = (corpo, status = 200) =>
  Response.json(corpo, { status, headers: { 'Cache-Control': 'no-store' } })

export const invalido = (erros) => json({ erro: 'Confira os campos.', erros }, 422)
export const conflito = (oque) =>
  json({ erro: `Outra pessoa alterou ${oque} enquanto a tela estava aberta. Feche, abra de novo e refaça a mudança.` }, 409)

// Interrompe a transação e desfaz tudo, devolvendo a resposta indicada.
export class Desistir extends Error {
  constructor(resposta) {
    super('transação desfeita')
    this.resposta = resposta
  }
}

export async function transacao(pool, trabalho) {
  const con = await pool.connect()
  try {
    await con.query('BEGIN')
    const resultado = await trabalho(con)
    await con.query('COMMIT')
    return resultado
  } catch (erro) {
    await con.query('ROLLBACK').catch(() => {})
    if (erro instanceof Desistir) return erro.resposta
    throw erro
  } finally {
    con.release()
  }
}

export function diferencas(campos, antes, depois) {
  const mudancas = {}
  for (const campo of campos) {
    const de = antes?.[campo] ?? null
    const para = depois?.[campo] ?? null
    if (de !== para) mudancas[campo] = { de, para }
  }
  return mudancas
}

export const anotar = (con, { pessoa, tarefa = null, assunto = null, acao, usuario, mudancas = {}, motivo = null }) =>
  con.query(
    'INSERT INTO historico (pessoa_id, tarefa_id, assunto, acao, usuario, mudancas, motivo) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [pessoa, tarefa, assunto, acao, usuario, JSON.stringify(mudancas), motivo])
