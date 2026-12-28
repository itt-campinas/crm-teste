import { el } from './comum.js'
import { numeros, recortar } from './recorte.js'

const TAMANHOS = [5, 10, 20, 50]

// Controla uma lista: linhas por página (lembradas neste navegador) e página atual.
export function paginador(nome, acima, abaixo, redesenhar) {
  const chave = `linhas-${nome}`
  let pagina = 1
  let tamanho = 10
  try {
    const guardado = Number(localStorage.getItem(chave))
    if (TAMANHOS.includes(guardado)) tamanho = guardado
  } catch { /* sem armazenamento, fica o padrão */ }

  const ir = (n, caixa) => {
    pagina = n
    redesenhar()
    if (caixa === abaixo) acima.scrollIntoView({ block: 'start' })
    ;(caixa.querySelector('[aria-current=page]') ?? caixa).focus({ preventScroll: true })
  }

  function navegacao({ atual, total }, caixa) {
    const nav = el('nav', undefined, { className: 'paginas' })
    nav.setAttribute('aria-label', 'Páginas')
    const botao = (texto, n, rotulo, desligado = false) => {
      const b = el('button', texto, { type: 'button', disabled: desligado, title: rotulo })
      b.setAttribute('aria-label', rotulo)
      b.addEventListener('click', () => ir(n, caixa))
      return b
    }
    nav.append(botao('‹', atual - 1, 'Página anterior', atual === 1))
    let passouDaAtual = false
    for (const n of numeros(atual, total)) {
      if (!n) {
        nav.append(passouDaAtual ? botao('…', atual + 5, 'Avançar 5 páginas') : botao('…', atual - 5, 'Voltar 5 páginas'))
        continue
      }
      passouDaAtual ||= n === atual
      const b = botao(String(n), n, `Página ${n}`)
      if (n === atual) b.setAttribute('aria-current', 'page')
      nav.append(b)
    }
    nav.append(botao('›', atual + 1, 'Próxima página', atual === total))
    return nav
  }

  return {
    recomecar() { pagina = 1 },
    // Devolve só as linhas da página atual e desenha os controles.
    aplicar(lista, resumo) {
      const r = recortar(lista.length, tamanho, pagina)
      pagina = r.atual
      const texto = r.total > 1 ? `${r.inicio + 1} a ${r.fim} de ${resumo}` : resumo
      const escolha = el('select')
      escolha.append(...TAMANHOS.map((n) => el('option', String(n), { value: n })))
      escolha.value = tamanho
      escolha.addEventListener('change', () => {
        // Mantém à vista a primeira linha que a pessoa estava vendo.
        const novo = Number(escolha.value)
        pagina = Math.floor(r.inicio / novo) + 1
        tamanho = novo
        try { localStorage.setItem(chave, tamanho) } catch { /* só não lembra */ }
        redesenhar()
        acima.querySelector('select')?.focus()
      })
      const rotulo = el('label', 'Linhas por página', { className: 'linha' })
      rotulo.append(escolha)
      const status = el('p', texto)
      status.setAttribute('role', 'status')
      acima.replaceChildren(status, rotulo, ...(r.total > 1 ? [navegacao(r, acima)] : []))
      acima.hidden = !lista.length
      abaixo.replaceChildren(...(r.total > 1 ? [navegacao(r, abaixo)] : []))
      return lista.slice(r.inicio, r.fim)
    },
  }
}
