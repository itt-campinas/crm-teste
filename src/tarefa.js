import { dados, dataBR, el } from './comum.js'
import { SEM_CONVERSA } from './dominio.js'

// Como uma tarefa se apresenta. Todo dado leva o nome do que ele é, para quem abre o CRM pela primeira vez.
const TITULOS = {
  'Responder entradas': 'Responder mensagem',
  'Retorno aguardado': 'Dar retorno',
  Agradecer: 'Agradecer doação',
  'Doação mensal': 'Conferir doação mensal',
}
export const tituloDe = (t) => TITULOS[t.fila] ?? t.fila

const dias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5)
export const encurtar = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s)

function quando(t) {
  const n = dias(dados.hoje, t.prazo)
  const perto = n < 0 ? `${-n} ${n === -1 ? 'dia' : 'dias'} de atraso` : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : ''
  return dataBR(t.prazo) + (perto && ` (${perto})`)
}

const assuntoDe = (t) => (t.entrada
  ? [['Assunto', t.entrada.assunto], ['Mensagem', encurtar(t.entrada.conteudo, 200)], ['Chegou em', `${dataBR(t.entrada.recebida_em)}, por ${t.entrada.canal}`]]
  : [['O que fazer', t.descricao]])

const andamentoDe = (t) => [
  ['Prazo', quando(t), t.prazo < dados.hoje && 'atraso'],
  ['Responsável', !t.responsavel ? 'Ninguém ainda' : t.responsavel === dados.eu ? 'Você' : t.responsavel_nome],
  ...(t.situacao === 'Aguardando' ? [['Em espera por', t.motivo]] : []),
]

export function campos(linhas) {
  const dl = el('dl', undefined, { className: 'campos' })
  dl.append(...linhas.flatMap(([rotulo, valor, classe]) => {
    const dd = el('dd', typeof valor === 'string' ? valor : undefined, { className: classe || '' })
    if (typeof valor !== 'string') dd.append(valor)
    return [el('dt', rotulo), dd]
  }))
  return dl
}

// "quem" é o nome da pessoa ou um botão que abre a ficha. Dentro da própria ficha, ele não se repete.
export const camposDaTarefa = (t, quem) => [
  campos([...(quem ? [[t.entrada ? 'De' : t.fila === SEM_CONVERSA ? 'Ficha' : 'Falar com', quem]] : []), ...assuntoDe(t)]),
  campos(andamentoDe(t)),
]
