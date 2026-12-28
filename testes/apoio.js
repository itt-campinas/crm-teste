// Os testes precisam de um Postgres vazio em DATABASE_URL: tudo nele é apagado e recriado.
import { readdirSync, readFileSync } from 'node:fs'
import { getDatabase } from '@netlify/database'

export const { pool } = getDatabase({ connectionString: process.env.DATABASE_URL })
const pasta = new URL('../netlify/database/migrations/', import.meta.url)

export async function recriarBanco() {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  for (const f of readdirSync(pasta).sort()) await pool.query(readFileSync(new URL(f, pasta), 'utf8'))
}
