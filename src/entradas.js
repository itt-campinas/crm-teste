import { $, api, dados, dataBR, el, gravar, mostrarErros, opcoes } from './comum.js'
import { CANAIS, diasUteis, validarEntrada } from './dominio.js'
import { abrirFicha } from './cadastros.js'
import { montarLista } from './lista.js'

const form = $('form-entrada')
const campos = form.elements
const pessoaDe = (r) => dados.pessoas.find((p) => p.id === r.pessoa_id)
const SITUACOES = ['Aguardando resposta', 'Respondida', 'Encerrada sem resposta']
let envio = null
let mostrar

export function montarEntradas() {
  mostrar = montarLista({
    nome: 'entradas', titulo: 'Entradas', um: 'entrada', varios: 'entradas', botaoNovo: 'Nova entrada',
    aoCriar: abrirEntrada,
    abrir: (r) => abrirFicha('pessoas', pessoaDe(r)),
    colunas: [
      { rotulo: 'Quem', valor: (r) => pessoaDe(r)?.nome ?? '–' },
      { rotulo: 'Chegou em', valor: (r) => dataBR(r.recebida_em) },
      { rotulo: 'Por onde', valor: (r) => r.canal },
      { rotulo: 'O que disse', valor: (r) => r.conteudo },
      { rotulo: 'Situação', valor: (r) => r.situacao },
      { rotulo: 'Quem responde', valor: (r) => `${r.responsavel}, até ${dataBR(r.prazo)}` },
    ],
    filtros: [
      { rotulo: 'Situação', opcoes: SITUACOES.map((s) => [s, s]), aceita: (r, v) => r.situacao === v },
      { rotulo: 'Por onde', opcoes: CANAIS.map((c) => [c, c]), aceita: (r, v) => r.canal === v },
    ],
    textoDe: (r) => [pessoaDe(r)?.nome, r.conteudo, r.canal, r.responsavel].join(' '),
  })
}
export const mostrarEntradas = () => mostrar(dados.entradas)

function alternarNovo() {
  const novo = campos.pessoa_id.value === ''
  $('contato-novo').hidden = $('contato-novo').disabled = !novo
}

function abrirEntrada() {
  form.reset()
  mostrarErros(form)
  form.querySelector('.erro-geral').textContent = ''
  envio = crypto.randomUUID()
  campos.pessoa_id.replaceChildren(el('option', 'Contato novo', { value: '' }), ...dados.pessoas.map((p) => el('option', p.nome, { value: p.id })))
  campos.canal.replaceChildren(el('option', 'Escolha', { value: '' }), ...opcoes(CANAIS))
  campos.responsavel.replaceChildren(...opcoes(dados.equipe))
  campos.responsavel.value = dados.eu
  campos.recebida_em.value = campos.recebida_em.max = campos.prazo.min = dados.hoje
  campos.prazo.value = diasUteis(dados.hoje, 2)
  alternarNovo()
  $('entrada').showModal()
}
campos.pessoa_id.addEventListener('change', alternarNovo)

form.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const corpo = { envio }
  for (const c of ['pessoa_id', 'nome', 'email', 'telefone', 'canal', 'recebida_em', 'conteudo', 'responsavel', 'prazo']) corpo[c] = campos[c].value
  const { erros } = validarEntrada(corpo, dados.hoje)
  mostrarErros(form, erros ?? {})
  if (erros) return
  if (await gravar(form, $('entrada-salvar'), () => api('entradas', { metodo: 'POST', corpo }))) {
    $('aviso').textContent = `Entrada salva. A tarefa de responder está na fila, até ${dataBR(corpo.prazo)}.`
  }
})
$('entrada-cancelar').addEventListener('click', () => $('entrada').close())
