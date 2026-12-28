import { crc32, deflateRawSync } from 'node:zlib'

// Gera um arquivo .xlsx simples, sem depender de outro pacote: um .zip com uma aba para cada tabela.
const xml = (t) => String(t).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const CABECA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const NS = 'http://schemas.openxmlformats.org'

function celula(v, estilo) {
  if (v === null || v === undefined || v === '') return '<c/>'
  if (typeof v === 'number') return `<c><v>${v}</v></c>`
  if (typeof v === 'boolean') v = v ? 'Sim' : 'Não'
  if (Array.isArray(v)) v = v.join('; ')
  if (typeof v === 'object') v = JSON.stringify(v)
  // O Excel aceita no máximo 32.767 caracteres por célula.
  return `<c t="inlineStr"${estilo}><is><t xml:space="preserve">${xml(v.slice(0, 32767))}</t></is></c>`
}

function aba({ colunas, linhas }) {
  const linha = (valores, estilo = '') => `<row>${valores.map((v) => celula(v, estilo)).join('')}</row>`
  return `${CABECA}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="${colunas.length}" width="20" customWidth="1"/></cols><sheetData>${linha(colunas, ' s="1"')}${linhas.map((l) => linha(colunas.map((c) => l[c]))).join('')}</sheetData></worksheet>`
}

function compactar(arquivos) {
  const partes = []
  const indice = []
  let inicio = 0
  for (const [nome, texto] of arquivos) {
    const conteudo = Buffer.from(texto)
    const menor = deflateRawSync(conteudo)
    const n = Buffer.from(nome)
    // Versão, opções, método, hora e data (fixa), conferência e tamanhos.
    const dados = Buffer.alloc(26)
    dados.writeUInt16LE(20, 0)
    dados.writeUInt16LE(0x0800, 2)
    dados.writeUInt16LE(8, 4)
    dados.writeUInt16LE(0x21, 8)
    dados.writeUInt32LE(crc32(conteudo), 10)
    dados.writeUInt32LE(menor.length, 14)
    dados.writeUInt32LE(conteudo.length, 18)
    dados.writeUInt16LE(n.length, 22)
    const posicao = Buffer.alloc(14)
    posicao.writeUInt32LE(inicio, 10)
    partes.push(Buffer.from('PK\x03\x04'), dados, n, menor)
    indice.push(Buffer.from('PK\x01\x02\x14\x00'), dados, posicao, n)
    inicio += 30 + n.length + menor.length
  }
  const lista = Buffer.concat(indice)
  const fim = Buffer.alloc(18)
  fim.writeUInt16LE(arquivos.length, 4)
  fim.writeUInt16LE(arquivos.length, 6)
  fim.writeUInt32LE(lista.length, 8)
  fim.writeUInt32LE(inicio, 12)
  return Buffer.concat([...partes, lista, Buffer.from('PK\x05\x06'), fim])
}

// abas: [{ nome, colunas: ['a', 'b'], linhas: [{ a: 1, b: 'x' }] }]
export function gerarPlanilha(abas) {
  const cada = (f) => abas.map((a, i) => f(a, i + 1)).join('')
  const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
  return compactar([
    ['[Content_Types].xml', `${CABECA}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/>${cada((a, n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${tipo}.worksheet+xml"/>`)}</Types>`],
    ['_rels/.rels', `${CABECA}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${NS}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${CABECA}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${NS}/officeDocument/2006/relationships"><sheets>${cada((a, n) => `<sheet name="${xml(a.nome)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${CABECA}<Relationships xmlns="${NS}/package/2006/relationships">${cada((a, n) => `<Relationship Id="rId${n}" Type="${NS}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${abas.length + 1}" Type="${NS}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${CABECA}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...abas.map((a, i) => [`xl/worksheets/sheet${i + 1}.xml`, aba(a)]),
  ])
}
