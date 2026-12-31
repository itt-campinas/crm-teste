// Descrição dos cadastros. A tela, a validação e o servidor usam esta mesma lista:
// para criar um campo, basta incluí-lo aqui e na migração do banco.
import { dataValida } from './dominio.js'

const ORIGENS = ['Evento ITT', 'Indicação', 'Instagram', 'Facebook', 'LinkedIn', 'Escola', 'Cartaz', 'Busca na internet', 'Formulário web', 'Importado', 'Outro']
const RELACIONAMENTO = ['Em prospecção', 'Ativo', 'Inativo', 'Encerrado']

// tipo: texto, longo, email, telefone, link, cpf, cnpj, data, dia (do mês), valor, opcao, opcoes, simnao, usuario (alguém da equipe) ou ref (ligação com outro cadastro).
// lista: aparece na listagem. filtro: vira filtro. restrito: só Captação e Administrador veem.
export const ENTIDADES = {
  pessoas: {
    titulo: 'Pessoas', um: 'pessoa', varios: 'pessoas', nova: 'Nova pessoa', ordem: 'lower(nome), id',
    calculados: [{ nome: 'ultimo_contato', rotulo: 'Último contato', tipo: 'data', lista: true }],
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', limite: 120, obrigatorio: true, lista: true, largo: true },
      { nome: 'papeis', rotulo: 'Papéis', tipo: 'opcoes', opcoes: ['Lead', 'Doador', 'Voluntário', 'Associado', 'Diretoria'], lista: true, filtro: true },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'opcao', opcoes: RELACIONAMENTO, lista: true, filtro: true },
      { nome: 'situacao_em', rotulo: 'Situação desde', tipo: 'data' },
      { nome: 'email', rotulo: 'E-mail', tipo: 'email', limite: 200, lista: true },
      { nome: 'telefone', rotulo: 'Telefone', tipo: 'telefone', limite: 30, lista: true },
      { nome: 'cpf', rotulo: 'CPF', tipo: 'cpf', restrito: true },
      { nome: 'pode_contatar', rotulo: 'Autorizou contato?', tipo: 'simnao', lista: true, filtro: true },
      { nome: 'origem', rotulo: 'Origem', tipo: 'opcao', opcoes: ORIGENS },
      { nome: 'segmento', rotulo: 'Segmento', tipo: 'opcao', opcoes: ['Tech', 'ESG', 'Fundo de impacto', 'Poder público', 'Imprensa', 'Profissional liberal', 'Outro'] },
      { nome: 'empresa_id', rotulo: 'Empresa', tipo: 'ref', para: 'empresas' },
      { nome: 'responsavel', rotulo: 'Responsável pelo relacionamento', tipo: 'usuario' },
      { nome: 'contato_itt_id', rotulo: 'Contato no ITT', tipo: 'ref', para: 'pessoas' },
      { nome: 'mensal_valor', rotulo: 'Doação mensal combinada (R$)', tipo: 'valor', restrito: true },
      { nome: 'mensal_dia', rotulo: 'Dia do mês em que doa', tipo: 'dia' },
      { nome: 'mensal_desde', rotulo: 'Doa todo mês desde', tipo: 'data' },
      { nome: 'link', rotulo: 'LinkedIn ou site', tipo: 'link', limite: 500 },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'longo', limite: 2000 },
    ],
    // O dia e o início andam juntos: sem eles, não há como saber se a doação mensal falhou.
    conferir: (d) => ({
      ...((d.mensal_desde || d.mensal_valor) && !d.mensal_dia && { mensal_dia: 'Informe o dia, ou apague os outros campos da doação mensal.' }),
      ...(d.mensal_dia && !d.mensal_desde && { mensal_desde: 'Informe desde quando a pessoa doa todo mês.' }),
    }),
  },
  empresas: {
    titulo: 'Empresas', um: 'empresa', varios: 'empresas', nova: 'Nova empresa', ordem: 'lower(nome), id',
    calculados: [{ nome: 'ultimo_contato', rotulo: 'Último contato', tipo: 'data', lista: true }],
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', limite: 120, obrigatorio: true, lista: true, largo: true },
      { nome: 'papeis', rotulo: 'Papéis', tipo: 'opcoes', opcoes: ['Patrocinadora', 'Parceira', 'Fornecedora', 'Contato institucional'], lista: true, filtro: true },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'opcao', opcoes: RELACIONAMENTO, lista: true, filtro: true },
      { nome: 'segmento', rotulo: 'Segmento', tipo: 'texto', limite: 60, lista: true },
      { nome: 'email', rotulo: 'E-mail', tipo: 'email', limite: 200, lista: true },
      { nome: 'telefone', rotulo: 'Telefone', tipo: 'telefone', limite: 30, lista: true },
      { nome: 'responsavel', rotulo: 'Responsável pelo relacionamento', tipo: 'usuario' },
      { nome: 'cnpj', rotulo: 'CNPJ', tipo: 'cnpj' },
      { nome: 'origem', rotulo: 'Origem', tipo: 'opcao', opcoes: ORIGENS },
      { nome: 'link', rotulo: 'Site ou LinkedIn', tipo: 'link', limite: 500 },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'longo', limite: 2000 },
    ],
  },
  doacoes: {
    titulo: 'Doações', um: 'doação', varios: 'doações', nova: 'Nova doação', ordem: 'recebida_em DESC, id DESC',
    campos: [
      { nome: 'recebida_em', rotulo: 'Recebida em', tipo: 'data', obrigatorio: true, passado: true, lista: true },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'opcao', opcoes: ['Financeira', 'Material', 'Serviço / mentoria', 'Equipamento'], obrigatorio: true, lista: true, filtro: true },
      { nome: 'pessoa_id', rotulo: 'Doador (pessoa)', tipo: 'ref', para: 'pessoas', lista: true },
      { nome: 'empresa_id', rotulo: 'Doador (empresa)', tipo: 'ref', para: 'empresas', lista: true },
      { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'valor', restrito: true, lista: true, soma: true },
      { nome: 'periodicidade', rotulo: 'Periodicidade', tipo: 'opcao', opcoes: ['Avulsa', 'Recorrente'] },
      { nome: 'agradecida', rotulo: 'Agradecida?', tipo: 'simnao', lista: true, filtro: true },
      { nome: 'agradecida_por', rotulo: 'Quem agradeceu', tipo: 'texto', limite: 120 },
      { nome: 'projeto_id', rotulo: 'Projeto', tipo: 'ref', para: 'projetos' },
      { nome: 'evento_id', rotulo: 'Evento', tipo: 'ref', para: 'eventos' },
      { nome: 'comprovante', rotulo: 'Comprovante (link)', tipo: 'link', limite: 500 },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'longo', limite: 2000 },
    ],
    conferir: (d) => (d.pessoa_id || d.empresa_id ? {} : { pessoa_id: 'Escolha a pessoa ou a empresa que doou.' }),
  },
  projetos: {
    titulo: 'Projetos', um: 'projeto', varios: 'projetos', nova: 'Novo projeto', ordem: 'lower(nome), id',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', limite: 160, obrigatorio: true, lista: true, largo: true },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'opcao', opcoes: ['Monitoria', 'Desenvolvimento', 'Evento', 'Material didático'], lista: true, filtro: true },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'opcao', opcoes: ['Em planejamento', 'Em andamento', 'Suspenso', 'Concluído', 'Cancelado'], lista: true, filtro: true },
      { nome: 'responsavel_id', rotulo: 'Responsável', tipo: 'ref', para: 'pessoas', lista: true },
      { nome: 'patrocinador_id', rotulo: 'Patrocinador', tipo: 'ref', para: 'empresas' },
      { nome: 'inicio', rotulo: 'Início', tipo: 'data', lista: true },
      { nome: 'termino', rotulo: 'Previsão de término', tipo: 'data', lista: true },
      { nome: 'orcamento', rotulo: 'Orçamento previsto (R$)', tipo: 'valor' },
      { nome: 'voluntarios', rotulo: 'Voluntários', tipo: 'texto', limite: 500 },
      { nome: 'ods', rotulo: 'ODS relacionados', tipo: 'opcoes', opcoes: ['ODS 4 Educação', 'ODS 8 Trabalho', 'ODS 10 Redução de desigualdades', 'ODS 17 Parcerias', 'Outro'] },
      { nome: 'objetivo', rotulo: 'Objetivo', tipo: 'longo', limite: 2000 },
      { nome: 'publico', rotulo: 'Público-alvo', tipo: 'longo', limite: 2000 },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'longo', limite: 2000 },
    ],
    conferir: (d) => (d.inicio && d.termino && d.termino < d.inicio ? { termino: 'O término não pode ser antes do início.' } : {}),
  },
  eventos: {
    titulo: 'Eventos', um: 'evento', varios: 'eventos', nova: 'Novo evento', ordem: 'data DESC NULLS LAST, id DESC',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', limite: 160, obrigatorio: true, lista: true, largo: true },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'opcao', opcoes: ['Inauguração', 'Palestra', 'Demonstração', 'Reunião', 'Captação', 'Outro'], lista: true, filtro: true },
      { nome: 'data', rotulo: 'Data', tipo: 'data', lista: true },
      { nome: 'local', rotulo: 'Local', tipo: 'texto', limite: 200, lista: true },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'opcao', opcoes: ['Planejado', 'Confirmado', 'Realizado', 'Cancelado'], lista: true, filtro: true },
      { nome: 'projeto_id', rotulo: 'Projeto', tipo: 'ref', para: 'projetos' },
      { nome: 'participantes', rotulo: 'Participantes e convidados', tipo: 'longo', limite: 4000 },
      { nome: 'resultado', rotulo: 'Relatório ou resultado', tipo: 'longo', limite: 4000 },
    ],
  },
  documentos: {
    titulo: 'Documentos', um: 'documento', varios: 'documentos', nova: 'Novo documento', ordem: 'data DESC NULLS LAST, id DESC',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'texto', limite: 200, obrigatorio: true, lista: true, largo: true },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'opcao', opcoes: ['Contrato', 'Proposta', 'Relatório', 'Recibo', 'Termo de doação', 'Outro'], lista: true, filtro: true },
      { nome: 'data', rotulo: 'Data', tipo: 'data', lista: true },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'opcao', opcoes: ['Rascunho', 'Enviado', 'Assinado', 'Arquivado'], lista: true, filtro: true },
      { nome: 'link', rotulo: 'Link no Google Drive', tipo: 'link', limite: 500, largo: true },
      { nome: 'pessoa_id', rotulo: 'Pessoa', tipo: 'ref', para: 'pessoas', lista: true },
      { nome: 'empresa_id', rotulo: 'Empresa', tipo: 'ref', para: 'empresas', lista: true },
      { nome: 'projeto_id', rotulo: 'Projeto', tipo: 'ref', para: 'projetos' },
      { nome: 'evento_id', rotulo: 'Evento', tipo: 'ref', para: 'eventos' },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'longo', limite: 2000 },
    ],
  },
}

