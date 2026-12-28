import { acceptInvite, getUser, handleAuthCallback, login, logout, oauthLogin, updateUser } from '@netlify/identity'
import { $, carregar, dados, quandoPerderSessao } from './comum.js'
import { mostrarFila } from './fila.js'
import { mostrarPessoas } from './pessoas.js'
import { abrirRegistro } from './registro.js'

let convite = null
let recuperando = false

function mostrar(tela) {
  for (const id of ['carregando', 'acesso', 'fila', 'cadastro']) $(id).hidden = id !== tela
  const dentro = tela === 'fila' || tela === 'cadastro'
  $('sessao').hidden = $('barra').hidden = !dentro
  $('ir-fila').setAttribute('aria-current', tela === 'fila' ? 'page' : 'false')
  $('ir-cadastro').setAttribute('aria-current', tela === 'cadastro' ? 'page' : 'false')
}

document.addEventListener('dados', () => {
  mostrarFila()
  mostrarPessoas()
})
for (const tela of ['fila', 'cadastro']) {
  $(`ir-${tela}`).addEventListener('click', () => {
    $('aviso').textContent = ''
    mostrar(tela)
  })
}
$('registrar').addEventListener('click', () => abrirRegistro())

async function entrar(usuario) {
  $('quem').textContent = usuario.email
  mostrar('carregando')
  try {
    await carregar()
    // Quem ainda não tem tarefas começa vendo as da equipe.
    $('de-quem').value = dados.tarefas.some((t) => t.responsavel === dados.eu) ? 'minhas' : 'todas'
    mostrarFila()
    mostrar('fila')
  } catch (erro) {
    if ($('acesso').hidden) telaAcesso(erro.message)
  }
}

// ---- Acesso ----

function telaAcesso(erro = '') {
  const novaSenha = Boolean(convite || recuperando)
  $('acesso-titulo').textContent = convite ? 'Aceitar o convite' : recuperando ? 'Criar nova senha' : 'Entrar no cadastro'
  $('acesso-texto').textContent = convite
    ? 'Crie uma senha com pelo menos 8 caracteres para concluir.'
    : recuperando ? 'Escolha uma senha com pelo menos 8 caracteres.' : 'O acesso é só para pessoas convidadas.'
  $('google').hidden = $('ou').hidden = $('campo-email').hidden = novaSenha
  const f = $('form-acesso').elements
  f.email.disabled = novaSenha
  f.senha.autocomplete = novaSenha ? 'new-password' : 'current-password'
  $('acesso-enviar').textContent = novaSenha ? 'Salvar senha e entrar' : 'Entrar'
  $('acesso-erro').textContent = erro
  mostrar('acesso')
}
quandoPerderSessao(telaAcesso)

function motivo(erro) {
  if (erro.status === 400 || erro.status === 401) return convite ? 'Este convite expirou ou já foi usado. Peça outro.' : 'E-mail ou senha não conferem.'
  return `Não foi possível entrar. ${erro.message ?? ''}`
}

$('google').addEventListener('click', () => {
  try {
    oauthLogin('google')
  } catch (erro) {
    $('acesso-erro').textContent = motivo(erro)
  }
})

$('form-acesso').addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const { email, senha } = ev.target.elements
  $('acesso-enviar').disabled = true
  $('acesso-erro').textContent = ''
  try {
    let usuario
    if (convite) usuario = await acceptInvite(convite, senha.value)
    else if (recuperando) usuario = await updateUser({ password: senha.value })
    else usuario = await login(email.value.trim(), senha.value)
    convite = null
    recuperando = false
    ev.target.reset()
    await entrar(usuario)
  } catch (erro) {
    $('acesso-erro').textContent = motivo(erro)
  } finally {
    $('acesso-enviar').disabled = false
  }
})

$('sair').addEventListener('click', async () => {
  await logout().catch(() => {})
  Object.assign(dados, { pessoas: [], tarefas: [], equipe: [] })
  document.dispatchEvent(new Event('dados'))
  telaAcesso()
})

// ---- Início ----

try {
  const retorno = await handleAuthCallback()
  if (retorno?.type === 'invite') convite = retorno.token
  if (retorno?.type === 'recovery') recuperando = true
  const usuario = convite || recuperando ? null : await getUser()
  if (usuario) await entrar(usuario)
  else telaAcesso()
} catch (erro) {
  telaAcesso(`Não foi possível entrar. Confira se este e-mail foi convidado. (${erro.message})`)
}
