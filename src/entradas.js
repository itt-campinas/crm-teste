import { $, api, avisar, dados, dataBR, el, gravar, mensagem, mostrarErros, opcoes } from './comum.js'
import { ASSUNTOS, CANAIS_ENTRADA, diasUteis, protocolo, validarEntrada } from './dominio.js'
import { abrirFicha } from './cadastros.js'
import { montarLista } from './lista.js'
import { emLinha, encurtar } from './tarefa.js'

const form = $('form-entrada')
const campos = form.elements
const pessoaDe = (r) => dados.pessoas.find((p) => p.id === r.pessoa_id)
const SITUACOES = ['Sem dono', 'Aguardando resposta', 'Respondida', 'Encerrada sem resposta']
let envio = null
let mostrar

export function montarEntradas() {
  mostrar = montarLista({
    nome: 'entradas', titulo: 'Entradas', um: 'entrada', varios: 'entradas', botaoNovo: 'Nova entrada',
    aoCriar: abrirEntrada,
    abrir: (r) => abrirFicha('pessoas', pessoaDe(r)),
    colunas: [
      { rotulo: 'Protocolo', valor: (r) => protocolo(r.id) },
      { rotulo: 'De', valor: (r) => pessoaDe(r)?.nome ?? '–' },
      { rotulo: 'Chegou em', valor: (r) => dataBR(r.recebida_em) },
      { rotulo: 'Assunto', valor: (r) => r.assunto },
      { rotulo: 'Por onde', valor: (r) => r.canal },
      { rotulo: 'Mensagem', valor: (r) => encurtar(emLinha(r.conteudo), 160) },
      { rotulo: 'Situação', valor: (r) => r.situacao },
      { rotulo: 'Responsável', valor: (r) => r.responsavel ?? 'Ninguém ainda' },
      { rotulo: 'Prazo', valor: (r) => dataBR(r.prazo) },
    ],
    filtros: [
      { rotulo: 'Situação', opcoes: SITUACOES.map((s) => [s, s]), aceita: (r, v) => r.situacao === v },
      { rotulo: 'Assunto', opcoes: ASSUNTOS.map((a) => [a, a]), aceita: (r, v) => r.assunto === v },
      { rotulo: 'Por onde', opcoes: CANAIS_ENTRADA.map((c) => [c, c]), aceita: (r, v) => r.canal === v },
    ],
    textoDe: (r) => [protocolo(r.id), pessoaDe(r)?.nome, r.conteudo, r.assunto, r.canal, r.responsavel].join(' '),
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
  mensagem(form.querySelector('.erro-geral'))
  envio = crypto.randomUUID()
  campos.pessoa_id.replaceChildren(el('option', 'Contato novo', { value: '' }), ...dados.pessoas.map((p) => el('option', p.nome, { value: p.id })))
  campos.assunto.replaceChildren(el('option', 'Escolha', { value: '' }), ...opcoes(ASSUNTOS))
  campos.canal.replaceChildren(el('option', 'Escolha', { value: '' }), ...opcoes(CANAIS_ENTRADA))
  campos.responsavel.replaceChildren(el('option', 'Sem dono, a atribuir', { value: '' }), ...opcoes(dados.equipe))
  campos.recebida_em.value = campos.recebida_em.max = campos.prazo.min = dados.hoje
  sugerirPrazo()
  alternarNovo()
  $('entrada').showModal()
}
// O prazo conta desde a chegada, e não desde o registro.
function sugerirPrazo() {
  const p = diasUteis(campos.recebida_em.value || dados.hoje, 2)
  campos.prazo.value = p < dados.hoje ? dados.hoje : p
}
campos.recebida_em.addEventListener('change', sugerirPrazo)
campos.pessoa_id.addEventListener('change', () => {
  alternarNovo()
  // Quem já cuida da pessoa é o primeiro candidato a responder.
  const cuida = pessoaDe({ pessoa_id: Number(campos.pessoa_id.value) })?.responsavel
  campos.responsavel.value = dados.equipe.some((u) => u.email === cuida) ? cuida : ''
})

form.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const corpo = { envio }
  for (const c of ['pessoa_id', 'nome', 'email', 'telefone', 'assunto', 'canal', 'recebida_em', 'conteudo', 'responsavel', 'prazo']) corpo[c] = campos[c].value
  const { erros } = validarEntrada(corpo, dados.hoje)
  mostrarErros(form, erros ?? {})
  if (erros) return
  if (await gravar(form, $('entrada-salvar'), () => api('entradas', { metodo: 'POST', corpo }))) {
    if (corpo.responsavel) avisar(`Entrada salva. A tarefa de responder está na fila, até ${dataBR(corpo.prazo)}.`)
    else avisar(`Entrada salva, ainda sem dono. Alguém precisa pegá-la em Minha fila, até ${dataBR(corpo.prazo)}.`, 'atencao')
  }
})
$('entrada-cancelar').addEventListener('click', () => $('entrada').close())
