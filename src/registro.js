import { $, api, avisar, dados, dataBR, el, gravar, mensagem, mostrarErros, opcoes } from './comum.js'
import { CANAIS, protocolo, validarConclusao, validarMudanca, validarRegistro, validarResposta } from './dominio.js'
import { camposDaTarefa, emLinha, encurtar, tituloDe } from './tarefa.js'

// ---- Registro rápido ----

const form = $('form-registro')
const campos = form.elements
let envio = null

function mostrarTarefas(marcada) {
  const pessoa = dados.pessoas.find((p) => p.id === Number(campos.pessoa_id.value))
  const abertas = dados.tarefas.filter((t) => t.pessoa_id === pessoa?.id)
  $('concluir').hidden = !abertas.length
  $('concluir-lista').replaceChildren(...abertas.map((t) => {
    const l = el('label', undefined, { className: 'marca' })
    const c = el('input', undefined, { type: 'checkbox', name: 'tarefa', value: t.id, checked: t.id === marcada })
    l.append(c, el('span', `${tituloDe(t)}, até ${dataBR(t.prazo)}. ${t.entrada ? 'Mensagem' : 'O que fazer'}: ${encurtar(emLinha(t.entrada?.conteudo ?? t.descricao), 120)}`))
    return l
  }))
  mensagem($('sem-permissao'), !pessoa || pessoa.pode_contatar === true ? '' : pessoa.pode_contatar === false
    ? 'Esta pessoa não autorizou receber contato do ITT.' : 'Ainda não se sabe se esta pessoa autorizou contato. Pergunte e anote na ficha.', 'atencao')
}

function mostrarProxima() {
  const sim = campos.pendencia.value === 'sim'
  $('proxima').hidden = !sim
  $('proxima').disabled = !sim
}

export function abrirRegistro({ pessoa, tarefa } = {}) {
  form.reset()
  mostrarErros(form)
  mensagem(form.querySelector('.erro-geral'))
  envio = crypto.randomUUID()
  campos.pessoa_id.replaceChildren(el('option', 'Escolha', { value: '' }), ...dados.pessoas.map((p) => el('option', p.nome, { value: p.id })))
  campos.pessoa_id.value = pessoa ?? ''
  campos.canal.replaceChildren(el('option', 'Escolha', { value: '' }), ...opcoes(CANAIS))
  campos.data.value = campos.data.max = campos.prazo.min = dados.hoje
  campos.responsavel.replaceChildren(...opcoes(dados.equipe))
  campos.responsavel.value = dados.eu
  mostrarTarefas(tarefa)
  mostrarProxima()
  $('registro').showModal()
  ;(pessoa ? campos.canal : campos.pessoa_id).focus()
}

campos.pessoa_id.addEventListener('change', () => mostrarTarefas())
form.addEventListener('change', (ev) => { if (ev.target.name === 'pendencia') mostrarProxima() })

form.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const corpo = {
    envio,
    pessoa_id: Number(campos.pessoa_id.value),
    canal: campos.canal.value,
    data: campos.data.value,
    resumo: campos.resumo.value,
    resultado: campos.resultado.value,
    concluir: [...form.querySelectorAll('[name=tarefa]:checked')].map((c) => {
      const t = dados.tarefas.find((x) => x.id === Number(c.value))
      return { id: t.id, versao: t.versao }
    }),
    pendencia: campos.pendencia.value,
    proxima: { descricao: campos.descricao.value, responsavel: campos.responsavel.value, prazo: campos.prazo.value },
  }
  const { erros } = validarRegistro(corpo, dados.hoje)
  mostrarErros(form, erros ?? {})
  if (erros) return
  const { concluir, proxima, pendencia } = corpo
  if (await gravar(form, $('registro-salvar'), () => api('registros', { metodo: 'POST', corpo }))) {
    const feito = ['Conversa registrada.']
    if (concluir.length) feito.push(concluir.length === 1 ? '1 tarefa concluída.' : `${concluir.length} tarefas concluídas.`)
    if (pendencia === 'sim') feito.push(`Próximo passo até ${dataBR(proxima.prazo)}.`)
    avisar(feito.join(' '))
  }
})
$('registro-cancelar').addEventListener('click', () => $('registro').close())

