import { getDatabase } from '@netlify/database'
import { ronda } from '../lib/automaticas.js'
import { avisarEquipe, enviarPeloGmail } from '../lib/avisos.js'

// 8h, 8h20 e 8h40 em São Paulo (a Netlify usa o horário UTC). Quem já recebeu não recebe de novo.
export const config = { schedule: '0,20,40 11 * * *' }

export default async () => {
  const { pool } = getDatabase()
  const feito = await ronda(pool)
  const { enviados, falhas } = await avisarEquipe(pool, process.env.URL, enviarPeloGmail)
  console.log(`Aviso da manhã: ${enviados} enviados, ${falhas} falhas. Ronda: ${JSON.stringify(feito)}`)
}
