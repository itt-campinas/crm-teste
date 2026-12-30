import { $, api, avisar, dados, dataBR, el, gravar, mensagem, mostrarErros, opcoes } from './comum.js'
import { ENTIDADES, validarFicha } from './entidades.js'
import { montarLista } from './lista.js'
import { abrirRegistro } from './registro.js'
import { campos, camposDaTarefa, tituloDe } from './tarefa.js'

const form = $('form-ficha')
const SEM = '\u0000'
const reais = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const colaborador = (email) => dados.equipe.find((u) => u.email === email)?.nome ?? email
const achar = (e, id) => dados[e].find((r) => r.id === id)

// Nome curto de qualquer registro. Doação não tem nome: usa a data e o tipo.
export const nomeDe = (e, r) => (r ? r.nome ?? `${dataBR(r.recebida_em)}, ${r.tipo}${r.valor ? `, ${reais(r.valor)}` : ''}` : 'excluído')

function formatar(c, v, oculto) {
  if (oculto) return 'Preenchido'
  if (v === null || v === undefined || v.length === 0) return '–'
  if (c.tipo === 'data') return dataBR(v)
  if (c.tipo === 'valor') return reais(v)
  if (c.tipo === 'opcoes') return v.join(', ')
  if (c.tipo === 'simnao') return v ? 'Sim' : 'Não'
  if (c.tipo === 'usuario') return colaborador(v)
  if (c.tipo === 'ref') return nomeDe(c.para, achar(c.para, v))
  return String(v)
}

// ---- Listagens ----

const filtroDe = (c) => ({
  rotulo: c.rotulo,
  opcoes: [...(c.tipo === 'simnao' ? [['sim', 'Sim'], ['nao', 'Não']] : c.opcoes.map((o) => [o, o])), [SEM, 'Não informado']],
  aceita: (r, v) => {
    const atual = r[c.nome]
    if (v === SEM) return atual === null || atual.length === 0
    if (c.tipo === 'simnao') return atual === (v === 'sim')
    return Array.isArray(atual) ? atual.includes(v) : atual === v
  },
})

