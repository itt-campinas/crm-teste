import { acceptInvite, getUser, handleAuthCallback, login, logout, oauthLogin, requestPasswordRecovery, updateUser } from '@netlify/identity'
import { montarAjuda } from './ajuda.js'
import { mostrarBase } from './base.js'
import { montarCadastros, mostrarCadastros } from './cadastros.js'
import { $, carregar, dados, el, esvaziar, mensagem, quandoPerderSessao } from './comum.js'
import { ENTIDADES } from './entidades.js'
import { montarEntradas, mostrarEntradas } from './entradas.js'
import { mostrarFila } from './fila.js'
import { abrirRegistro } from './registro.js'
import { montarUsuarios, mostrarUsuarios } from './usuarios.js'

let convite = null
let recuperando = false

// As telas do dia a dia ficam no menu; as outras, sob o botão Mais.
const PRINCIPAIS = ['fila', 'entradas', 'pessoas', 'doacoes']
const TELAS = [['fila', 'Minha fila'], ['entradas', 'Entradas'], ...Object.entries(ENTIDADES).map(([e, d]) => [e, d.titulo]), ['usuarios', 'Usuários'], ['base', 'Dados e cópia']]
montarEntradas()
montarCadastros()
montarUsuarios()

function mostrar(tela) {
  for (const id of ['carregando', 'acesso']) $(id).hidden = id !== tela
  let dentro = false
  $('mais').open = false
  $('mais-nome').textContent = TELAS.find(([nome]) => nome === tela && !PRINCIPAIS.includes(nome))?.[1] ?? 'Mais'
  $('mais').dataset.atual = $('mais-nome').textContent !== 'Mais'
  for (const [nome] of TELAS) {
    const atual = nome === tela
    dentro ||= atual
    $(nome === 'fila' ? 'fila' : `tela-${nome}`).hidden = !atual
    $(`ir-${nome}`).setAttribute('aria-current', atual ? 'page' : 'false')
  }
  $('sessao').hidden = $('barra').hidden = !dentro
}

for (const [nome, titulo] of TELAS) {
  const botao = nome === 'fila' ? $('ir-fila') : el('button', titulo, { id: `ir-${nome}`, type: 'button' })
  if (!PRINCIPAIS.includes(nome)) $('mais-lista').append(botao)
  else if (nome !== 'fila') $('mais').before(botao)
  botao.addEventListener('click', () => mostrar(nome))
}
document.addEventListener('click', ({ target }) => { if (!target.closest('#mais')) $('mais').open = false })
$('mais').addEventListener('keydown', ({ key }) => {
  if (key !== 'Escape') return
  $('mais').open = false
  $('mais').querySelector('summary').focus()
})

montarAjuda()

document.addEventListener('dados', () => {
  $('ir-usuarios').hidden = $('ir-base').hidden = dados.perfil !== 'Administrador'
  $('faixa').hidden = !dados.ficticios
  mostrarFila()
  mostrarEntradas()
  mostrarCadastros()
  mostrarUsuarios()
  mostrarBase()
})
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

function telaAcesso(erro = '', tipo = 'erro') {
  const novaSenha = Boolean(convite || recuperando)
  $('acesso-titulo').textContent = convite ? 'Aceitar o convite' : recuperando ? 'Criar nova senha' : 'Entrar no CRM'
  $('acesso-texto').textContent = convite
    ? 'Crie uma senha com pelo menos 8 caracteres para concluir.'
    : recuperando ? 'Escolha uma senha com pelo menos 8 caracteres.' : 'O acesso é só para pessoas convidadas.'
  $('google').hidden = $('ou').hidden = $('campo-email').hidden = $('esqueci').hidden = novaSenha
  const f = $('form-acesso').elements
  f.email.disabled = novaSenha
  f.senha.autocomplete = novaSenha ? 'new-password' : 'current-password'
  $('acesso-enviar').textContent = novaSenha ? 'Salvar senha e entrar' : 'Entrar'
  mensagem($('acesso-erro'), erro, tipo)
  mostrar('acesso')
}
quandoPerderSessao((texto) => telaAcesso(texto, 'atencao'))

function motivo(erro) {
  if (erro.status === 400 || erro.status === 401) return convite ? 'Este convite expirou ou já foi usado. Peça outro.' : 'E-mail ou senha não conferem.'
  return `Não foi possível entrar. ${erro.message ?? ''}`
}

$('google').addEventListener('click', () => {
  try {
    oauthLogin('google')
  } catch (erro) {
    mensagem($('acesso-erro'), motivo(erro))
  }
})

$('form-acesso').addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const { email, senha } = ev.target.elements
  $('acesso-enviar').disabled = true
  mensagem($('acesso-erro'))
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
    mensagem($('acesso-erro'), motivo(erro))
  } finally {
    $('acesso-enviar').disabled = false
  }
})

$('esqueci').addEventListener('click', async () => {
  const { email } = $('form-acesso').elements
  if (!email.value.trim() || !email.checkValidity()) {
    mensagem($('acesso-erro'), 'Escreva o seu e-mail acima e clique de novo.', 'atencao')
    email.focus()
    return
  }
  $('esqueci').disabled = true
  await requestPasswordRecovery(email.value.trim()).catch(() => {})
  $('esqueci').disabled = false
  mensagem($('acesso-erro'), 'Se este e-mail tiver acesso, chegará uma mensagem com o link para criar a senha.', 'certo')
})

$('sair').addEventListener('click', async () => {
  await logout().catch(() => {})
  esvaziar()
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
