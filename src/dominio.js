// Regras usadas tanto pela tela quanto pelo servidor.
export const CANAIS = ['WhatsApp', 'Telefone', 'E-mail', 'Instagram', 'Facebook', 'LinkedIn', 'Presencial', 'Outro']
// As portas de entrada. Rede social não é porta: quem escreve por lá recebe o endereço do Fale com o ITT.
// Um pedido valioso que chegue por mensagem privada entra como "Outro".
export const CANAIS_ENTRADA = ['Site', 'E-mail', 'WhatsApp', 'Telefone', 'Presencial', 'Outro']
export const ASSUNTOS = ['Doação', 'Voluntariado', 'Cursos', 'Parceria', 'Informação', 'Outro']
export const PERFIS = ['Equipe', 'Captação', 'Administrador']
export const FILAS = ['Responder entradas', 'Agradecer', 'Primeiro contato', 'Retorno aguardado', 'Completar cadastro', 'Doação mensal']

// O número que a pessoa recebe. Vem do número da entrada, e por isso não se repete.
export const protocolo = (entrada) => `ITT-${String(entrada).padStart(5, '0')}`

const ENVIO = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '')
const ouNulo = (erros) => (Object.keys(erros).length ? erros : null)

export function dataValida(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor ?? '')) return false
  const d = new Date(`${valor}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor
}

// Data de hoje em Campinas, no formato AAAA-MM-DD.
export const hojeAqui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

// Registro rápido: a conversa, as tarefas que ela conclui e o próximo passo.
export function validarRegistro(entrada, hoje) {
  const erros = {}
  const dados = {
    envio: entrada?.envio,
    pessoa_id: Number(entrada?.pessoa_id),
    canal: entrada?.canal,
    data: entrada?.data,
    resumo: texto(entrada?.resumo),
    resultado: texto(entrada?.resultado) || null,
    concluir: Array.isArray(entrada?.concluir) ? entrada.concluir.map((t) => ({ id: Number(t?.id), versao: Number(t?.versao) })) : [],
    proxima: null,
  }
  if (!ENVIO.test(dados.envio ?? '')) erros.envio = 'Envio sem identificação.'
  if (!Number.isInteger(dados.pessoa_id) || dados.pessoa_id < 1) erros.pessoa_id = 'Escolha a pessoa.'
  if (!CANAIS.includes(dados.canal)) erros.canal = 'Escolha por onde foi a conversa.'
  if (!dataValida(dados.data)) erros.data = 'Informe a data da conversa.'
  else if (dados.data > hoje) erros.data = 'A conversa não pode ser no futuro.'
  if (!dados.resumo) erros.resumo = 'Escreva em uma frase o que foi conversado.'
  else if ([...dados.resumo].length > 2000) erros.resumo = 'Use no máximo 2000 caracteres.'
  if (dados.resultado && [...dados.resultado].length > 300) erros.resultado = 'Use no máximo 300 caracteres.'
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
  // Tarefa sem dono: atribuir dispensa o motivo, e cancelar dispensa o responsável.
  const semDono = atual && !atual.responsavel
  if (!dados.responsavel && semDono && dados.situacao === 'Cancelada') dados.responsavel = null
  else if (typeof dados.responsavel !== 'string' || !dados.responsavel) erros.responsavel = 'Escolha quem fará.'
  if (!dados.motivo && semDono && dados.situacao === 'Aberta') dados.motivo = null
  else if (!dados.motivo) erros.motivo = 'Diga o motivo. Ele fica no histórico.'
  else if (dados.motivo.length > 500) erros.motivo = 'Use no máximo 500 caracteres.'
  return { dados, erros: ouNulo(erros) }
}

// Só a tarefa de completar cadastro se conclui sem conversa: mexer na ficha não é falar com a pessoa.
export const SEM_CONVERSA = 'Completar cadastro'

export function validarConclusao(entrada) {
  const nota = texto(entrada?.nota)
  const erros = {}
  if (!nota) erros.nota = 'Diga o que foi feito, ou que o dado não foi localizado.'
  else if ([...nota].length > 500) erros.nota = 'Use no máximo 500 caracteres.'
  return { dados: { nota }, erros: ouNulo(erros) }
}

// Resposta por e-mail, escrita dentro do CRM. O texto vira a conversa, por isso tem o mesmo limite.
export function validarResposta(entrada) {
  const texto = (typeof entrada?.texto === 'string' ? entrada.texto : '').trim()
  const erros = {}
  if (!texto) erros.texto = 'Escreva a resposta.'
  else if ([...texto].length > 2000) erros.texto = 'Use no máximo 2000 caracteres.'
  return { dados: { texto }, erros: ouNulo(erros) }
}

// Algo que chegou ao ITT, de alguém já cadastrado ou de um contato novo.
export function validarEntrada(entrada, hoje) {
  const erros = {}
  const nova = entrada?.pessoa_id ? null : {
    nome: texto(entrada?.nome), email: texto(entrada?.email).toLowerCase() || null, telefone: texto(entrada?.telefone) || null,
  }
  const dados = {
    envio: entrada?.envio, assunto: entrada?.assunto, canal: entrada?.canal, recebida_em: entrada?.recebida_em, conteudo: texto(entrada?.conteudo),
    pessoa_id: nova ? null : Number(entrada.pessoa_id), nova, responsavel: entrada?.responsavel || null, prazo: entrada?.prazo,
  }
  if (!ENVIO.test(dados.envio ?? '')) erros.envio = 'Envio sem identificação.'
  if (!ASSUNTOS.includes(dados.assunto)) erros.assunto = 'Escolha o assunto.'
  if (!CANAIS_ENTRADA.includes(dados.canal)) erros.canal = 'Escolha por onde chegou.'
  if (!dataValida(dados.recebida_em)) erros.recebida_em = 'Informe quando chegou.'
  else if (dados.recebida_em > hoje) erros.recebida_em = 'A data não pode ser no futuro.'
  if (!dados.conteudo) erros.conteudo = 'Copie ou resuma o que a pessoa escreveu ou disse.'
  else if ([...dados.conteudo].length > 4000) erros.conteudo = 'Use no máximo 4000 caracteres.'
  if (nova) {
    if (!nova.nome) erros.nome = 'Informe o nome do contato.'
    else if ([...nova.nome].length > 120) erros.nome = 'Use no máximo 120 caracteres.'
    if (nova.email && (nova.email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nova.email))) erros.email = 'Confira o e-mail: falta o @ ou o domínio.'
    if (nova.telefone && nova.telefone.length > 30) erros.telefone = 'Use no máximo 30 caracteres.'
  } else if (!Number.isInteger(dados.pessoa_id) || dados.pessoa_id < 1) erros.pessoa_id = 'Escolha a pessoa.'
  if (dados.responsavel !== null && typeof dados.responsavel !== 'string') erros.responsavel = 'Escolha alguém da lista.'
  if (!dataValida(dados.prazo)) erros.prazo = 'Informe até quando.'
  else if (dados.prazo < hoje) erros.prazo = 'Escolha hoje ou uma data futura.'
  return { dados, erros: ouNulo(erros) }
}

// Só contas do ITT podem ser cadastradas. Quem já estava cadastrado com outro domínio continua valendo.
export const DOMINIO = 'institutotadao-itt.org.br'

export function validarUsuario(entrada, novo) {
  const erros = {}
  const dados = { email: texto(entrada?.email).toLowerCase(), nome: texto(entrada?.nome), perfil: entrada?.perfil, ativo: entrada?.ativo !== false }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email) || dados.email.length > 200) erros.email = 'Confira o e-mail: falta o @ ou o domínio.'
  else if (novo && dados.email.split('@')[1] !== DOMINIO) erros.email = `Use um e-mail do ITT, terminado em @${DOMINIO}.`
  if (!dados.nome) erros.nome = 'Informe o nome.'
  else if ([...dados.nome].length > 120) erros.nome = 'Use no máximo 120 caracteres.'
  if (!PERFIS.includes(dados.perfil)) erros.perfil = 'Escolha o perfil.'
  return { dados, erros: ouNulo(erros) }
}

// Dois dias úteis adiante, o prazo sugerido para responder uma entrada. Não considera feriados.
export function diasUteis(hoje, n) {
  const d = new Date(`${hoje}T00:00:00Z`)
  while (n > 0) {
    d.setUTCDate(d.getUTCDate() + 1)
    if (d.getUTCDay() % 6) n--
  }
  return d.toISOString().slice(0, 10)
}
