import { diasUteis, hojeAqui } from '../../src/dominio.js'
import { anotar, transacao } from './comum.js'

const ROTINA = 'Rotina automática'
const dataBR = (iso) => iso.split('-').reverse().join('/')
export function somarDias(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// A tarefa vai para quem cuida da pessoa; se ninguém cuida, fica sem dono.
const CUIDA = "(SELECT u.email FROM usuarios u WHERE u.email = p.responsavel AND u.ativo) AS responsavel"

async function criarTarefa(con, usuario, { pessoa, fila, descricao, prazo, doacao = null, mensal = null }) {
  const { rows: [t] } = await con.query(
    `INSERT INTO tarefas (pessoa_id, fila, descricao, responsavel, prazo_original, prazo, doacao_id, mensal_de)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $7) ON CONFLICT DO NOTHING RETURNING id`,
    [pessoa.id, fila, descricao, pessoa.responsavel, prazo, doacao, mensal])
  if (t) await anotar(con, { registro: pessoa.id, tarefa: t.id, assunto: descricao, acao: 'criou', usuario })
  return Boolean(t)
}

// Uma gravação por vez sobre a mesma pessoa: sem isso, a rotina das 8h e alguém registrando a doação não se enxergam.
const segurar = (con, pessoa) => con.query('SELECT 1 FROM pessoas WHERE id = $1 FOR NO KEY UPDATE', [pessoa])

async function encerrar(con, usuario, condicao, valores, motivo) {
  const { rows } = await con.query(
    `UPDATE tarefas SET situacao = 'Cancelada', motivo = $1, versao = versao + 1, alterado_em = now()
      WHERE situacao IN ('Aberta', 'Aguardando') AND ${condicao} RETURNING id, pessoa_id, descricao`, [motivo, ...valores])
  for (const t of rows) await anotar(con, { registro: t.pessoa_id, tarefa: t.id, assunto: t.descricao, acao: 'cancelou', usuario, motivo })
}

const CHEGOU = 'A doação chegou.'

async function mudarTarefa(con, usuario, t, mudancas) {
  const cs = Object.keys(mudancas)
  await con.query(
    `UPDATE tarefas SET ${cs.map((c, i) => `${c} = $${i + 2}`).join(', ')}, versao = versao + 1, alterado_em = now() WHERE id = $1`,
    [t.id, ...Object.values(mudancas)])
  const vistas = Object.fromEntries(['situacao', 'prazo', 'responsavel'].filter((c) => c in mudancas).map((c) => [c, { de: t[c], para: mudancas[c] }]))
  await anotar(con, { registro: mudancas.pessoa_id ?? t.pessoa_id, tarefa: t.id, assunto: mudancas.descricao ?? t.descricao, acao: 'alterou', usuario, mudancas: vistas })
}

// Doação incluída ou alterada: a tarefa de agradecer acompanha o que a doação diz agora.
// Doações com mais de 30 dias não geram agradecimento, para ninguém receber um obrigado fora de hora.
export async function aposDoacao(con, usuario, d, antes = null) {
  const hoje = hojeAqui()
  if (d.pessoa_id && d.tipo === 'Financeira') {
    await segurar(con, d.pessoa_id)
    await encerrar(con, usuario, 'pessoa_id = $2 AND $3::date >= mensal_de - 10', [d.pessoa_id, d.recebida_em], CHEGOU)
  }
  if (d.agradecida) {
    await encerrar(con, usuario, 'doacao_id = $2', [d.id], 'A doação foi marcada como agradecida.')
    return null
  }
  const { rows: [t] } = await con.query(
    'SELECT id, pessoa_id, descricao, situacao, responsavel, prazo::text FROM tarefas WHERE doacao_id = $1 FOR UPDATE', [d.id])
  const reabrir = Boolean(t && antes?.agradecida)
  const aberta = ['Aberta', 'Aguardando'].includes(t?.situacao)
  if (t ? !aberta && !reabrir : d.recebida_em < somarDias(hoje, -30)) return null
  const { rows: [pessoa] } = await con.query(
    `SELECT p.id, ${CUIDA} FROM pessoas p WHERE CASE WHEN $1::int IS NOT NULL THEN p.id = $1 ELSE p.empresa_id = $2 END ORDER BY p.id LIMIT 1`,
    [d.pessoa_id, d.empresa_id])
  const outroDoador = antes && (antes.pessoa_id !== d.pessoa_id || antes.empresa_id !== d.empresa_id)
  if (!pessoa) {
    if (outroDoador) await encerrar(con, usuario, 'doacao_id = $2', [d.id], 'A doação passou para uma empresa sem contato cadastrado.')
    return 'sem contato'
  }
  const descricao = `Agradecer a doação de ${dataBR(d.recebida_em)}`
  const prazo = diasUteis(hoje, 2)
  if (!t) {
    await criarTarefa(con, usuario, { pessoa, fila: 'Agradecer', descricao, prazo, doacao: d.id })
    return 'criada'
  }
  const mudancas = {
    ...(reabrir && { situacao: 'Aberta', motivo: null, conclusao_id: null, prazo }),
    ...(outroDoador && t.pessoa_id !== pessoa.id && { pessoa_id: pessoa.id, responsavel: pessoa.responsavel }),
    ...(t.descricao !== descricao && { descricao }),
  }
  if (!Object.keys(mudancas).length) return null
  await mudarTarefa(con, usuario, t, mudancas)
  return reabrir || mudancas.pessoa_id ? 'criada' : null
}

// Último vencimento que já passou da tolerância. Dia 31 vira o último dia nos meses curtos.
export function ultimoVencimento(dia, hoje, tolerancia = 5) {
  const limite = somarDias(hoje, -tolerancia)
  const [ano, mes] = limite.split('-').map(Number)
  for (const m of [mes, mes - 1]) {
    const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate()
    const v = new Date(Date.UTC(ano, m - 1, Math.min(dia, ultimo))).toISOString().slice(0, 10)
    if (v <= limite) return v
  }
}

// Doação mensal que não apareceu: uma tarefa por vencimento, e nenhuma nova enquanto houver outra aberta.
export async function verificarMensais(pool, hoje = hojeAqui()) {
  const { rows } = await pool.query(
    `SELECT p.id, p.mensal_dia, p.mensal_desde::text, ${CUIDA} FROM pessoas p
      WHERE p.mensal_dia IS NOT NULL AND p.mensal_desde IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM tarefas t WHERE t.pessoa_id = p.id AND t.mensal_de IS NOT NULL AND t.situacao IN ('Aberta', 'Aguardando'))`)
  let criadas = 0
  for (const pessoa of rows) {
    const vencimento = ultimoVencimento(pessoa.mensal_dia, hoje)
    if (vencimento < pessoa.mensal_desde) continue
    await transacao(pool, async (con) => {
      await segurar(con, pessoa.id)
      const { rowCount } = await con.query(
        "SELECT 1 FROM doacoes WHERE pessoa_id = $1 AND tipo = 'Financeira' AND recebida_em >= $2::date - 10 LIMIT 1", [pessoa.id, vencimento])
      if (rowCount) return
      // A doação que tinha encerrado esta pergunta foi apagada ou corrigida: a pergunta volta.
      const { rows: [t] } = await con.query(
        "SELECT id, pessoa_id, descricao, situacao, responsavel, prazo::text FROM tarefas WHERE pessoa_id = $1 AND mensal_de = $2 AND situacao = 'Cancelada' AND motivo = $3 FOR UPDATE",
        [pessoa.id, vencimento, CHEGOU])
      if (t) {
        await mudarTarefa(con, ROTINA, t, { situacao: 'Aberta', motivo: null, prazo: diasUteis(hoje, 2) })
        criadas++
        return
      }
      criadas += await criarTarefa(con, ROTINA, {
        pessoa, fila: 'Doação mensal', prazo: diasUteis(hoje, 2), mensal: vencimento,
        descricao: `A doação mensal de ${dataBR(vencimento)} não apareceu. Conferir com o financeiro e, se for o caso, perguntar se está tudo bem`,
      })
    })
  }
  return criadas
}

// Doação recente, não agradecida e sem tarefa: a empresa pode ter ganhado um contato depois.
export async function verificarAgradecimentos(pool, hoje = hojeAqui()) {
  const { rows } = await pool.query(
    `SELECT d.id FROM doacoes d
      WHERE d.agradecida IS NOT TRUE AND d.recebida_em >= $1 AND NOT EXISTS (SELECT 1 FROM tarefas t WHERE t.doacao_id = d.id)`, [somarDias(hoje, -30)])
  let criadas = 0
  for (const { id } of rows) {
    criadas += await transacao(pool, async (con) => {
      // Lida de novo aqui: alguém pode tê-la mudado depois da consulta acima.
      const { rows: [d] } = await con.query('SELECT id, pessoa_id, empresa_id, tipo, agradecida, recebida_em::text FROM doacoes WHERE id = $1 FOR UPDATE', [id])
      return d ? (await aposDoacao(con, ROTINA, d)) === 'criada' : false
    })
  }
  return criadas
}

// Tarefa aberta de quem não entra mais no CRM: fica sem dono, à vista de todos.
export async function soltarInativos(con, usuario = ROTINA) {
  const { rows } = await con.query(
    `SELECT t.id, t.pessoa_id, t.descricao, t.responsavel FROM tarefas t JOIN usuarios u ON u.email = t.responsavel
      WHERE t.situacao IN ('Aberta', 'Aguardando') AND NOT u.ativo ORDER BY t.id FOR UPDATE OF t`)
  for (const t of rows) await mudarTarefa(con, usuario, t, { responsavel: null })
  return rows.length
}

// Ronda da manhã, antes dos avisos: procura o que ficou solto. Se uma parte falhar, as outras seguem.
export async function ronda(pool) {
  const partes = {
    inativos: () => transacao(pool, (con) => soltarInativos(con)),
    mensais: () => verificarMensais(pool),
    agradecimentos: () => verificarAgradecimentos(pool),
  }
  const feito = {}
  for (const [nome, parte] of Object.entries(partes)) {
    feito[nome] = await parte().catch((erro) => { console.error(`Falha na ronda (${nome}):`, erro.message); return '?' })
  }
  return feito
}
