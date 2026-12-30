import { hojeAqui, SEM_CONVERSA, validarConclusao, validarMudanca, validarRegistro } from '../../src/dominio.js'
import { anotar, conflito, Desistir, diferencas, invalido, json, soExemplos, transacao } from './comum.js'

const COLUNAS = 'id, fila, pessoa_id, entrada_id, doacao_id, descricao, responsavel, prazo::text, prazo_original::text, situacao, motivo, versao'

export async function fila(pool, usuario, perfil) {
  const [tarefas, equipe, ficticios] = await Promise.all([
    pool.query(
      `SELECT t.id, t.pessoa_id, t.doacao_id, p.nome, t.fila, t.descricao, t.responsavel, u.nome AS responsavel_nome,
              t.prazo::text, t.prazo_original::text, t.situacao, t.motivo, t.versao,
              CASE WHEN e.id IS NOT NULL THEN json_build_object('canal', e.canal, 'assunto', e.assunto, 'conteudo', e.conteudo, 'recebida_em', e.recebida_em) END AS entrada
         FROM tarefas t JOIN pessoas p ON p.id = t.pessoa_id LEFT JOIN usuarios u ON u.email = t.responsavel LEFT JOIN entradas e ON e.id = t.entrada_id
        WHERE t.situacao IN ('Aberta', 'Aguardando') ORDER BY t.prazo, t.id`),
    pool.query('SELECT email, nome FROM usuarios WHERE ativo ORDER BY lower(nome)'),
    soExemplos(pool),
  ])
  return json({ hoje: hojeAqui(), eu: usuario, perfil, ficticios, equipe: equipe.rows, tarefas: tarefas.rows })
}

export async function exigirResponsavel(con, email) {
  const { rowCount } = await con.query('SELECT 1 FROM usuarios WHERE email = $1 AND ativo', [email])
  if (!rowCount) throw new Desistir(invalido({ responsavel: 'Escolha alguém da equipe.' }))
}

async function travar(con, id, versao, pessoa) {
  const { rows: [t] } = await con.query(`SELECT ${COLUNAS} FROM tarefas WHERE id = $1 FOR UPDATE`, [id])
  if (!t || (pessoa && t.pessoa_id !== pessoa)) throw new Desistir(json({ erro: 'Esta tarefa não existe mais.' }, 404))
  if (t.versao !== versao || !['Aberta', 'Aguardando'].includes(t.situacao)) throw new Desistir(conflito('esta tarefa'))
  return t
}

// Concluir a tarefa de agradecer já marca a doação, para ninguém anotar duas vezes.
async function marcarAgradecida(con, usuario, id) {
  const { rows: [antes] } = await con.query('SELECT agradecida, agradecida_por FROM doacoes WHERE id = $1 FOR UPDATE', [id])
  if (antes.agradecida) return
  const { rows: [depois] } = await con.query(
    `UPDATE doacoes SET agradecida = true, agradecida_por = (SELECT nome FROM usuarios WHERE email = $2), versao = versao + 1, alterado_em = now()
      WHERE id = $1 RETURNING agradecida, agradecida_por`, [id, usuario])
  await anotar(con, { entidade: 'doacoes', registro: id, acao: 'alterou', usuario, mudancas: diferencas(['agradecida', 'agradecida_por'], antes, depois) })
}

// "Pegar para mim": só vale para tarefa sem dono. Se dois clicarem juntos, fica com o primeiro.
export async function pegar(pool, usuario, id) {
  return transacao(pool, async (con) => {
    const { rows: [t] } = await con.query(
      `UPDATE tarefas SET responsavel = $2, versao = versao + 1, alterado_em = now()
        WHERE id = $1 AND responsavel IS NULL AND situacao IN ('Aberta', 'Aguardando') RETURNING pessoa_id, descricao`, [id, usuario])
    if (!t) throw new Desistir(json({ erro: 'Esta tarefa já tem dono ou já foi encerrada. Atualize a página.' }, 409))
    await anotar(con, { registro: t.pessoa_id, tarefa: id, assunto: t.descricao, acao: 'alterou', usuario, mudancas: { responsavel: { de: null, para: usuario } } })
    return json({ tarefa: id })
  })
}

