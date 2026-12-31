// Os formulários do site que viram entrada. As inscrições em cursos ficam de fora de propósito: seguem no Google Forms.
// Cada campo: nome enviado pelo site, rótulo que aparece na entrada e, se for o caso, 1 para obrigatório.
// Campo que não está aqui é ignorado. Campo novo no site precisa ser incluído aqui.
const ASSUNTO_DO_CONTATO = { Cursos: 'Cursos', 'Doações': 'Doação', 'Contas e transparência': 'Informação', 'Visita à sede': 'Informação', Imprensa: 'Informação' }
export const SO_NOTICIAS = 'Notícias dos projetos'

export const FORMULARIOS = {
  contato: {
    assunto: (r) => ASSUNTO_DO_CONTATO[r.assunto] ?? 'Outro',
    campos: [['mensagem', '', 1], ['assunto', 'Assunto escolhido', 1]],
  },
  voluntario: {
    assunto: () => 'Voluntariado',
    campos: [['areas', 'Quer ser voluntário em', 1], ['experiencia', 'Profissão e experiência', 1], ['tempo', 'Tempo por semana', 1], ['dias', 'Dias e períodos'],
      ['forma', 'Como prefere participar', 1], ['maior', 'Tem 18 anos ou mais', 1], ['cidade', 'Cidade e estado', 1], ['linkedin', 'LinkedIn']],
  },
  padrinho: {
    assunto: () => 'Doação',
    campos: [['jovens', 'Quer apadrinhar, em número de jovens', 1], ['inicio', 'Quando quer começar', 1], ['contato', 'Melhor forma de contato', 1], ['cidade', 'Cidade e estado', 1], ['mensagem', 'Dúvidas ou comentários']],
  },
  parceiro: {
    assunto: () => 'Parceria',
    campos: [['empresa', 'Empresa', 1], ['cargo', 'Cargo', 1], ['apoio', 'Forma de apoio', 1], ['projeto', 'Projeto de interesse'], ['mensagem', 'Ideia'], ['site', 'Site da empresa'], ['cidade', 'Cidade e estado', 1]],
  },
  doador: {
    assunto: () => 'Doação',
    campos: [['pedido', 'Quer receber', 1], ['valor', 'Valor da doação mensal'], ['doacao', 'Data e valor da doação feita'], ['contato', 'Por onde prefere receber', 1]],
  },
}

// O que a pessoa respondeu em "Como conheceu o ITT?" vira a origem na ficha.
export const COMO_CONHECEU = {
  Instagram: 'Instagram', Facebook: 'Facebook', LinkedIn: 'LinkedIn', Escola: 'Escola', Cartaz: 'Cartaz', 'Busca na internet': 'Busca na internet',
  'Indicação de amigo ou parente': 'Indicação', 'Indicação de um mentor do ITT': 'Indicação', Outro: 'Outro',
}
