import { hojeAqui } from '../../src/dominio.js'
import { ENTIDADES, validarFicha } from '../../src/entidades.js'
import { proibido, veRestritos } from './acesso.js'
import { aposDoacao } from './automaticas.js'
import { anotar, conflito, Desistir, diferencas, invalido, json, transacao } from './comum.js'
import { listarEntradas } from './entradas.js'

const leitura = (c) => (c.tipo === 'data' ? `${c.nome}::text` : c.tipo === 'valor' ? `${c.nome}::float8` : c.nome)
const nomes = (e) => ENTIDADES[e].campos.map((c) => c.nome)
const colunas = (e) => ['id', ...ENTIDADES[e].campos.map(leitura), 'versao'].join(', ')
// Campos calculados: a data do último contato vem das conversas, e ninguém precisa digitá-la.
const CALCULADOS = {
  pessoas: ', (SELECT max(i.data)::text FROM interacoes i WHERE i.pessoa_id = pessoas.id) AS ultimo_contato',
  empresas: ', (SELECT max(i.data)::text FROM interacoes i WHERE i.empresa_id = empresas.id) AS ultimo_contato',
}
const restritos = (e) => ENTIDADES[e].campos.filter((c) => c.restrito).map((c) => c.nome)

// Quem não pode ver um campo restrito recebe só a informação de que ele está preenchido.
function mascarar(e, ficha, perfil) {
  if (veRestritos(perfil)) return ficha
  const ocultos = restritos(e).filter((c) => ficha[c] !== null)
  return { ...ficha, ...Object.fromEntries(ocultos.map((c) => [c, null])), ocultos }
}

export async function listarTudo(pool, perfil) {
  const listas = await Promise.all(Object.keys(ENTIDADES).map(async (e) => {
    const { rows } = await pool.query(`SELECT ${colunas(e)}${CALCULADOS[e] ?? ''} FROM ${e} ORDER BY ${ENTIDADES[e].ordem}`)
    return [e, rows.map((f) => mascarar(e, f, perfil))]
  }))
  return json({ ...Object.fromEntries(listas), entradas: await listarEntradas(pool) })
}

export async function detalhes(pool, perfil, e, id) {
  const [conversas, historico] = await Promise.all([
    e === 'pessoas' ? pool.query(
      `SELECT i.id, i.data::text, i.canal, i.resumo, i.resultado, em.nome AS empresa, coalesce(u.nome, i.autor) AS autor
         FROM interacoes i LEFT JOIN usuarios u ON u.email = i.autor LEFT JOIN empresas em ON em.id = i.empresa_id
        WHERE i.pessoa_id = $1 ORDER BY i.data DESC, i.id DESC LIMIT 50`, [id]) : { rows: [] },
    pool.query(
      `SELECT h.acao, coalesce(u.nome, h.usuario) AS usuario, h.assunto, h.mudancas, h.motivo, h.em
         FROM historico h LEFT JOIN usuarios u ON u.email = h.usuario
        WHERE h.entidade = $1 AND h.registro_id = $2 ORDER BY h.id DESC LIMIT 50`, [e, id]),
  ])
  if (!veRestritos(perfil)) {
    for (const h of historico.rows) for (const c of restritos(e)) if (h.mudancas[c]) h.mudancas[c] = { oculto: true }
  }
  return json({ conversas: conversas.rows, historico: historico.rows })
}

export async function criar(pool, usuario, perfil, e, entrada) {
  const { dados, erros } = validarFicha(e, entrada, hojeAqui())
  if (erros) return invalido(erros)
  const cs = nomes(e)
  return transacao(pool, async (con) => {
    const { rows: [nova] } = await con.query(
      `INSERT INTO ${e} (${cs.join(', ')}) VALUES (${cs.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${colunas(e)}`,
      cs.map((c) => dados[c]))
    await anotar(con, { entidade: e, registro: nova.id, acao: 'criou', usuario, mudancas: diferencas(cs, null, nova) })
    const agradecimento = e === 'doacoes' ? await aposDoacao(con, usuario, nova) : undefined
    return json({ ficha: mascarar(e, nova, perfil), agradecimento }, 201)
  })
}

async function travar(con, e, id, versao) {
  const { rows: [atual] } = await con.query(`SELECT ${colunas(e)} FROM ${e} WHERE id = $1 FOR UPDATE`, [id])
  if (!atual) throw new Desistir(json({ erro: 'Esta ficha já foi excluída.' }, 404))
  if (atual.versao !== versao) throw new Desistir(conflito('esta ficha'))
  return atual
}

export async function alterar(pool, usuario, perfil, e, id, entrada) {
  const { dados, erros } = validarFicha(e, entrada, hojeAqui())
  if (erros) return invalido(erros)
  const cs = nomes(e)
  return transacao(pool, async (con) => {
    const atual = await travar(con, e, id, entrada.versao)
    // Quem não vê o campo pode preenchê-lo se estiver vazio, mas não trocar nem apagar o que existe.
    if (!veRestritos(perfil)) for (const c of restritos(e)) dados[c] = atual[c] ?? dados[c]
    const mudancas = diferencas(cs, atual, dados)
    if (!Object.keys(mudancas).length) return json({ ficha: mascarar(e, atual, perfil) })
    const { rows: [nova] } = await con.query(
      `UPDATE ${e} SET ${cs.map((c, i) => `${c} = $${i + 2}`).join(', ')}, versao = versao + 1, alterado_em = now()
        WHERE id = $1 RETURNING ${colunas(e)}`,
      [id, ...cs.map((c) => dados[c])])
    await anotar(con, { entidade: e, registro: id, acao: 'alterou', usuario, mudancas })
    const agradecimento = e === 'doacoes' ? await aposDoacao(con, usuario, nova, atual) : undefined
    return json({ ficha: mascarar(e, nova, perfil), agradecimento })
  })
}

export async function excluir(pool, usuario, perfil, e, id, entrada) {
  if (perfil !== 'Administrador') return proibido('Só um administrador pode excluir fichas.')
  return transacao(pool, async (con) => {
    const atual = await travar(con, e, id, entrada?.versao)
    await con.query(`DELETE FROM ${e} WHERE id = $1`, [id])
    await anotar(con, { entidade: e, registro: id, acao: 'excluiu', usuario, mudancas: diferencas(nomes(e), atual, null) })
    return json({ excluida: id })
  })
}
