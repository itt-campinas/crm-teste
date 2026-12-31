import { $, api, avisar, carregar, dados, dataBR, el } from './comum.js'
import { abrirFicha } from './cadastros.js'
import { paginador } from './paginas.js'
import { SEM_CONVERSA } from './dominio.js'
import { abrirConclusao, abrirMudanca, abrirRegistro, abrirResposta } from './registro.js'
import { camposDaTarefa, tituloDe } from './tarefa.js'

function botaoPegar(t) {
  const b = el('button', 'Pegar para mim', { type: 'button', className: 'forte' })
  b.addEventListener('click', async () => {
    b.disabled = true
    try {
      await api(`pegar/${t.id}`, { metodo: 'POST', corpo: {} })
      await carregar()
      avisar(`A tarefa de ${t.nome} agora é sua, até ${dataBR(t.prazo)}.`)
    } catch (erro) {
      await carregar().catch(() => {})
      avisar(erro.message, 'atencao')
    }
  })
  return b
}

function item(t) {
  const li = el('li')
  const pessoa = dados.pessoas.find((p) => p.id === t.pessoa_id)
  const nome = el('button', t.nome, { type: 'button', className: 'ligacao' })
  nome.addEventListener('click', () => abrirFicha('pessoas', pessoa))
  const acoes = el('div', undefined, { className: 'acoes' })
  const deCadastro = t.fila === SEM_CONVERSA
  const porEmail = Boolean(t.entrada && pessoa?.email)
  const responder = el('button', 'Responder por e-mail', { type: 'button', className: 'forte' })
  responder.addEventListener('click', () => abrirResposta(t, pessoa.email))
  const registrar = el('button', 'Registrar conversa', { type: 'button', className: deCadastro || porEmail ? '' : 'forte' })
  registrar.addEventListener('click', () => abrirRegistro({ pessoa: t.pessoa_id, tarefa: t.id }))
  const mudar = el('button', t.responsavel ? 'Adiar ou transferir' : 'Atribuir', { type: 'button' })
  mudar.addEventListener('click', () => abrirMudanca(t))
  const concluir = el('button', 'Concluir', { type: 'button', className: 'forte' })
  concluir.addEventListener('click', () => abrirConclusao(t))
  acoes.append(mudar, ...(!t.responsavel ? [botaoPegar(t)] : deCadastro ? [registrar, concluir] : porEmail ? [registrar, responder] : [registrar]))
  li.append(el('h3', tituloDe(t)), ...camposDaTarefa(t, nome), acoes)
  return li
}

const paginas = paginador('fila', $('fila-acima'), $('fila-abaixo'), mostrarFila)

export function mostrarFila() {
  const todas = $('de-quem').value === 'todas'
  $('fila-titulo').textContent = todas ? 'Fila da equipe' : 'Minha fila'
  // As sem dono aparecem para todos, e primeiro.
  const visiveis = [
    ...dados.tarefas.filter((t) => !t.responsavel),
    ...dados.tarefas.filter((t) => t.responsavel && (todas || t.responsavel === dados.eu)),
  ]
  const grupos = [
    ['Sem dono', (t) => !t.responsavel],
    ['Vencidas', (t) => t.responsavel && t.prazo < dados.hoje],
    ['Para hoje', (t) => t.responsavel && t.prazo === dados.hoje],
    ['Próximas', (t) => t.responsavel && t.prazo > dados.hoje],
  ]
  // Dentro de cada grupo, a ordem é a do prazo.
  const daPagina = paginas.aplicar(visiveis, `${visiveis.length} ${visiveis.length === 1 ? 'tarefa' : 'tarefas'}`)
  const partes = grupos.flatMap(([titulo, filtro]) => {
    const lista = daPagina.filter(filtro)
    if (!lista.length) return []
    const ul = el('ul', undefined, { className: 'tarefas' })
    ul.append(...lista.map(item))
    return [el('h2', `${titulo} (${visiveis.filter(filtro).length})`), ul]
  })
  if (!partes.length) {
    const outras = dados.tarefas.length
    partes.push(el('p', todas || !outras
      ? 'Nenhuma tarefa aberta. Ao registrar uma conversa, você pode combinar o próximo passo.'
      : `Você não tem tarefas abertas. Há ${outras} com a equipe: escolha “Toda a equipe” para ver.`, { className: 'vazio' }))
  }
  $('grupos').replaceChildren(...partes)
}

$('de-quem').addEventListener('change', () => {
  paginas.recomecar()
  mostrarFila()
})

$('avisar').addEventListener('click', async ({ target }) => {
  target.disabled = true
  avisar('Enviando…', 'andamento')
  try {
    const { para } = await api('avisos', { metodo: 'POST', corpo: {} })
    avisar(`Aviso enviado para ${para}.`)
  } catch (erro) {
    avisar(erro.message, erro.status < 500 ? 'atencao' : 'erro')
  } finally {
    target.disabled = false
  }
})
