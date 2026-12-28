import { getDatabase } from '@netlify/database'
import { verificarMensais } from '../lib/automaticas.js'
import { avisarEquipe, enviarPeloGmail } from '../lib/avisos.js'

// 8h, 8h20 e 8h40 em São Paulo (a Netlify usa o horário UTC). Quem já recebeu não recebe de novo.
export const config = { schedule: '0,20,40 11 * * *' }

export default async () => {
  const { pool } = getDatabase()
  // Se a verificação falhar, os avisos saem assim mesmo.
  const criadas = await verificarMensais(pool).catch((erro) => { console.error('Falha ao verificar as doações mensais:', erro.message) })
  const { enviados, falhas } = await avisarEquipe(pool, process.env.URL, enviarPeloGmail)
  console.log(`Aviso da manhã: ${enviados} enviados, ${falhas} falhas, ${criadas ?? '?'} doações mensais a conferir`)
}
