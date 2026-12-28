import { json } from './comum.js'
import { avisarMe, enviarPeloGmail } from './avisos.js'
import * as pessoas from './pessoas.js'
import * as tarefas from './tarefas.js'

const ROTAS = {
  'GET fila': (c) => tarefas.fila(c.pool, c.usuario),
  'POST avisos': (c) => avisarMe(c.pool, c.usuario, c.endereco, c.enviar),
  'POST registros': (c) => tarefas.registrar(c.pool, c.usuario, c.entrada),
  'PUT tarefas/id': (c) => tarefas.mudar(c.pool, c.usuario, c.id, c.entrada),
  'GET pessoas': (c) => pessoas.listar(c.pool),
  'POST pessoas': (c) => pessoas.criar(c.pool, c.usuario, c.entrada),
  'GET pessoas/id': (c) => pessoas.acompanhamento(c.pool, c.id),
  'PUT pessoas/id': (c) => pessoas.alterar(c.pool, c.usuario, c.id, c.entrada),
  'DELETE pessoas/id': (c) => pessoas.excluir(c.pool, c.usuario, c.id, c.entrada),
}

// Toda rota exige usuário identificado; o login em si é verificado em functions/api.js.
export async function responder(req, usuario, pool, enviar = enviarPeloGmail) {
  if (!usuario) return json({ erro: 'Entre para continuar.' }, 401)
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
  return rota({ pool, usuario, id: Number(id), entrada, endereco: url.origin, enviar })
}
