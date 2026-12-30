import { hojeAqui } from '../../src/dominio.js'
import { ENTIDADES, validarFicha } from '../../src/entidades.js'
import { proibido } from './acesso.js'
import { somarDias } from './automaticas.js'
import { anotar, Desistir, json, transacao } from './comum.js'

// A ordem respeita as ligações: primeiro o que é apontado, depois o que aponta.
const ORDEM = ['empresas', 'pessoas', 'projetos', 'doacoes']
const refs = (e) => ENTIDADES[e].campos.filter((c) => c.tipo === 'ref')
const contar = async (con, e) => (await con.query(`SELECT count(*)::int AS n FROM ${e}`)).rows[0].n

// Carga única dos dados do Airtable: apaga os exemplos fictícios e grava tudo, ou não muda nada.
// No pacote, as ligações vêm pelo código de origem, e aqui viram o número da ficha.
// "tarefas" traz o que completar: uma por pessoa, sem dono, com o prazo em dias a partir da carga.
// A lista é obrigatória, mesmo vazia: como a carga é única, esquecê-la não teria conserto.
export async function carregar(pool, usuario, perfil, pacote) {
  if (perfil !== 'Administrador') return proibido('Só um administrador pode fazer a carga.')
  const erros = []
  for (const e of ORDEM) {
    if (!Array.isArray(pacote?.[e])) return json({ erro: `Pacote incompleto: falta ${e}.` }, 422)
    const codigos = new Set()
    for (const r of pacote[e]) {
      if (!/^rec\w{14}$/.test(r.codigo ?? '') || codigos.has(r.codigo)) erros.push(`${e}: código ausente ou repetido (${r.codigo})`)
      codigos.add(r.codigo)
    }
  }
  const existe = Object.fromEntries(ORDEM.map((e) => [e, new Map(pacote[e].map((r, i) => [r.codigo, i + 1]))]))
  const fichas = {}
  for (const e of ORDEM) {
    fichas[e] = pacote[e].map((r) => {
      const entrada = { ...r }
      for (const { nome, para } of refs(e)) {
        if (r[nome] && !existe[para].has(r[nome])) erros.push(`${e} ${r.codigo}: ${nome} aponta para um registro que não veio`)
        entrada[nome] = existe[para]?.get(r[nome]) ?? null
      }
      const v = validarFicha(e, entrada, hojeAqui())
      for (const [campo, texto] of Object.entries(v.erros ?? {})) erros.push(`${e} ${r.codigo}, ${campo}: ${texto}`)
      return v.dados
    })
  }
  if (!Array.isArray(pacote.tarefas)) return json({ erro: 'Pacote incompleto: falta tarefas.' }, 422)
  const comTarefa = new Set()
  for (const { pessoa, descricao, dias } of pacote.tarefas) {
    if (!existe.pessoas.has(pessoa) || comTarefa.has(pessoa)) erros.push(`tarefas: pessoa ausente ou repetida (${pessoa})`)
    comTarefa.add(pessoa)
    if (typeof descricao !== 'string' || !descricao.trim() || [...descricao].length > 300) erros.push(`tarefas ${pessoa}: a descrição deve ter de 1 a 300 caracteres`)
    if (!Number.isInteger(dias) || dias < 1 || dias > 90) erros.push(`tarefas ${pessoa}: o prazo deve ser de 1 a 90 dias`)
  }
  if (erros.length) return json({ erro: `O arquivo tem ${erros.length} ${erros.length === 1 ? 'problema' : 'problemas'}. Nada foi gravado.`, problemas: erros.slice(0, 50) }, 422)

  return transacao(pool, async (con) => {
    await con.query('LOCK TABLE pessoas, empresas, projetos, doacoes IN ACCESS EXCLUSIVE MODE')
    const { rowCount: jaFeita } = await con.query('SELECT 1 FROM pessoas WHERE codigo_origem IS NOT NULL LIMIT 1')
    if (jaFeita) throw new Desistir(json({ erro: 'A carga já foi feita. Nada foi mudado.' }, 409))
    await con.query('TRUNCATE historico, tarefas, interacoes, entradas, documentos, doacoes, eventos, projetos, pessoas, empresas RESTART IDENTITY')
    await con.query("DELETE FROM usuarios WHERE email LIKE '%@example.com'")
    const ids = {}
    for (const e of ORDEM) {
      ids[e] = new Map()
      const internas = refs(e).filter((c) => c.para === e).map((c) => c.nome)
      const campos = ENTIDADES[e].campos.map((c) => c.nome)
      for (const [i, ficha] of fichas[e].entries()) {
        const r = pacote[e][i]
        const valores = campos.map((c) => {
          const ref = refs(e).find((x) => x.nome === c)
          if (!ref) return ficha[c]
          return internas.includes(c) || !r[c] ? null : ids[ref.para].get(r[c])
        })
        const { rows: [novo] } = await con.query(
          `INSERT INTO ${e} (codigo_origem, criado_em, ${campos.join(', ')}) VALUES ($1, coalesce($2::timestamptz, now()), ${campos.map((_, j) => `$${j + 3}`).join(', ')}) RETURNING id`,
          [r.codigo, r.criado_em ?? null, ...valores])
        ids[e].set(r.codigo, novo.id)
      }
      // Ligações dentro do mesmo cadastro, como o contato no ITT, só depois de todos existirem.
      for (const c of internas) {
        for (const r of pacote[e]) if (r[c]) await con.query(`UPDATE ${e} SET ${c} = $2 WHERE id = $1`, [ids[e].get(r.codigo), ids[e].get(r[c])])
      }
    }
    for (const { pessoa, descricao, dias } of pacote.tarefas) {
      const { rows: [t] } = await con.query(
        `INSERT INTO tarefas (pessoa_id, fila, descricao, prazo_original, prazo) VALUES ($1, 'Completar cadastro', $2, $3, $3) RETURNING id`,
        [ids.pessoas.get(pessoa), descricao.trim(), somarDias(hojeAqui(), dias)])
      await anotar(con, { registro: ids.pessoas.get(pessoa), tarefa: t.id, assunto: descricao.trim(), acao: 'criou', usuario })
    }
    const total = {}
    for (const e of ORDEM) {
      total[e] = await contar(con, e)
      if (total[e] !== pacote[e].length) throw new Error(`Contagem de ${e} não confere`)
    }
    total.tarefas = await contar(con, 'tarefas')
    if (total.tarefas !== pacote.tarefas.length) throw new Error('Contagem de tarefas não confere')
    const { rows: [{ soma }] } = await con.query('SELECT coalesce(sum(valor), 0)::float8 AS soma FROM doacoes')
    const esperado = Math.round(fichas.doacoes.reduce((a, d) => a + (d.valor ?? 0), 0) * 100) / 100
    if (soma !== esperado) throw new Error('A soma das doações não confere')
    await anotar(con, { entidade: 'carga', assunto: 'Carga inicial do Airtable', acao: 'criou', usuario, mudancas: total })
    return json({ total, soma })
  })
}
