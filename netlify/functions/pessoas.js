import { getDatabase } from '@netlify/database'
import { getUser, verifyRequestOrigin } from '@netlify/identity'
import { responder } from '../lib/pessoas.js'

export const config = { path: ['/api/pessoas', '/api/pessoas/:id'] }

let banco

export default async (req, context) => {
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
    return await responder(req, context.params.id, usuario?.email, banco?.pool)
  } catch (erro) {
    console.error(erro)
    return Response.json({ erro: 'O servidor não conseguiu concluir. Tente de novo em instantes.' }, { status: 500 })
  }
}
