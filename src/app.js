import { acceptInvite, getUser, handleAuthCallback, login, logout, oauthLogin, updateUser } from '@netlify/identity'
import { PAPEIS, SITUACOES, validar } from './dominio.js'

const $ = (id) => document.getElementById(id)
const ROTULOS = { nome: 'Nome', email: 'E-mail', telefone: 'Telefone', papel: 'Papel', situacao: 'Situação', pode_contatar: 'Pode contatar', observacoes: 'Observações' }

let pessoas = []
let aberta = null
let convite = null
let recuperando = false

function el(nome, texto, props = {}) {
  const e = Object.assign(document.createElement(nome), props)
  if (texto !== undefined) e.textContent = texto
  return e
}

function mostrar(tela) {
  for (const id of ['carregando', 'acesso', 'cadastro']) $(id).hidden = id !== tela
  $('sessao').hidden = tela !== 'cadastro'
}

async function api(caminho = '', opcoes = {}) {
  let r
  try {
    r = await fetch(`/api/pessoas${caminho}`, {
      method: opcoes.metodo ?? 'GET',
      headers: opcoes.corpo ? { 'Content-Type': 'application/json' } : {},
      body: opcoes.corpo && JSON.stringify(opcoes.corpo),
    })
  } catch {
    throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.')
  }
  const corpo = await r.json().catch(() => ({}))
  if (r.status === 401) {
    $('ficha').close()
    telaAcesso('Sua sessão terminou. Entre de novo.')
  }
  if (!r.ok) throw Object.assign(new Error(corpo.erro ?? 'Algo deu errado. Tente de novo.'), corpo)
  return corpo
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
  pessoas = []
  $('linhas').replaceChildren()
  telaAcesso()
})

async function entrar(usuario) {
  $('quem').textContent = usuario.email
  mostrar('carregando')
  try {
    pessoas = (await api()).pessoas
    mostrar('cadastro')
    listar()
  } catch (erro) {
    if ($('acesso').hidden) telaAcesso(erro.message)
  }
}

// ---- Lista ----

const simples = (t) => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function listar() {
  const termos = simples($('busca').value).split(/\s+/).filter(Boolean)
  const visiveis = pessoas.filter((p) => {
    const texto = simples([p.nome, p.email, p.telefone, p.observacoes].join(' '))
    return termos.every((t) => texto.includes(t))
      && (!$('f-papel').value || p.papel === $('f-papel').value)
      && (!$('f-situacao').value || p.situacao === $('f-situacao').value)
  })
  $('contagem').textContent = visiveis.length === pessoas.length
    ? `${pessoas.length} ${pessoas.length === 1 ? 'pessoa' : 'pessoas'}`
    : `${visiveis.length} de ${pessoas.length} pessoas`
  const linhas = visiveis.map((p) => {
    const tr = el('tr')
    const nome = el('td')
    const abrir = el('button', p.nome, { type: 'button' })
    abrir.addEventListener('click', () => abrirFicha(p))
    nome.append(abrir)
    tr.append(nome, ...[p.papel, p.situacao, p.email ?? '–', p.telefone ?? '–', p.pode_contatar ? 'Sim' : 'Não'].map((v) => el('td', v)))
    ;['Nome', 'Papel', 'Situação', 'E-mail', 'Telefone', 'Pode contatar?'].forEach((r, i) => { tr.children[i].dataset.rotulo = r })
    return tr
  })
  if (!linhas.length) {
    const tr = el('tr')
    tr.append(el('td', pessoas.length ? 'Ninguém corresponde à busca. Mude o texto ou os filtros.' : 'Ainda não há pessoas. Use “Nova pessoa” para começar.', { colSpan: 6, className: 'vazio' }))
    linhas.push(tr)
  }
  $('linhas').replaceChildren(...linhas)
}
for (const id of ['busca', 'f-papel', 'f-situacao']) $(id).addEventListener('input', listar)

// ---- Ficha ----

const campos = $('form-ficha').elements

