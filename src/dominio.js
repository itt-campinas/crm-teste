// Regras usadas tanto pela tela quanto pelo servidor.
export const PAPEIS = ['Lead', 'Doador', 'Voluntário', 'Associado', 'Diretoria']
export const SITUACOES = ['Em prospecção', 'Ativo', 'Inativo', 'Encerrado']
export const CAMPOS = ['nome', 'email', 'telefone', 'papel', 'situacao', 'pode_contatar', 'observacoes']

const LIMITES = { nome: 120, email: 200, telefone: 30, observacoes: 2000 }

export function validar(entrada) {
  const dados = {}
  const erros = {}
  for (const [campo, limite] of Object.entries(LIMITES)) {
    const valor = typeof entrada?.[campo] === 'string' ? entrada[campo].trim() : ''
    if ([...valor].length > limite) erros[campo] = `Use no máximo ${limite} caracteres.`
    dados[campo] = valor || null
  }
  if (!dados.nome) erros.nome = 'Informe o nome.'
  if (dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) erros.email = 'Confira o e-mail: falta o @ ou o domínio.'
  dados.papel = entrada?.papel
  if (!PAPEIS.includes(dados.papel)) erros.papel = 'Escolha um papel da lista.'
  dados.situacao = entrada?.situacao
  if (!SITUACOES.includes(dados.situacao)) erros.situacao = 'Escolha uma situação da lista.'
  dados.pode_contatar = entrada?.pode_contatar === true
  return { dados, erros: Object.keys(erros).length ? erros : null }
}
