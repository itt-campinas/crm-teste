import { json } from './comum.js'

export const veRestritos = (perfil) => perfil !== 'Equipe'
export const proibido = (texto) => json({ erro: texto }, 403)

// Só entra quem está na tabela de usuários e ativo.
// Se ainda não houver administrador, o primeiro a entrar assume esse perfil.
export async function perfilDe(pool, email) {
  const buscar = async () => (await pool.query('SELECT perfil, ativo FROM usuarios WHERE email = $1', [email])).rows[0]
  let u = await buscar()
  if (!u) {
    await pool.query(
      `INSERT INTO usuarios (email, nome, perfil) SELECT $1, $2, 'Administrador'
        WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE perfil = 'Administrador' AND ativo)
        ON CONFLICT DO NOTHING`, [email, email.split('@')[0]])
    u = await buscar() // dois pedidos ao mesmo tempo: o segundo encontra o que o primeiro gravou
  }
  return u?.ativo ? u.perfil : null
}
