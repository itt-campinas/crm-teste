import { getDatabase } from '@netlify/database'
import { admin, getUser, verifyRequestOrigin } from '@netlify/identity'
import { responder } from '../lib/rotas.js'

export const config = { path: '/api/*' }

// Abre a conta de login. A pessoa entra com o Google ou cria a própria senha em "Esqueci a senha":
// a senha inicial é aleatória, e ninguém a conhece.
async function criarAcesso(email) {
  try {
    await admin.createUser({ email, password: crypto.randomUUID() + crypto.randomUUID() })
  } catch (erro) {
    const usuarios = await admin.listUsers({ perPage: 1000 })
    if (!usuarios.some((u) => u.email?.toLowerCase() === email)) throw erro
  }
}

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
    return await responder(req, usuario?.email?.toLowerCase(), banco?.pool, { criarAcesso })
  } catch (erro) {
    console.error(erro)
    return Response.json({ erro: 'O servidor não conseguiu concluir. Tente de novo em instantes.' }, { status: 500 })
  }
}
