import { hojeAqui, validarEntrada } from '../../src/dominio.js'
import { anotar, Desistir, invalido, json, transacao } from './comum.js'
import { exigirResponsavel } from './tarefas.js'

// A situação não é gravada: ela vem da tarefa criada com a entrada.
export async function listarEntradas(pool) {
  const { rows } = await pool.query(
    `SELECT e.id, e.recebida_em::text, e.assunto, e.canal, e.conteudo, e.pessoa_id, coalesce(u.nome, t.responsavel) AS responsavel, t.prazo::text,
            CASE WHEN t.situacao = 'Concluída' THEN 'Respondida' WHEN t.situacao = 'Cancelada' THEN 'Encerrada sem resposta' 
                 WHEN t.responsavel IS NULL THEN 'Sem dono' ELSE 'Aguardando resposta' END AS situacao
       FROM entradas e JOIN tarefas t ON t.entrada_id = e.id LEFT JOIN usuarios u ON u.email = t.responsavel
      ORDER BY e.recebida_em DESC, e.id DESC`)
  return rows
}

// Contato novo, entrada e tarefa de responder: ou grava tudo, ou não grava nada.
// Sem responsável escolhido, a tarefa fica sem dono.
export async function criarEntrada(pool, usuario, entrada) {
  const { dados, erros } = validarEntrada(entrada, hojeAqui())
  if (erros) return invalido(erros)
  return transacao(pool, async (con) => {
    // O mesmo envio repetido espera o primeiro terminar e não duplica nada.
    await con.query('SELECT pg_advisory_xact_lock(hashtext($1))', [dados.envio.toLowerCase()])
    if ((await con.query('SELECT 1 FROM entradas WHERE envio = $1', [dados.envio])).rowCount) return json({ repetido: true })
    let pessoa = dados.pessoa_id
    if (dados.nova) {
      const { nome, email, telefone } = dados.nova
      const { rows: [igual] } = email ? await con.query('SELECT nome FROM pessoas WHERE lower(email) = $1 LIMIT 1', [email]) : { rows: [] }
      if (igual) throw new Desistir(invalido({ email: `Já existe uma ficha com este e-mail: ${igual.nome}. Escolha-a na lista.` }))
      const { rows: [p] } = await con.query(
        `INSERT INTO pessoas (nome, email, telefone, papeis, situacao) VALUES ($1, $2, $3, '{Lead}', 'Em prospecção') RETURNING id`, [nome, email, telefone])
      pessoa = p.id
      await anotar(con, { registro: pessoa, acao: 'criou', usuario })
    } else {
      const { rowCount } = await con.query('SELECT 1 FROM pessoas WHERE id = $1 FOR SHARE', [pessoa])
      if (!rowCount) throw new Desistir(invalido({ pessoa_id: 'Esta ficha já foi excluída.' }))
    }
    if (dados.responsavel) await exigirResponsavel(con, dados.responsavel)
    const { rows: [e] } = await con.query(
      'INSERT INTO entradas (envio, recebida_em, assunto, canal, conteudo, pessoa_id, autor) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      [dados.envio, dados.recebida_em, dados.assunto, dados.canal, dados.conteudo, pessoa, usuario])
    const resumo = [...dados.conteudo.replace(/\s+/g, ' ')]
    const descricao = `Responder${dados.assunto === 'Outro' ? '' : ` (${dados.assunto})`}: ${resumo.slice(0, 120).join('')}${resumo.length > 120 ? '…' : ''}`
    const { rows: [t] } = await con.query(
      `INSERT INTO tarefas (pessoa_id, entrada_id, fila, descricao, responsavel, prazo_original, prazo)
       VALUES ($1, $2, 'Responder entradas', $3, $4, $5, $5) RETURNING id`, [pessoa, e.id, descricao, dados.responsavel, dados.prazo])
    await anotar(con, { registro: pessoa, tarefa: t.id, assunto: descricao, acao: 'criou', usuario })
    return json({ entrada: e.id }, 201)
  })
}
