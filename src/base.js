import { $, api, avisar, carregar, dados, mensagem } from './comum.js'

// Tela Dados e cópia, só do administrador: baixar tudo em uma planilha e, uma única vez, carregar os dados do Airtable.
const PARTES = { pessoas: 'pessoas', empresas: 'empresas', projetos: 'projetos', doacoes: 'doações', tarefas: 'tarefas para completar cadastros' }
const contar = (o) => Object.entries(PARTES).map(([e, nome]) => `${o[e]} ${nome}`).join(', ')
let pacote = null

function limpar() {
  pacote = null
  $('carga-arquivo').value = ''
  $('carga-confirma').hidden = true
  $('carga-problemas').replaceChildren()
}

export function mostrarBase() {
  $('carga').hidden = !dados.ficticios
  $('carga-feita').hidden = dados.ficticios
}

$('copiar').addEventListener('click', async ({ target }) => {
  target.disabled = true
  avisar('Preparando a planilha…', 'andamento')
  try {
    const url = URL.createObjectURL(await api('copia', { metodo: 'POST', corpo: {}, arquivo: true }))
    Object.assign(document.createElement('a'), { href: url, download: `CRM-do-ITT-copia-${dados.hoje}.xlsx` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    avisar('Cópia baixada. Guarde-a na pasta restrita do Drive e apague-a deste computador: ela contém CPF.', 'atencao')
  } catch (erro) {
    avisar(erro.message, 'erro')
  } finally {
    target.disabled = false
  }
})

$('carga-arquivo').addEventListener('change', async ({ target }) => {
  const [arquivo] = target.files
  if (!arquivo) return limpar()
  $('carga-problemas').replaceChildren()
  mensagem($('aviso'))
  try {
    const lido = JSON.parse(await arquivo.text())
    if (!Object.keys(PARTES).every((e) => Array.isArray(lido?.[e]))) throw new Error()
    pacote = lido
    $('carga-texto').textContent = `O arquivo tem ${contar(Object.fromEntries(Object.keys(PARTES).map((e) => [e, lido[e].length])))}. A carga apaga todos os exemplos fictícios e só pode ser feita uma vez.`
    $('carga-confirma').hidden = false
    $('carga-cancelar').focus()
  } catch {
    limpar()
    avisar('Este não é o arquivo de carga preparado para o CRM.', 'erro')
  }
})
$('carga-cancelar').addEventListener('click', limpar)

$('carga-fazer').addEventListener('click', async ({ target }) => {
  target.disabled = $('carga-cancelar').disabled = true
  avisar('Carregando os dados. Não feche esta página…', 'andamento')
  try {
    const { total, soma } = await api('carga', { metodo: 'POST', corpo: pacote })
    limpar()
    await carregar()
    avisar(`Carga concluída: ${contar(total)}. As doações somam ${soma.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}.`)
  } catch (erro) {
    limpar()
    avisar(erro.message, 'erro')
    $('carga-problemas').replaceChildren(...(erro.problemas ?? []).map((p) => Object.assign(document.createElement('li'), { textContent: p })))
  } finally {
    target.disabled = $('carga-cancelar').disabled = false
  }
})
