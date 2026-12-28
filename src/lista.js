import { $, el } from './comum.js'
import { paginador } from './paginas.js'

export const simples = (t) => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

// Tela de listagem no padrão do aplicativo: título, busca, filtros, linhas zebradas e páginas.
// colunas: [{ rotulo, valor(registro) }]; a primeira abre o registro. filtros: [{ rotulo, opcoes: [[valor, texto]], aceita(registro, valor) }].
export function montarLista({ nome, titulo, um, varios, botaoNovo, aoCriar, colunas, filtros = [], textoDe, abrir, resumoExtra }) {
  const main = el('main', undefined, { id: `tela-${nome}`, hidden: true })
  const cabeca = el('div', undefined, { className: 'titulo' })
  cabeca.append(el('h1', titulo))
  if (botaoNovo) {
    const b = el('button', botaoNovo, { type: 'button', className: 'forte' })
    b.addEventListener('click', aoCriar)
    cabeca.append(b)
  }
  const barra = el('div', undefined, { className: 'filtros' })
  const campo = (rotulo, controle) => {
    const l = el('label', rotulo)
    l.append(controle)
    barra.append(l)
    return controle
  }
  const busca = campo('Buscar', el('input', undefined, { type: 'search', placeholder: 'Qualquer palavra' }))
  const selecoes = filtros.map((f) => {
    const s = el('select')
    s.append(el('option', 'Todos', { value: '' }), ...f.opcoes.map(([v, t]) => el('option', t, { value: v })))
    return campo(f.rotulo, s)
  })
  const acima = el('div', undefined, { className: 'controles', tabIndex: -1 })
  const abaixo = el('div', undefined, { className: 'controles' })
  const rolagem = el('div', undefined, { className: 'rolagem' })
  const tabela = el('table')
  const linhaTitulos = el('tr')
  linhaTitulos.append(...colunas.map((c) => el('th', c.rotulo)))
  const thead = el('thead')
  thead.append(linhaTitulos)
  const corpo = el('tbody')
  tabela.append(thead, corpo)
  rolagem.append(tabela)
  main.append(cabeca, barra, acima, rolagem, abaixo)
  $('telas').append(main)

  let registros = []
  const paginas = paginador(nome, acima, abaixo, desenhar)

  function desenhar() {
    const termos = simples(busca.value).split(/\s+/).filter(Boolean)
    const visiveis = registros.filter((r) => {
      const texto = termos.length ? simples(textoDe(r)) : ''
      return termos.every((t) => texto.includes(t)) && filtros.every((f, i) => !selecoes[i].value || f.aceita(r, selecoes[i].value))
    })
    const n = visiveis.length
    const resumo = `${n} ${n === 1 ? um : varios}${n === registros.length ? '' : ` (${registros.length} no total)`}${resumoExtra?.(visiveis) ?? ''}`
    const linhas = paginas.aplicar(visiveis, resumo).map((r) => {
      const tr = el('tr')
      tr.append(...colunas.map((c, i) => {
        const td = el('td', i ? c.valor(r) : undefined)
        td.dataset.rotulo = c.rotulo
        // Data, valor ou palavra curta não quebra no meio.
        if (/^(\S{1,14}|R\$.*)$/.test(c.valor(r))) td.className = 'inteiro'
        if (!i) {
          const b = el('button', c.valor(r), { type: 'button', className: 'ligacao' })
          b.addEventListener('click', () => abrir(r))
          td.append(b)
        }
        return td
      }))
      return tr
    })
    if (!linhas.length) {
      const tr = el('tr')
      tr.append(el('td', registros.length ? 'Nada corresponde à busca. Mude o texto ou os filtros.' : 'Ainda não há registros aqui.', { colSpan: colunas.length, className: 'vazio' }))
      linhas.push(tr)
    }
    corpo.replaceChildren(...linhas)
  }
  for (const c of [busca, ...selecoes]) {
    c.addEventListener('input', () => {
      paginas.recomecar()
      desenhar()
    })
  }
  return (lista) => {
    registros = lista
    desenhar()
  }
}