// Dígitos verificadores de CPF e CNPJ. O CNPJ pode ter letras; o cálculo usa o código do caractere menos 48.
function digitosConferem(codigo, pesoMaximo) {
  const base = codigo.length - 2
  let feito = codigo.slice(0, base)
  for (let i = 0; i < 2; i++) {
    let peso = 2
    let soma = 0
    for (const c of [...feito].reverse()) {
      soma += (c.charCodeAt(0) - 48) * peso
      peso = peso === pesoMaximo ? 2 : peso + 1
    }
    const resto = soma % 11
    feito += resto < 2 ? '0' : String(11 - resto)
  }
  return feito === codigo && !/^(.)\1+$/.test(codigo)
}

export function normalizarCpf(valor) {
  const n = valor.replace(/\D/g, '')
  return n.length === 11 && digitosConferem(n, 99) ? n.replace(/(...)(...)(...)(..)/, '$1.$2.$3-$4') : null
}

export function normalizarCnpj(valor) {
  const n = valor.toUpperCase().replace(/[^0-9A-Z]/g, '')
  return /^[0-9A-Z]{12}\d\d$/.test(n) && digitosConferem(n, 9) ? n.replace(/(..)(...)(...)(....)(..)/, '$1.$2.$3/$4-$5') : null
}

