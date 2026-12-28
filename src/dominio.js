// Regras usadas tanto pela tela quanto pelo servidor.
export const PAPEIS = ['Lead', 'Doador', 'Voluntário', 'Associado', 'Diretoria']
export const SITUACOES = ['Em prospecção', 'Ativo', 'Inativo', 'Encerrado']
export const CAMPOS = ['nome', 'email', 'telefone', 'papel', 'situacao', 'pode_contatar', 'observacoes']
export const CANAIS = ['WhatsApp', 'Telefone', 'E-mail', 'Presencial', 'Outro']
export const FILAS = ['Responder entradas', 'Agradecer', 'Primeiro contato', 'Retorno aguardado', 'Completar cadastro']

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '')
const ouNulo = (erros) => (Object.keys(erros).length ? erros : null)

export function dataValida(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor ?? '')) return false
  const d = new Date(`${valor}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor
}

// Data de hoje em Campinas, no formato AAAA-MM-DD.
export const hojeAqui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

export function validar(entrada) {
  const dados = {}
  const erros = {}
  for (const [campo, limite] of Object.entries({ nome: 120, email: 200, telefone: 30, observacoes: 2000 })) {
    const valor = texto(entrada?.[campo])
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
  return { dados, erros: ouNulo(erros) }
}

// Registro rápido: a conversa, as tarefas que ela conclui e o próximo passo.
export function validarRegistro(entrada, hoje) {
  const erros = {}
  const dados = {
    envio: entrada?.envio,
    pessoa_id: Number(entrada?.pessoa_id),
    canal: entrada?.canal,
    data: entrada?.data,
    resumo: texto(entrada?.resumo),
    concluir: Array.isArray(entrada?.concluir) ? entrada.concluir.map((t) => ({ id: Number(t?.id), versao: Number(t?.versao) })) : [],
    proxima: null,
  }
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(dados.envio ?? '')) erros.envio = 'Envio sem identificação.'
  if (!Number.isInteger(dados.pessoa_id) || dados.pessoa_id < 1) erros.pessoa_id = 'Escolha a pessoa.'
  if (!CANAIS.includes(dados.canal)) erros.canal = 'Escolha por onde foi a conversa.'
  if (!dataValida(dados.data)) erros.data = 'Informe a data da conversa.'
  else if (dados.data > hoje) erros.data = 'A conversa não pode ser no futuro.'
  if (!dados.resumo) erros.resumo = 'Escreva em uma frase o que foi conversado.'
  else if ([...dados.resumo].length > 2000) erros.resumo = 'Use no máximo 2000 caracteres.'
  if (dados.concluir.some((t) => !Number.isInteger(t.id) || !Number.isInteger(t.versao))) erros.concluir = 'Tarefa inválida.'
  if (entrada?.pendencia === 'sim') {
    const p = entrada.proxima ?? {}
    dados.proxima = { descricao: texto(p.descricao), responsavel: p.responsavel, prazo: p.prazo, fila: 'Retorno aguardado' }
    if (!dados.proxima.descricao) erros.descricao = 'Diga o que ficou combinado.'
    else if ([...dados.proxima.descricao].length > 300) erros.descricao = 'Use no máximo 300 caracteres.'
    if (typeof p.responsavel !== 'string' || !p.responsavel) erros.responsavel = 'Escolha quem fará.'
    if (!dataValida(p.prazo)) erros.prazo = 'Informe até quando.'
    else if (p.prazo < hoje) erros.prazo = 'Escolha hoje ou uma data futura.'
  } else if (entrada?.pendencia !== 'nao') {
    erros.pendencia = 'Diga se ficou algo pendente.'
  }
  return { dados, erros: ouNulo(erros) }
}

// Mudança numa tarefa aberta: adiar, transferir, pôr em espera ou cancelar.
export function validarMudanca(entrada, hoje, atual) {
  const erros = {}
  const dados = { situacao: entrada?.situacao, prazo: entrada?.prazo, responsavel: entrada?.responsavel, motivo: texto(entrada?.motivo) }
  if (!['Aberta', 'Aguardando', 'Cancelada'].includes(dados.situacao)) erros.situacao = 'Escolha uma situação da lista.'
  if (!dataValida(dados.prazo)) erros.prazo = 'Informe o prazo.'
  else if (dados.prazo < hoje && dados.prazo !== atual?.prazo) erros.prazo = 'Escolha hoje ou uma data futura.'
  if (typeof dados.responsavel !== 'string' || !dados.responsavel) erros.responsavel = 'Escolha quem fará.'
  if (!dados.motivo) erros.motivo = 'Diga o motivo. Ele fica no histórico.'
  else if ([...dados.motivo].length > 500) erros.motivo = 'Use no máximo 500 caracteres.'
  return { dados, erros: ouNulo(erros) }
}
