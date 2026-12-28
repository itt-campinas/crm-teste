import { hojeAqui } from '../../src/dominio.js'
import { proibido } from './acesso.js'
import { anotar, transacao } from './comum.js'
import { gerarPlanilha } from './planilha.js'

// Tabela nova entra aqui também; um teste avisa se for esquecida.
export const TABELAS = ['pessoas', 'empresas', 'doacoes', 'projetos', 'eventos', 'documentos', 'entradas', 'interacoes', 'tarefas', 'usuarios', 'historico']
// Ao lado do número da ficha ligada, a planilha traz também o nome.
const LIGACOES = {
  pessoa_id: 'pessoas', contato_itt_id: 'pessoas', responsavel_id: 'pessoas',
  empresa_id: 'empresas', patrocinador_id: 'empresas', projeto_id: 'projetos', evento_id: 'eventos',
}

// Cópia de tudo o que está no banco, em uma planilha com uma aba por tabela. Só o administrador a baixa, e isso fica no histórico.
export async function copiar(pool, usuario, perfil) {
  if (perfil !== 'Administrador') return proibido('Só um administrador pode baixar a cópia dos dados.')
  const abas = await transacao(pool, async (con) => {
    // Todas as abas mostram o mesmo instante, mesmo que alguém esteja gravando.
    await con.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    const lidas = {}
    for (const t of TABELAS) {
      const { rows: colunas } = await con.query(
        'SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position', [t])
      const { rows } = await con.query(`SELECT row_to_json(t) AS linha FROM ${t} t ORDER BY ${t === 'usuarios' ? 'email' : 'id'}`)
      lidas[t] = { colunas: colunas.map((c) => c.column_name), linhas: rows.map((r) => r.linha) }
    }
    await anotar(con, { entidade: 'copia', assunto: 'Cópia dos dados', acao: 'criou', usuario })
    return lidas
  })
  const nomes = Object.fromEntries([...new Set(Object.values(LIGACOES))].map((t) => [t, new Map(abas[t].linhas.map((l) => [l.id, l.nome]))]))
  const planilha = gerarPlanilha(TABELAS.map((t) => {
    const ligadas = abas[t].colunas.filter((c) => LIGACOES[c])
    return {
      nome: t === 'interacoes' ? 'conversas' : t,
      colunas: abas[t].colunas.flatMap((c) => (LIGACOES[c] ? [c, c.replace(/_id$/, '_nome')] : [c])),
      linhas: abas[t].linhas.map((l) => ({ ...l, ...Object.fromEntries(ligadas.map((c) => [c.replace(/_id$/, '_nome'), nomes[LIGACOES[c]].get(l[c])])) })),
    }
  }))
  return new Response(planilha, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="CRM-do-ITT-copia-${hojeAqui()}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}