// Quem está esfriando: a data do último contato vem das conversas.
const filtroContato = {
  rotulo: 'Último contato',
  opcoes: [['frio', 'Há mais de 6 meses'], [SEM, 'Nunca registrado']],
  aceita: (r, v) => (v === SEM ? !r.ultimo_contato : Boolean(r.ultimo_contato) && r.ultimo_contato < seisMesesAtras()),
}
function seisMesesAtras() {
  const d = new Date(`${dados.hoje}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - 6)
  return d.toISOString().slice(0, 10)
}

const mostrar = {}
export function montarCadastros() {
  for (const [e, def] of Object.entries(ENTIDADES)) {
    const colunas = [...def.campos, ...(def.calculados ?? [])].filter((c) => c.lista)
    const soma = def.campos.find((c) => c.soma)
    mostrar[e] = montarLista({
      nome: e, titulo: def.titulo, um: def.um, varios: def.varios, botaoNovo: def.nova,
      aoCriar: () => abrirFicha(e, null),
      abrir: (r) => abrirFicha(e, r),
      colunas: colunas.map((c) => ({ rotulo: c.rotulo, valor: (r) => formatar(c, r[c.nome], r.ocultos?.includes(c.nome)) })),
      filtros: [...def.campos.filter((c) => c.filtro).map(filtroDe), ...(def.calculados ? [filtroContato] : [])],
      textoDe: (r) => def.campos.map((c) => (r[c.nome] === null || c.tipo === 'simnao' ? '' : formatar(c, r[c.nome]))).join(' '),
      resumoExtra: soma && ((lista) => {
        const valores = lista.map((r) => r[soma.nome]).filter((v) => v !== null)
        return valores.length ? `, somando ${reais(valores.reduce((a, b) => a + b, 0))}` : ''
      }),
    })
  }
}
export function mostrarCadastros() {
  for (const e of Object.keys(ENTIDADES)) mostrar[e](dados[e])
}

// ---- Ficha ----

let aberta = null // { e, r }

function controle(c, valor, oculto) {
  if (c.tipo === 'opcoes') {
    const caixa = el('fieldset', undefined, { className: 'opcoes larga' })
    caixa.append(el('legend', c.rotulo), ...c.opcoes.map((o) => {
      const l = el('label', undefined, { className: 'marca' })
      l.append(el('input', undefined, { type: 'checkbox', name: c.nome, value: o, checked: valor?.includes(o) ?? false }), el('span', o))
      return l
    }))
    const erro = el('span', undefined, { className: 'erro' })
    erro.dataset.erro = c.nome
    caixa.append(erro)
    return caixa
  }
  const rotulo = el('label', undefined, { className: c.largo || c.tipo === 'longo' ? 'larga' : '' })
  rotulo.append(el('span', c.rotulo + (c.obrigatorio ? ' (obrigatório)' : '')))
  let campo
  if (c.tipo === 'longo') campo = el('textarea', undefined, { rows: 3, maxLength: c.limite })
  else if (['opcao', 'simnao', 'ref', 'usuario'].includes(c.tipo)) {
    campo = el('select')
    const itens = {
      opcao: () => opcoes(c.opcoes),
      simnao: () => [el('option', 'Sim', { value: 'sim' }), el('option', 'Não', { value: 'nao' })],
      ref: () => dados[c.para].filter((r) => !(c.para === aberta.e && r.id === aberta.r?.id)).map((r) => el('option', nomeDe(c.para, r), { value: r.id })),
      usuario: () => {
        const lista = opcoes(dados.equipe)
        if (valor && !dados.equipe.some((u) => u.email === valor)) lista.push(el('option', `${valor} (inativo)`, { value: valor }))
        return lista
      },
    }[c.tipo]()
    campo.append(el('option', 'Não informado', { value: '' }), ...itens)
  } else {
    const tipos = { data: 'date', email: 'email', telefone: 'tel', link: 'url' }
    campo = el('input', undefined, { type: tipos[c.tipo] ?? 'text' })
    if (c.tipo === 'dia') Object.assign(campo, { type: 'number', min: 1, max: 31 })
    if (c.limite) campo.maxLength = c.limite
    if (c.tipo === 'valor') Object.assign(campo, { inputMode: 'decimal', placeholder: '150,00' })
    if (c.tipo === 'link') campo.placeholder = 'https://'
  }
  campo.name = c.nome
  if (c.tipo === 'simnao') campo.value = valor === true ? 'sim' : valor === false ? 'nao' : ''
  else if (c.tipo === 'valor') campo.value = valor ? valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : ''
  else campo.value = valor ?? ''
  if (oculto) Object.assign(campo, { disabled: true, type: 'text', placeholder: 'Preenchido. Só a Captação vê.' })
  const erro = el('span', undefined, { className: 'erro' })
  erro.dataset.erro = c.nome
  rotulo.append(campo, erro)
  if (c.tipo === 'link' && /^https?:\/\//i.test(valor ?? '')) rotulo.append(el('a', 'Abrir o link', { href: valor, target: '_blank', rel: 'noopener noreferrer' }))
  return rotulo
}

function confirmar(sim) {
  $('confirma').hidden = !sim
  $('acoes').hidden = sim
  if (sim) $('nao-excluir').focus()
}

// Outros cadastros que apontam para esta ficha, como as doações de uma pessoa.
function ligados(e, r) {
  return Object.entries(ENTIDADES).flatMap(([outra, def]) => {
    const refs = def.campos.filter((c) => c.para === e).map((c) => c.nome)
    const achados = refs.length ? dados[outra].filter((x) => refs.some((n) => x[n] === r.id)) : []
    if (!achados.length) return []
    const ol = el('ol', undefined, { className: 'eventos' })
    ol.append(...achados.map((x) => {
      const li = el('li')
      const b = el('button', nomeDe(outra, x), { type: 'button', className: 'ligacao' })
      b.addEventListener('click', () => abrirFicha(outra, x))
      li.append(b)
      return li
    }))
    const valores = outra === 'doacoes' ? achados.map((x) => x.valor).filter((v) => v !== null) : []
    const soma = valores.length ? `, somando ${reais(valores.reduce((a, b) => a + b, 0))}` : ''
    return [el('h3', `${def.titulo} (${achados.length})${soma}`), ol]
  })
}

export async function abrirFicha(e, r) {
  const def = ENTIDADES[e]
  const esta = aberta = { e, r }
  $('ficha-titulo').textContent = r ? nomeDe(e, r) : def.nova
  $('ficha-campos').replaceChildren(...def.campos.map((c) => controle(c, r?.[c.nome], r?.ocultos?.includes(c.nome))))
  mensagem(form.querySelector('.erro-geral'))
  $('excluir').hidden = !r || dados.perfil !== 'Administrador'
  $('confirma-texto').textContent = `Excluir esta ficha?${e === 'pessoas' ? ' As conversas, as entradas e as tarefas desta pessoa também saem.' : ''} O histórico registra quem excluiu.`
  confirmar(false)
  $('acompanhamento').hidden = true
  if (!$('ficha').open) $('ficha').showModal()
  $('ficha').scrollTop = 0
  if (!r) return
  $('ficha-pessoa').hidden = e !== 'pessoas'
  if (e === 'pessoas') {
    const abertas = dados.tarefas.filter((t) => t.pessoa_id === r.id)
    $('ficha-tarefas').replaceChildren(...(abertas.length
      ? abertas.map((t) => {
        const li = el('li')
        li.append(el('strong', tituloDe(t)), ...camposDaTarefa(t))
        return li
      })
      : [el('li', 'Nenhuma.')]))
  }
  $('ligados').replaceChildren(...ligados(e, r))
  let conversas
  let historico
  try {
    const d = await api(`${e}/${r.id}`)
    conversas = d.conversas.length ? d.conversas.map(conversa) : [el('li', 'Nenhuma conversa registrada.')]
    historico = d.historico.length ? d.historico.map((h) => evento(e, h)) : [el('li', 'Nenhuma mudança desde a carga inicial.')]
  } catch (erro) {
    conversas = [el('li', `Conversas indisponíveis. ${erro.message}`)]
    historico = []
  }
  if (aberta !== esta) return
  $('conversas').replaceChildren(...conversas)
  $('eventos').replaceChildren(...historico)
  $('acompanhamento').hidden = false
}

function conversa(c) {
  const li = el('li')
  li.append(campos([
    ['Data', dataBR(c.data)], ['Por onde', c.canal], ['Quem falou', c.autor],
    ...(c.empresa ? [['Empresa', c.empresa]] : []),
    ['Conversa', c.resumo],
    ...(c.resultado ? [['Resultado', c.resultado]] : []),
  ]))
  return li
}

const DA_TAREFA = { prazo: { rotulo: 'Prazo', tipo: 'data' }, responsavel: { rotulo: 'Responsável', tipo: 'usuario' }, situacao: { rotulo: 'Situação', tipo: 'texto' } }

function evento(e, h) {
  const li = el('li')
  const instante = new Date(h.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  li.append(el('strong', `${h.usuario} ${h.acao} ${h.assunto ? `a tarefa “${h.assunto}”` : 'a ficha'} em ${instante}`))
  if (h.acao === 'alterou') {
    for (const [nome, m] of Object.entries(h.mudancas)) {
      const c = (h.assunto && DA_TAREFA[nome]) || ENTIDADES[e].campos.find((x) => x.nome === nome) || { rotulo: nome === 'papel' ? 'Papel' : nome, tipo: 'texto' }
      const valor = (v) => (v === null || v.length === 0 ? 'vazio' : formatar(c, v))
      li.append(el('p', m.oculto ? `${c.rotulo}: alterado` : `${c.rotulo}: de ${valor(m.de)} para ${valor(m.para)}`))
    }
  }
  if (h.motivo) li.append(el('p', `${h.acao === 'concluiu' ? 'O que foi feito' : 'Motivo'}: ${h.motivo}`))
  return li
}

form.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const { e, r } = aberta
  const corpo = { versao: r?.versao }
  for (const c of ENTIDADES[e].campos) {
    corpo[c.nome] = c.tipo === 'opcoes'
      ? [...form.querySelectorAll(`[name="${c.nome}"]:checked`)].map((x) => x.value)
      : r?.ocultos?.includes(c.nome) ? null : form.elements[c.nome].value
  }
  const { erros } = validarFicha(e, corpo, dados.hoje)
  mostrarErros(form, erros ?? {})
  if (erros) return
  const [caminho, metodo] = r ? [`${e}/${r.id}`, 'PUT'] : [e, 'POST']
  let resposta
  if (!await gravar(form, $('salvar'), async () => { resposta = await api(caminho, { metodo, corpo }) })) return
  if (resposta.agradecimento === 'criada') {
    const t = dados.tarefas.find((x) => x.doacao_id === resposta.ficha.id)
    if (t?.responsavel) avisar(`Doação salva. A tarefa de agradecer está com ${t.responsavel === dados.eu ? 'você' : `${t.responsavel_nome}, que cuida de ${t.nome}`}.`)
    else avisar('Doação salva. A tarefa de agradecer está sem dono, em Minha fila, à espera de alguém.', 'atencao')
  }
  else if (resposta.agradecimento) avisar('Doação salva, mas esta empresa não tem contato em Pessoas. Por isso, não há tarefa de agradecer. Cadastre o contato, e o CRM cria a tarefa na manhã seguinte.', 'atencao')
  else avisar('Ficha salva.')
})
$('cancelar').addEventListener('click', () => $('ficha').close())
$('ficha-registrar').addEventListener('click', () => {
  const pessoa = aberta.r.id
  $('ficha').close()
  abrirRegistro({ pessoa })
})
$('excluir').addEventListener('click', () => confirmar(true))
$('nao-excluir').addEventListener('click', () => confirmar(false))
$('sim-excluir').addEventListener('click', async () => {
  const { e, r } = aberta
  const feito = await gravar(form, $('sim-excluir'), () => api(`${e}/${r.id}`, { metodo: 'DELETE', corpo: { versao: r.versao } }))
  if (feito) avisar('Ficha excluída.')
  else confirmar(false)
})
$('ficha').addEventListener('close', () => { aberta = null })
