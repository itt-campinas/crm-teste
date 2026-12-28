import { getDatabase } from '@netlify/database'
import { getUser, verifyRequestOrigin } from '@netlify/identity'
import { responder } from '../lib/rotas.js'

export const config = { path: '/api/*' }

let banco

export default async (req) => {
  try {
    const usuario = await getUser()
    if (usuario && req.method !== 'GET') {
      try {
        verifyRequestOrigin(req)
      } catch {
        return Response.json({ erro: 'Pedido recusado: origem desconhecida.' }, { status: 403 })
      }
    }
    if (usuario) banco ??= getDatabase()
    return await responder(req, usuario?.email?.toLowerCase(), banco?.pool)
  } catch (erro) {
    console.error(erro)
    return Response.json({ erro: 'O servidor não conseguiu concluir. Tente de novo em instantes.' }, { status: 500 })
  }
}
