export const $ = (id) => document.getElementById(id)

// Dados carregados do servidor, compartilhados pelas telas.
const VAZIO = {
  pessoas: [], empresas: [], doacoes: [], projetos: [], eventos: [], documentos: [],
  entradas: [], tarefas: [], equipe: [], usuarios: [], hoje: '', eu: '', perfil: '', ficticios: false,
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

export async function api(caminho, { metodo = 'GET', corpo, arquivo = false } = {}) {
  const pedir = () => fetch(`/api/${caminho}`, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : {},
    body: corpo && JSON.stringify(corpo),
  })
  let r
  try {
    // Falha passageira de conexão: a leitura tenta de novo sozinha, uma vez. A gravação, não.
    r = await pedir().catch(async (erro) => {
      if (metodo !== 'GET') throw erro
      await new Promise((ok) => { setTimeout(ok, 1500) })
      return pedir()
    })
  } catch {
    throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.')
  }
  if (r.ok && arquivo) return r.blob()
  const resposta = await r.json().catch(() => ({}))
  if (r.status === 401) {
    for (const d of document.querySelectorAll('dialog[open]')) d.close()
    aoPerderSessao('Sua sessão terminou. Entre de novo.')
  }
  if (r.status === 429) resposta.erro = 'Foram muitos pedidos em pouco tempo. Espere um minuto e tente de novo.'
  if (!r.ok) throw Object.assign(new Error(resposta.erro ?? 'Algo deu errado. Tente de novo.'), resposta, { status: r.status })
  return resposta
}

export async function carregar() {
  const [fila, cadastros] = await Promise.all([api('fila'), api('cadastros')])
  const usuarios = fila.perfil === 'Administrador' ? await api('usuarios') : {}
  Object.assign(dados, fila, cadastros, usuarios)
  document.dispatchEvent(new Event('dados'))
}

// Caixa colorida: verde (certo), amarela (atencao), vermelha (erro) ou cinza (andamento). O ícone repete o sentido da cor.
const ICONES = {
  certo: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8L16 9.5"/>',
  atencao: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2v.1"/>',
  erro: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  andamento: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.3l3.2 1.9"/>',
}
export function mensagem(alvo, texto, tipo = 'erro') {
  if (!texto) return alvo.replaceChildren()
  const caixa = el('span', undefined, { className: 'mensagem' })
  caixa.dataset.tipo = tipo
  caixa.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONES[tipo]}</svg>`
  caixa.append(el('span', texto))
  alvo.replaceChildren(caixa)
}

// Resultado da operação, no alto da tela. Fica até a próxima ação, para não confirmar algo que não aconteceu.
export function avisar(texto, tipo = 'certo') {
  mensagem($('aviso'), texto, tipo)
  const fechar = el('button', '×', { type: 'button', title: 'Fechar a mensagem' })
  fechar.setAttribute('aria-label', 'Fechar a mensagem')
  $('aviso').firstChild.append(fechar)
}
document.addEventListener('click', ({ target }) => { if (target.closest('button')) mensagem($('aviso')) }, true)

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
  mensagem(aviso)
  try {
    await acao()
    form.closest('dialog').close()
    await carregar()
    return true
  } catch (erro) {
    mostrarErros(form, erro.erros)
    mensagem(aviso, erro.message, erro.status === 409 ? 'atencao' : 'erro')
    return false
  } finally {
    botao.disabled = false
  }
}
