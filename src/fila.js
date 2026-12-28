import { $, api, avisar, dados, dataBR, el } from './comum.js'
import { abrirFicha } from './cadastros.js'
import { paginador } from './paginas.js'
import { abrirMudanca, abrirRegistro } from './registro.js'

const dias = (de, ate) => Math.round((Date.parse(ate) - Date.parse(de)) / 864e5)

function quando(t) {
  const n = dias(dados.hoje, t.prazo)
  if (n < 0) return `${dataBR(t.prazo)}, ${-n} ${n === -1 ? 'dia' : 'dias'} de atraso`
  if (n === 0) return 'Hoje'
  return n === 1 ? 'Amanhã' : dataBR(t.prazo)
}

function item(t) {
  const li = el('li')
  const nome = el('button', t.nome, { type: 'button', className: 'ligacao' })
  nome.addEventListener('click', () => abrirFicha('pessoas', dados.pessoas.find((p) => p.id === t.pessoa_id)))
  const texto = el('div')
  const detalhes = [t.fila, t.responsavel === dados.eu ? 'com você' : `com ${t.responsavel_nome}`]
  if (t.situacao === 'Aguardando') detalhes.push(`aguardando: ${t.motivo}`)
  texto.append(nome, el('p', t.descricao), el('p', detalhes.join(' · '), { className: 'detalhe' }))
  const acoes = el('div', undefined, { className: 'acoes' })
  const registrar = el('button', 'Registrar conversa', { type: 'button', className: 'forte' })
  registrar.addEventListener('click', () => abrirRegistro({ pessoa: t.pessoa_id, tarefa: t.id }))
  const mudar = el('button', 'Adiar ou transferir', { type: 'button' })
  mudar.addEventListener('click', () => abrirMudanca(t))
  acoes.append(mudar, registrar)
  li.append(texto, el('p', quando(t), { className: t.prazo < dados.hoje ? 'prazo atraso' : 'prazo' }), acoes)
  return li
}

const paginas = paginador('fila', $('fila-acima'), $('fila-abaixo'), mostrarFila)

export function mostrarFila() {
  const todas = $('de-quem').value === 'todas'
  $('fila-titulo').textContent = todas ? 'Fila da equipe' : 'Minha fila'
  const visiveis = dados.tarefas.filter((t) => todas || t.responsavel === dados.eu)
  const grupos = [
    ['Vencidas', (t) => t.prazo < dados.hoje],
    ['Para hoje', (t) => t.prazo === dados.hoje],
    ['Próximas', (t) => t.prazo > dados.hoje],
  ]
  // As tarefas já vêm ordenadas por prazo, então cada página segue a ordem dos grupos.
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
