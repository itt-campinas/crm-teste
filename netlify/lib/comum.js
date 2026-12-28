export const json = (corpo, status = 200) =>
  Response.json(corpo, { status, headers: { 'Cache-Control': 'no-store' } })

export const invalido = (erros) => json({ erro: 'Confira os campos.', erros }, 422)
export const conflito = (oque) =>
  json({ erro: `Outra pessoa alterou ${oque} enquanto a tela estava aberta. Feche, abra de novo e refaça a mudança.` }, 409)

// Enquanto não houver a carga do Airtable, tudo no banco é exemplo fictício.
export const soExemplos = async (pool) =>
  !(await pool.query('SELECT 1 FROM pessoas WHERE codigo_origem IS NOT NULL LIMIT 1')).rowCount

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
    // Ligação com outro registro: impede excluir o que está em uso ou apontar para o que já saiu.
    if (erro.code === '23503') return json({ erro: 'Há outros registros ligados a este, ou o item escolhido já foi excluído. Atualize a página e confira.' }, 409)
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
    if (JSON.stringify(de) !== JSON.stringify(para)) mudancas[campo] = { de, para }
  }
  return mudancas
}

export const anotar = (con, { entidade = 'pessoas', registro = null, tarefa = null, assunto = null, acao, usuario, mudancas = {}, motivo = null }) =>
  con.query(
    'INSERT INTO historico (entidade, registro_id, tarefa_id, assunto, acao, usuario, mudancas, motivo) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [entidade, registro, tarefa, assunto, acao, usuario, JSON.stringify(mudancas), motivo])
