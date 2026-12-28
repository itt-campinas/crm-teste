import { inflateRawSync } from 'node:zlib'

// Lê um arquivo .xlsx: a cópia baixada do CRM, mesmo que o Excel ou o LibreOffice a tenham salvado de novo.
function abrirZip(b) {
  const fim = b.lastIndexOf(Buffer.from('PK\x05\x06'))
  if (fim < 0) throw new Error('Este arquivo não é uma planilha .xlsx, ou está incompleto.')
  const partes = {}
  let i = b.readUInt32LE(fim + 16)
  for (let n = b.readUInt16LE(fim + 10); n > 0; n--) {
    const [metodo, tamanho, nome, extra, nota, inicio] = [b.readUInt16LE(i + 10), b.readUInt32LE(i + 20), b.readUInt16LE(i + 28), b.readUInt16LE(i + 30), b.readUInt16LE(i + 32), b.readUInt32LE(i + 42)]
    const dados = inicio + 30 + b.readUInt16LE(inicio + 26) + b.readUInt16LE(inicio + 28)
    const conteudo = b.subarray(dados, dados + tamanho)
    partes[b.toString('utf8', i + 46, i + 46 + nome)] = () => (metodo ? inflateRawSync(conteudo) : conteudo).toString()
    i += 46 + nome + extra + nota
  }
  return partes
}

const SINAIS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const limpo = (t) => t.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (_, h, d, s) => (s ? SINAIS[s] : String.fromCodePoint(h ? parseInt(h, 16) : Number(d))))
const texto = (x) => limpo([...x.matchAll(/<t(?:\s[^>]*)?>([^]*?)<\/t>/g)].map((m) => m[1]).join(''))
const atributo = (x, nome) => { const m = x.match(new RegExp(`(?:^|\\s)${nome}="([^"]*)"`)); return m && limpo(m[1]) }
const numeroDaColuna = (ref) => [...ref.match(/^[A-Z]+/)[0]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

function linhasDe(xml, comuns) {
  return [...xml.matchAll(/<row\b[^>]*?(?:\/>|>([^]*?)<\/row>)/g)].map(([, dentro = '']) => {
    const valores = []
    for (const [, at, c = ''] of dentro.matchAll(/<c\b([^>]*?)(?:\/>|>([^]*?)<\/c>)/g)) {
      const ref = atributo(at, 'r')
      const tipo = atributo(at, 't')
      const v = c.match(/<v>([^]*?)<\/v>/)?.[1]
      valores[ref ? numeroDaColuna(ref) : valores.length] = tipo === 'inlineStr' ? texto(c) : v === undefined ? null
        : tipo === 's' ? comuns[Number(v)] : tipo === 'str' ? limpo(v) : Number(v)
    }
    return Array.from(valores, (v) => (v === undefined || v === '' ? null : v))
  })
}

// Devolve { aba: { colunas: ['a', 'b'], linhas: [{ a: 1, b: 'x' }] } }
export function lerPlanilha(arquivo) {
  const partes = abrirZip(arquivo)
  const comuns = [...(partes['xl/sharedStrings.xml']?.() ?? '').matchAll(/<si>([^]*?)<\/si>/g)].map((m) => texto(m[1]))
  const destinos = Object.fromEntries([...partes['xl/_rels/workbook.xml.rels']().matchAll(/<Relationship\b([^>]*)>/g)]
    .map((m) => [atributo(m[1], 'Id'), atributo(m[1], 'Target').replace(/^\/?(xl\/)?/, 'xl/')]))
  return Object.fromEntries([...partes['xl/workbook.xml']().matchAll(/<sheet\b([^>]*)>/g)].map(([, at]) => {
    const [colunas = [], ...linhas] = linhasDe(partes[destinos[atributo(at, 'r:id')]](), comuns)
    return [atributo(at, 'name'), {
      colunas: colunas.filter((c) => c !== null),
      linhas: linhas.filter((l) => l.some((v) => v !== null)).map((l) => Object.fromEntries(colunas.map((c, i) => [c, l[i] ?? null]))),
    }]
  }))
}
