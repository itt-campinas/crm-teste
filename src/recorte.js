// Páginas a mostrar: a primeira, a última, a atual e as vizinhas; 0 indica um salto.
export function numeros(atual, total) {
  const lista = [...new Set([1, atual - 1, atual, atual + 1, total])].filter((n) => n >= 1 && n <= total)
  return lista.flatMap((n, i) => {
    const falta = i ? n - lista[i - 1] : 1
    return falta === 1 ? [n] : [falta === 2 ? n - 1 : 0, n]
  })
}

export function recortar(quantos, tamanho, pagina) {
  const total = Math.max(1, Math.ceil(quantos / tamanho))
  const atual = Math.min(Math.max(1, pagina), total)
  const inicio = (atual - 1) * tamanho
  return { atual, total, inicio, fim: Math.min(inicio + tamanho, quantos) }
}