// Conversa, conclusão das tarefas e próximo passo: ou grava tudo, ou não grava nada.
export async function registrar(pool, usuario, entrada) {
  const hoje = hojeAqui()
  const { dados, erros } = validarRegistro(entrada, hoje)
  if (erros) return invalido(erros)
  return transacao(pool, async (con) => {
    const { rows: [pessoa] } = await con.query('SELECT empresa_id FROM pessoas WHERE id = $1 FOR SHARE', [dados.pessoa_id])
    if (!pessoa) throw new Desistir(json({ erro: 'Esta ficha já foi excluída.' }, 404))
    const { rows: [conversa] } = await con.query(
      `INSERT INTO interacoes (envio, pessoa_id, empresa_id, data, canal, resumo, resultado, autor) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (envio) DO NOTHING RETURNING id`,
      [dados.envio, dados.pessoa_id, pessoa.empresa_id, dados.data, dados.canal, dados.resumo, dados.resultado, usuario])
    if (!conversa) return json({ repetido: true })

    for (const { id, versao } of dados.concluir.toSorted((a, b) => a.id - b.id)) {
      const t = await travar(con, id, versao, dados.pessoa_id)
      await con.query(
        `UPDATE tarefas SET situacao = 'Concluída', conclusao_id = $2, responsavel = coalesce(responsavel, $3), versao = versao + 1, alterado_em = now() WHERE id = $1`,
        [id, conversa.id, usuario])
      if (t.entrada_id) await con.query('UPDATE interacoes SET entrada_id = $2 WHERE id = $1 AND entrada_id IS NULL', [conversa.id, t.entrada_id])
      if (t.doacao_id) await marcarAgradecida(con, usuario, t.doacao_id)
      await anotar(con, { registro: t.pessoa_id, tarefa: id, assunto: t.descricao, acao: 'concluiu', usuario })
    }
    if (dados.proxima) {
      const { descricao, responsavel, prazo, fila: qual } = dados.proxima
      await exigirResponsavel(con, responsavel)
      const { rows: [nova] } = await con.query(
        `INSERT INTO tarefas (pessoa_id, origem_id, fila, descricao, responsavel, prazo_original, prazo)
         VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`,
        [dados.pessoa_id, conversa.id, qual, descricao, responsavel, prazo])
      await anotar(con, { registro: dados.pessoa_id, tarefa: nova.id, assunto: descricao, acao: 'criou', usuario })
    }
    return json({ conversa: conversa.id }, 201)
  })
}

// Concluir sem conversa, só para completar cadastro. O último contato da pessoa não muda.
export async function concluir(pool, usuario, id, entrada) {
  const { dados, erros } = validarConclusao(entrada)
  if (erros) return invalido(erros)
  return transacao(pool, async (con) => {
    const t = await travar(con, id, entrada?.versao)
    if (t.fila !== SEM_CONVERSA) throw new Desistir(json({ erro: 'Para concluir esta tarefa, registre a conversa.' }, 422))
    await con.query(
      `UPDATE tarefas SET situacao = 'Concluída', motivo = $2, responsavel = coalesce(responsavel, $3), versao = versao + 1, alterado_em = now() WHERE id = $1`,
      [id, dados.nota, usuario])
    await anotar(con, { registro: t.pessoa_id, tarefa: id, assunto: t.descricao, acao: 'concluiu', usuario, motivo: dados.nota })
    return json({ tarefa: id })
  })
}

export async function mudar(pool, usuario, id, entrada) {
  return transacao(pool, async (con) => {
    const atual = await travar(con, id, entrada?.versao)
    const { dados, erros } = validarMudanca(entrada, hojeAqui(), atual)
    if (erros) throw new Desistir(invalido(erros))
    if (dados.responsavel && dados.responsavel !== atual.responsavel) await exigirResponsavel(con, dados.responsavel)
    const mudancas = diferencas(['situacao', 'prazo', 'responsavel'], atual, dados)
    if (!Object.keys(mudancas).length) throw new Desistir(json({ erro: 'Nada mudou: altere o prazo, o responsável ou a situação.' }, 422))
    await con.query(
      `UPDATE tarefas SET situacao = $2, prazo = $3, responsavel = $4, motivo = $5, versao = versao + 1, alterado_em = now() WHERE id = $1`,
      [id, dados.situacao, dados.prazo, dados.responsavel, dados.motivo])
    await anotar(con, {
      registro: atual.pessoa_id, tarefa: atual.id, assunto: atual.descricao, usuario, mudancas,
      acao: dados.situacao === 'Cancelada' ? 'cancelou' : 'alterou', motivo: dados.motivo,
    })
    return json({ tarefa: atual.id })
  })
}
