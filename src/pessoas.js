import { $, api, dados, dataBR, el, gravar, mostrarErros, opcoes } from './comum.js'
import { PAPEIS, SITUACOES, validar } from './dominio.js'
import { paginador } from './paginas.js'
import { abrirRegistro } from './registro.js'

const ROTULOS = {
  nome: 'Nome', email: 'E-mail', telefone: 'Telefone', papel: 'Papel', situacao: 'Situação', pode_contatar: 'Pode contatar',
  observacoes: 'Observações', prazo: 'Prazo', responsavel: 'Responsável',
}
const form = $('form-ficha')
const campos = form.elements
let aberta = null

// ---- Lista ----

const simples = (t) => (t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const paginas = paginador('pessoas', $('pessoas-acima'), $('pessoas-abaixo'), mostrarPessoas)

export function mostrarPessoas() {
  const { pessoas } = dados
  const termos = simples($('busca').value).split(/\s+/).filter(Boolean)
  const visiveis = pessoas.filter((p) => {
    const texto = simples([p.nome, p.email, p.telefone, p.observacoes].join(' '))
    return termos.every((t) => texto.includes(t))
      && (!$('f-papel').value || p.papel === $('f-papel').value)
      && (!$('f-situacao').value || p.situacao === $('f-situacao').value)
  })
  const resumo = `${visiveis.length} ${visiveis.length === 1 ? 'pessoa' : 'pessoas'}`
    + (visiveis.length === pessoas.length ? '' : ` (${pessoas.length} no cadastro)`)
  const linhas = paginas.aplicar(visiveis, resumo).map((p) => {
    const tr = el('tr')
    const nome = el('td')
    const abrir = el('button', p.nome, { type: 'button', className: 'ligacao' })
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
for (const id of ['busca', 'f-papel', 'f-situacao']) {
  $(id).addEventListener('input', () => {
    paginas.recomecar()
    mostrarPessoas()
  })
}

// ---- Ficha ----

function confirmar(sim) {
  $('confirma').hidden = !sim
  $('acoes').hidden = sim
  if (sim) $('nao-excluir').focus()
}

export async function abrirFicha(p) {
  aberta = p
  $('ficha-titulo').textContent = p ? p.nome : 'Nova pessoa'
  for (const c of ['nome', 'email', 'telefone', 'observacoes']) campos[c].value = p?.[c] ?? ''
  campos.papel.value = p?.papel ?? 'Lead'
  campos.situacao.value = p?.situacao ?? 'Em prospecção'
  campos.pode_contatar.checked = p?.pode_contatar ?? false
  $('excluir').hidden = $('ficha-registrar').hidden = !p
  form.querySelector('.erro-geral').textContent = ''
  mostrarErros(form)
  confirmar(false)
  $('acompanhamento').hidden = true
  $('ficha').showModal()
  if (!p) return
  const abertas = dados.tarefas.filter((t) => t.pessoa_id === p.id)
  $('ficha-tarefas').replaceChildren(...(abertas.length
    ? abertas.map((t) => el('li', `${t.descricao}, até ${dataBR(t.prazo)}, com ${t.responsavel === dados.eu ? 'você' : t.responsavel_nome}`))
    : [el('li', 'Nenhuma.')]))
  let conversas
  let historico
  try {
    const r = await api(`pessoas/${p.id}`)
    conversas = r.conversas.length ? r.conversas.map(conversa) : [el('li', 'Nenhuma conversa registrada.')]
    historico = r.historico.length ? r.historico.map(evento) : [el('li', 'Nenhuma mudança desde a carga inicial.')]
  } catch (erro) {
    conversas = [el('li', `Conversas indisponíveis. ${erro.message}`)]
    historico = []
  }
  if (aberta !== p) return
  $('conversas').replaceChildren(...conversas)
  $('eventos').replaceChildren(...historico)
  $('acompanhamento').hidden = false
}

function conversa(c) {
  const li = el('li')
  li.append(el('strong', `${dataBR(c.data)}, ${c.canal}, por ${c.autor}`), el('p', c.resumo))
  return li
}

const valor = (campo, v) => {
  if (v === null) return 'vazio'
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não'
  if (campo === 'prazo') return dataBR(v)
  if (campo === 'responsavel') return dados.equipe.find((u) => u.email === v)?.nome ?? v
  return `“${v}”`
}

function evento(h) {
  const li = el('li')
  const instante = new Date(h.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  li.append(el('strong', `${h.usuario} ${h.acao} ${h.assunto ? `a tarefa “${h.assunto}”` : 'a ficha'} em ${instante}`))
  if (h.acao === 'alterou') {
    for (const [c, m] of Object.entries(h.mudancas)) li.append(el('p', `${ROTULOS[c]}: de ${valor(c, m.de)} para ${valor(c, m.para)}`))
  }
  if (h.motivo) li.append(el('p', `Motivo: ${h.motivo}`))
  return li
}

form.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const corpo = { versao: aberta?.versao, pode_contatar: campos.pode_contatar.checked }
  for (const c of ['nome', 'email', 'telefone', 'papel', 'situacao', 'observacoes']) corpo[c] = campos[c].value
  const { erros } = validar(corpo)
  mostrarErros(form, erros ?? {})
  if (erros) return
  const [caminho, metodo] = aberta ? [`pessoas/${aberta.id}`, 'PUT'] : ['pessoas', 'POST']
  if (await gravar(form, $('salvar'), () => api(caminho, { metodo, corpo }))) $('aviso').textContent = 'Ficha salva.'
})
$('nova').addEventListener('click', () => abrirFicha(null))
$('cancelar').addEventListener('click', () => $('ficha').close())
$('ficha-registrar').addEventListener('click', () => {
  const pessoa = aberta.id
  $('ficha').close()
  abrirRegistro({ pessoa })
})
$('excluir').addEventListener('click', () => confirmar(true))
$('nao-excluir').addEventListener('click', () => confirmar(false))
$('sim-excluir').addEventListener('click', async () => {
  const feito = await gravar(form, $('sim-excluir'), () => api(`pessoas/${aberta.id}`, { metodo: 'DELETE', corpo: { versao: aberta.versao } }))
  if (feito) $('aviso').textContent = 'Ficha excluída.'
  else confirmar(false)
})
$('ficha').addEventListener('close', () => { aberta = null })

for (const [lista, selects] of [[PAPEIS, [$('f-papel'), campos.papel]], [SITUACOES, [$('f-situacao'), campos.situacao]]]) {
  for (const s of selects) s.append(...opcoes(lista))
}
