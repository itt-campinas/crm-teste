import { validarUsuario } from '../../src/dominio.js'
import { proibido } from './acesso.js'
import { soltarInativos } from './automaticas.js'
import { anotar, Desistir, diferencas, invalido, json, transacao } from './comum.js'

const COLUNAS = 'email, nome, perfil, ativo'
const SO_ADMINISTRADOR = 'Só um administrador cuida dos usuários.'

export async function listarUsuarios(pool, perfil) {
  if (perfil !== 'Administrador') return proibido(SO_ADMINISTRADOR)
  const { rows } = await pool.query(
    `SELECT u.email, u.nome, u.perfil, u.ativo,
            (SELECT count(*)::int FROM tarefas t WHERE t.responsavel = u.email AND t.situacao IN ('Aberta', 'Aguardando')) AS tarefas
       FROM usuarios u ORDER BY u.ativo DESC, lower(u.nome)`)
  return json({ usuarios: rows })
}

// Inclui (novo) ou altera um usuário. criarAcesso abre a conta de login no Netlify Identity.
export async function salvarUsuario(pool, usuario, perfil, entrada, novo, criarAcesso) {
  if (perfil !== 'Administrador') return proibido(SO_ADMINISTRADOR)
  const { dados, erros } = validarUsuario(entrada, novo)
  if (erros) return invalido(erros)
  return transacao(pool, async (con) => {
    // Uma mudança de usuários por vez, para nunca ficar sem administrador.
    await con.query('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE')
    const { rows: [atual] } = await con.query(`SELECT ${COLUNAS} FROM usuarios WHERE email = $1`, [dados.email])
    if (novo && atual) throw new Desistir(invalido({ email: 'Este e-mail já está cadastrado.' }))
    if (!novo && !atual) throw new Desistir(json({ erro: 'Este usuário não existe mais.' }, 404))
    if (novo) await con.query('INSERT INTO usuarios (nome, perfil, ativo, email) VALUES ($1, $2, true, $3)', [dados.nome, dados.perfil, dados.email])
    else await con.query('UPDATE usuarios SET nome = $1, perfil = $2, ativo = $3 WHERE email = $4', [dados.nome, dados.perfil, dados.ativo, dados.email])
    const { rowCount } = await con.query("SELECT 1 FROM usuarios WHERE perfil = 'Administrador' AND ativo")
    if (!rowCount) throw new Desistir(invalido({ perfil: 'O CRM precisa de pelo menos um administrador ativo.' }))
    const campos = ['nome', 'perfil', 'ativo']
    const mudancas = diferencas(campos, atual, { ...dados, ativo: novo || dados.ativo })
    if (Object.keys(mudancas).length) await anotar(con, { entidade: 'usuarios', assunto: dados.email, acao: novo ? 'criou' : 'alterou', usuario, mudancas })
    // Quem sai devolve as tarefas abertas, para nenhuma ficar esquecida com ele.
    const soltas = dados.ativo ? 0 : await soltarInativos(con, usuario)
    if (novo) {
      await criarAcesso(dados.email).catch((erro) => {
        console.error('Falha ao abrir a conta de login:', erro.message)
        throw new Desistir(json({ erro: 'A Netlify não abriu a conta de login, e nada foi gravado. Tente de novo em instantes.' }, 502))
      })
    }
    return json({ usuario: dados.email, soltas }, novo ? 201 : 200)
  })
}