// ---- Adiar, transferir ou cancelar ----

const formMudar = $('form-mudar')
let tarefaAberta = null

export function abrirMudanca(t) {
  tarefaAberta = t
  formMudar.reset()
  mostrarErros(formMudar)
  mensagem(formMudar.querySelector('.erro-geral'))
  $('mudar-titulo').textContent = t.responsavel ? 'Adiar ou transferir' : 'Atribuir a alguém'
  $('mudar-tarefa').replaceChildren(el('h3', tituloDe(t)), ...camposDaTarefa(t, t.nome))
  $('mudar-original').textContent = t.prazo === t.prazo_original ? '' : `O prazo original era ${dataBR(t.prazo_original)}.`
  formMudar.elements.motivo.placeholder = t.responsavel ? '' : 'Só para cancelar ou pôr em espera'
  formMudar.elements.responsavel.replaceChildren(...(t.responsavel ? [] : [el('option', 'Escolha', { value: '' })]), ...opcoes(dados.equipe))
  for (const c of ['situacao', 'prazo', 'responsavel']) formMudar.elements[c].value = t[c] ?? ''
  $('mudar').showModal()
}

formMudar.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const corpo = { versao: tarefaAberta.versao }
  for (const c of ['situacao', 'prazo', 'responsavel', 'motivo']) corpo[c] = formMudar.elements[c].value
  const { erros } = validarMudanca(corpo, dados.hoje, tarefaAberta)
  mostrarErros(formMudar, erros ?? {})
  if (erros) return
  if (await gravar(formMudar, $('mudar-salvar'), () => api(`tarefas/${tarefaAberta.id}`, { metodo: 'PUT', corpo }))) {
    avisar(corpo.situacao === 'Cancelada' ? 'Tarefa cancelada.' : 'Tarefa alterada.')
  }
})
$('mudar-cancelar').addEventListener('click', () => $('mudar').close())

// ---- Concluir sem conversa: só para completar cadastro ----

const formConcluir = $('form-concluir')
let aConcluir = null

export function abrirConclusao(t) {
  aConcluir = t
  formConcluir.reset()
  mostrarErros(formConcluir)
  mensagem(formConcluir.querySelector('.erro-geral'))
  $('concluir-tarefa').replaceChildren(...camposDaTarefa(t, t.nome))
  $('concluir-cadastro').showModal()
}

formConcluir.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const corpo = { versao: aConcluir.versao, nota: formConcluir.elements.nota.value }
  const { erros } = validarConclusao(corpo)
  mostrarErros(formConcluir, erros ?? {})
  if (erros) return
  if (await gravar(formConcluir, $('concluir-salvar'), () => api(`concluir/${aConcluir.id}`, { metodo: 'POST', corpo }))) {
    avisar(`Tarefa de ${aConcluir.nome} concluída.`)
  }
})
$('concluir-cancelar').addEventListener('click', () => $('concluir-cadastro').close())

// ---- Responder por e-mail: envia, registra a conversa e conclui a tarefa ----

const formResponder = $('form-responder')
let aResponder = null

export function abrirResposta(t, email) {
  aResponder = { t, email, envio: crypto.randomUUID() }
  formResponder.reset()
  mostrarErros(formResponder)
  mensagem(formResponder.querySelector('.erro-geral'))
  $('responder-para').textContent = `Para ${t.nome}, em ${email}. Protocolo ${protocolo(t.entrada.id)}.`
  $('responder-mensagem').textContent = t.entrada.conteudo
  $('responder').showModal()
  formResponder.elements.texto.focus()
}

formResponder.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const { t, email, envio } = aResponder
  const corpo = { envio, versao: t.versao, texto: formResponder.elements.texto.value }
  const { erros } = validarResposta(corpo)
  mostrarErros(formResponder, erros ?? {})
  if (erros) return
  if (await gravar(formResponder, $('responder-enviar'), () => api(`responder/${t.id}`, { metodo: 'POST', corpo }))) {
    avisar(`Resposta enviada para ${email}. A conversa foi registrada, e a tarefa, concluída.`)
  }
})
$('responder-cancelar').addEventListener('click', () => $('responder').close())