function mostrarErros(erros = {}) {
  for (const e of document.querySelectorAll('[data-erro]')) {
    const texto = erros[e.dataset.erro] ?? ''
    e.textContent = texto
    campos[e.dataset.erro].setAttribute('aria-invalid', Boolean(texto))
  }
  const primeiro = Object.keys(erros)[0]
  if (primeiro) campos[primeiro].focus()
}

function confirmar(sim) {
  $('confirma').hidden = !sim
  $('acoes').hidden = sim
  if (sim) $('nao-excluir').focus()
}

async function abrirFicha(p) {
  aberta = p
  $('ficha-titulo').textContent = p ? p.nome : 'Nova pessoa'
  for (const c of ['nome', 'email', 'telefone', 'observacoes']) campos[c].value = p?.[c] ?? ''
  campos.papel.value = p?.papel ?? 'Lead'
  campos.situacao.value = p?.situacao ?? 'Em prospecção'
  campos.pode_contatar.checked = p?.pode_contatar ?? false
  $('excluir').hidden = !p
  $('ficha-erro').textContent = ''
  mostrarErros()
  confirmar(false)
  $('historico').hidden = true
  $('ficha').showModal()
  if (!p) return
  try {
    const { historico } = await api(`/${p.id}`)
    if (aberta !== p) return
    $('eventos').replaceChildren(...historico.map(evento))
    if (!historico.length) $('eventos').append(el('li', 'Nenhuma mudança desde a carga inicial.'))
  } catch (erro) {
    if (aberta !== p) return
    $('eventos').replaceChildren(el('li', `Histórico indisponível. ${erro.message}`))
  }
  $('historico').hidden = false
}

const valor = (v) => (v === null ? 'vazio' : v === true ? 'Sim' : v === false ? 'Não' : `“${v}”`)

function evento(h) {
  const li = el('li')
  const quando = new Date(h.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  li.append(el('strong', `${h.usuario} ${h.acao} a ficha em ${quando}`))
  if (h.acao === 'alterou') {
    for (const [c, m] of Object.entries(h.mudancas)) li.append(el('p', `${ROTULOS[c]}: de ${valor(m.de)} para ${valor(m.para)}`))
  }
  return li
}

async function gravar(botao, acao) {
  botao.disabled = true
  $('ficha-erro').textContent = ''
  try {
    await acao()
    pessoas = (await api()).pessoas
    $('ficha').close()
    listar()
  } catch (erro) {
    confirmar(false)
    mostrarErros(erro.erros)
    $('ficha-erro').textContent = erro.message
  } finally {
    botao.disabled = false
  }
}

$('form-ficha').addEventListener('submit', (ev) => {
  ev.preventDefault()
  const entrada = Object.fromEntries(['nome', 'email', 'telefone', 'papel', 'situacao', 'observacoes'].map((c) => [c, campos[c].value]))
  entrada.pode_contatar = campos.pode_contatar.checked
  const { erros } = validar(entrada)
  mostrarErros(erros ?? {})
  if (erros) return
  const corpo = { ...entrada, versao: aberta?.versao }
  gravar($('salvar'), () => aberta ? api(`/${aberta.id}`, { metodo: 'PUT', corpo }) : api('', { metodo: 'POST', corpo }))
})
$('nova').addEventListener('click', () => abrirFicha(null))
$('cancelar').addEventListener('click', () => $('ficha').close())
$('excluir').addEventListener('click', () => confirmar(true))
$('nao-excluir').addEventListener('click', () => confirmar(false))
$('sim-excluir').addEventListener('click', () => gravar($('sim-excluir'), () => api(`/${aberta.id}`, { metodo: 'DELETE', corpo: { versao: aberta.versao } })))
$('ficha').addEventListener('close', () => { aberta = null })

// ---- Início ----

for (const [lista, ids] of [[PAPEIS, [$('f-papel'), campos.papel]], [SITUACOES, [$('f-situacao'), campos.situacao]]]) {
  for (const s of ids) s.append(...lista.map((v) => el('option', v, { value: v })))
}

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
