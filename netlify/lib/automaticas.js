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

async function encerrar(con, usuario, condicao, valores, motivo) {
  const { rows } = await con.query(
    `UPDATE tarefas SET situacao = 'Cancelada', motivo = $1, versao = versao + 1, alterado_em = now()
      WHERE situacao IN ('Aberta', 'Aguardando') AND ${condicao} RETURNING id, pessoa_id, descricao`, [motivo, ...valores])
  for (const t of rows) await anotar(con, { registro: t.pessoa_id, tarefa: t.id, assunto: t.descricao, acao: 'cancelou', usuario, motivo })
}

// Doação nova: encerra a pergunta sobre a mensal que faltava e cria a tarefa de agradecer.
// Doações com mais de 30 dias não geram agradecimento, para ninguém receber um obrigado fora de hora.
export async function aposDoacao(con, usuario, d) {
  const hoje = hojeAqui()
  if (d.pessoa_id && d.tipo === 'Financeira') {
    await encerrar(con, usuario, 'pessoa_id = $2 AND $3::date >= mensal_de - 10', [d.pessoa_id, d.recebida_em], 'A doação chegou.')
  }
  if (d.agradecida || d.recebida_em < somarDias(hoje, -30)) return null
  const { rows: [pessoa] } = await con.query(
    `SELECT p.id, ${CUIDA} FROM pessoas p WHERE CASE WHEN $1::int IS NOT NULL THEN p.id = $1 ELSE p.empresa_id = $2 END ORDER BY p.id LIMIT 1`,
    [d.pessoa_id, d.empresa_id])
  if (!pessoa) return 'sem contato'
  await criarTarefa(con, usuario, {
    pessoa, fila: 'Agradecer', descricao: `Agradecer a doação de ${dataBR(d.recebida_em)}`, prazo: diasUteis(hoje, 2), doacao: d.id,
  })
  return 'criada'
}

export const aposAgradecer = (con, usuario, doacao) =>
  encerrar(con, usuario, 'doacao_id = $2', [doacao], 'A doação foi marcada como agradecida.')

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
      const { rowCount } = await con.query(
        "SELECT 1 FROM doacoes WHERE pessoa_id = $1 AND tipo = 'Financeira' AND recebida_em >= $2::date - 10 LIMIT 1", [pessoa.id, vencimento])
      if (rowCount) return
      criadas += await criarTarefa(con, ROTINA, {
        pessoa, fila: 'Doação mensal', prazo: diasUteis(hoje, 2), mensal: vencimento,
        descricao: `A doação mensal de ${dataBR(vencimento)} não apareceu. Conferir com o financeiro e, se for o caso, perguntar se está tudo bem`,
      })
    })
  }
  return criadas
}