// Aceita 1234.56, "1.234,56", "R$ 1.234" e "1234,5".
export function lerValor(valor) {
  if (typeof valor === 'number') return valor
  let t = valor.replace(/R\$|\s/g, '')
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replaceAll('.', '')
  t = t.replace(',', '.')
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN
}

function lerCampo(c, bruto, hoje) {
  if (c.tipo === 'opcoes') {
    const lista = [...new Set(Array.isArray(bruto) ? bruto : [])]
    return lista.every((v) => c.opcoes.includes(v)) ? [c.opcoes.filter((o) => lista.includes(o))] : [[], 'Escolha só opções da lista.']
  }
  if (c.tipo === 'simnao') return [bruto === true || bruto === 'sim' ? true : bruto === false || bruto === 'nao' ? false : null]
  const vazio = bruto === null || bruto === undefined || (typeof bruto === 'string' && !bruto.trim())
  if (vazio) return [null, c.obrigatorio ? `Informe: ${c.rotulo.toLowerCase()}.` : undefined]
  if (c.tipo === 'ref') {
    const id = Number(bruto)
    return Number.isInteger(id) && id > 0 ? [id] : [null, 'Escolha um item da lista.']
  }
  if (c.tipo === 'dia') {
    const n = Number(bruto)
    return Number.isInteger(n) && n >= 1 && n <= 31 ? [n] : [null, 'Escreva um dia de 1 a 31.']
  }
  if (c.tipo === 'valor') {
    const n = ['number', 'string'].includes(typeof bruto) ? lerValor(bruto) : NaN
    return n > 0 && n < 1e9 ? [Math.round(n * 100) / 100] : [null, 'Escreva um valor maior que zero, como 150,00.']
  }
  if (typeof bruto !== 'string') return [null, 'Valor inválido.']
  const v = bruto.trim()
  if (c.tipo === 'data') {
    if (!dataValida(v)) return [null, 'Confira a data.']
    return c.passado && v > hoje ? [null, 'A data não pode ser no futuro.'] : [v]
  }
  if (c.tipo === 'opcao') return c.opcoes.includes(v) ? [v] : [null, 'Escolha uma opção da lista.']
  if (c.tipo === 'usuario') return v.length <= 200 ? [v] : [null, 'Escolha alguém da equipe.']
  if (c.tipo === 'cpf') return normalizarCpf(v) ? [normalizarCpf(v)] : [null, 'Confira o CPF: os números não fecham.']
  if (c.tipo === 'cnpj') return normalizarCnpj(v) ? [normalizarCnpj(v)] : [null, 'Confira o CNPJ: os números não fecham.']
  if ([...v].length > c.limite) return [null, `Use no máximo ${c.limite} caracteres.`]
  if (c.tipo === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return [null, 'Confira o e-mail: falta o @ ou o domínio.']
  if (c.tipo === 'link' && !/^https?:\/\/[^\s]+$/i.test(v)) return [null, 'O link deve começar com https://']
  return [v]
}

export function validarFicha(entidade, entrada, hoje) {
  const { campos, conferir } = ENTIDADES[entidade]
  const dados = {}
  const erros = {}
  for (const c of campos) {
    const [valor, erro] = lerCampo(c, entrada?.[c.nome], hoje)
    dados[c.nome] = valor
    if (erro) erros[c.nome] = erro
  }
  if (!Object.keys(erros).length && conferir) Object.assign(erros, conferir(dados))
  return { dados, erros: Object.keys(erros).length ? erros : null }
}
