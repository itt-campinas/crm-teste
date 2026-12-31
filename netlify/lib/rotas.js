import { ENTIDADES } from '../../src/entidades.js'
import { perfilDe, proibido } from './acesso.js'
import { avisarMe, enviarPeloGmail } from './avisos.js'
import * as cadastros from './cadastros.js'
import { carregar } from './carga.js'
import { json } from './comum.js'
import { copiar } from './copia.js'
import { criarEntrada } from './entradas.js'
import * as tarefas from './tarefas.js'
import { listarUsuarios, salvarUsuario } from './usuarios.js'

const ROTAS = {
  'GET fila': (c) => tarefas.fila(c.pool, c.usuario, c.perfil),
  'GET cadastros': (c) => cadastros.listarTudo(c.pool, c.perfil),
  'POST avisos': (c) => avisarMe(c.pool, c.usuario, c.endereco, c.enviar),
  'POST registros': (c) => tarefas.registrar(c.pool, c.usuario, c.entrada),
  'POST entradas': (c) => criarEntrada(c.pool, c.usuario, c.entrada),
  'PUT tarefas/id': (c) => tarefas.mudar(c.pool, c.usuario, c.id, c.entrada),
  'POST carga': (c) => carregar(c.pool, c.usuario, c.perfil, c.entrada),
  'POST copia': (c) => copiar(c.pool, c.usuario, c.perfil),
  'POST pegar/id': (c) => tarefas.pegar(c.pool, c.usuario, c.id),
  'POST concluir/id': (c) => tarefas.concluir(c.pool, c.usuario, c.id, c.entrada),
  'POST responder/id': (c) => tarefas.responderPorEmail(c.pool, c.usuario, c.id, c.entrada, c.enviar),
  'GET usuarios': (c) => listarUsuarios(c.pool, c.perfil),
  'POST usuarios': (c) => salvarUsuario(c.pool, c.usuario, c.perfil, c.entrada, true, c.criarAcesso),
  'PUT usuarios': (c) => salvarUsuario(c.pool, c.usuario, c.perfil, c.entrada, false),
}
for (const e of Object.keys(ENTIDADES)) {
  ROTAS[`POST ${e}`] = (c) => cadastros.criar(c.pool, c.usuario, c.perfil, e, c.entrada)
  ROTAS[`GET ${e}/id`] = (c) => cadastros.detalhes(c.pool, c.perfil, e, c.id)
  ROTAS[`PUT ${e}/id`] = (c) => cadastros.alterar(c.pool, c.usuario, c.perfil, e, c.id, c.entrada)
  ROTAS[`DELETE ${e}/id`] = (c) => cadastros.excluir(c.pool, c.usuario, c.perfil, e, c.id, c.entrada)
}

// Toda rota exige usuário identificado e ativo; o login em si é verificado em functions/api.js.
export async function responder(req, usuario, pool, { enviar = enviarPeloGmail, criarAcesso } = {}) {
  if (!usuario) return json({ erro: 'Entre para continuar.' }, 401)
  const perfil = await perfilDe(pool, usuario)
  if (!perfil) return proibido('Seu acesso ainda não foi liberado. Peça a um administrador do CRM.')
  const url = new URL(req.url)
  const [recurso, id, ...resto] = url.pathname.replace(/^\/api\//, '').split('/')
  const rota = ROTAS[`${req.method} ${recurso}${id === undefined ? '' : '/id'}`]
  if (!rota || resto.length) return json({ erro: 'Operação não disponível.' }, 404)
  if (id !== undefined && !/^[1-9]\d{0,8}$/.test(id)) return json({ erro: 'Registro não encontrado.' }, 404)
  let entrada
  if (req.method !== 'GET') {
    try {
      entrada = await req.json()
    } catch {
      return json({ erro: 'Pedido inválido.' }, 400)
    }
  }
  return rota({ pool, usuario, perfil, id: Number(id), entrada, endereco: url.origin, enviar, criarAcesso })
}
