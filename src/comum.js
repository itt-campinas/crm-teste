export const $ = (id) => document.getElementById(id)

// Dados carregados do servidor, compartilhados pelas telas.
const VAZIO = {
  pessoas: [], empresas: [], doacoes: [], projetos: [], eventos: [], documentos: [],
  entradas: [], tarefas: [], equipe: [], usuarios: [], hoje: '', eu: '', perfil: '',
}
export const dados = { ...VAZIO }
export const esvaziar = () => Object.assign(dados, VAZIO)

export function el(nome, texto, props = {}) {
  const e = Object.assign(document.createElement(nome), props)
  if (texto !== undefined) e.textContent = texto
  return e
}

export const opcoes = (lista) => lista.map((v) => el('option', v.nome ?? v, { value: v.email ?? v }))
export const dataBR = (iso) => iso.split('-').reverse().join('/')

let aoPerderSessao = () => {}
export const quandoPerderSessao = (f) => { aoPerderSessao = f }

export async function api(caminho, { metodo = 'GET', corpo } = {}) {
  let r
  try {
    r = await fetch(`/api/${caminho}`, {
      method: metodo,
      headers: corpo ? { 'Content-Type': 'application/json' } : {},
      body: corpo && JSON.stringify(corpo),
    })
  } catch {
    throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.')
  }
  const resposta = await r.json().catch(() => ({}))
  if (r.status === 401) {
    for (const d of document.querySelectorAll('dialog[open]')) d.close()
    aoPerderSessao('Sua sessão terminou. Entre de novo.')
  }
  if (!r.ok) throw Object.assign(new Error(resposta.erro ?? 'Algo deu errado. Tente de novo.'), resposta)
  return resposta
}

export async function carregar() {
  const [fila, cadastros] = await Promise.all([api('fila'), api('cadastros')])
  const usuarios = fila.perfil === 'Administrador' ? await api('usuarios') : {}
  Object.assign(dados, fila, cadastros, usuarios)
  document.dispatchEvent(new Event('dados'))
}

// Mostra cada erro junto do seu campo e leva o cursor ao primeiro.
export function mostrarErros(form, erros = {}) {
  let primeiro = null
  for (const e of form.querySelectorAll('[data-erro]')) {
    const texto = erros[e.dataset.erro] ?? ''
    e.textContent = texto
    const campo = form.querySelector(`[name="${e.dataset.erro}"]`)
    campo?.setAttribute('aria-invalid', Boolean(texto))
    if (texto) primeiro ??= campo
  }
  primeiro?.focus()
}

// O erro some assim que a pessoa corrige o campo.
document.addEventListener('input', ({ target }) => {
  const aviso = target.form?.querySelector(`[data-erro="${target.name}"]`)
  if (!aviso?.textContent) return
  aviso.textContent = ''
  target.setAttribute('aria-invalid', 'false')
})

export async function gravar(form, botao, acao) {
  const aviso = form.querySelector('.erro-geral')
  botao.disabled = true
  aviso.textContent = ''
  try {
    await acao()
    form.closest('dialog').close()
    await carregar()
    return true
  } catch (erro) {
    mostrarErros(form, erro.erros)
    aviso.textContent = erro.message
    return false
  } finally {
    botao.disabled = false
  }
}
