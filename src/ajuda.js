import { $, dados, el } from './comum.js'

// Uma explicação por tela, com o ícone que também aparece no menu.
// Os ícones são desenhos simples, de 24 por 24, feitos só de linhas.
const AJUDA = {
  fila: {
    titulo: 'Minha fila',
    icone: '<path d="M10 6h11M10 12h11M10 18h11"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
    textos: [
      'É a tela de trabalho do dia e a primeira que abre. Mostra as tarefas em aberto, separadas em Sem dono, Vencidas, Para hoje e Próximas, cada uma com o que fazer. Em “Responder mensagem”, o campo “De” é quem escreveu ao ITT, seguido do assunto e da mensagem. Nas outras, “Falar com” é a pessoa a procurar. “Responsável” é quem, no ITT, cuida da tarefa.',
      'Comece o dia por ela: fale com a pessoa e clique em “Registrar conversa”, marcando a tarefa como concluída. Se não der para fazer, use “Adiar ou transferir”, que pede o motivo e o guarda no histórico. Dá para ver só as suas tarefas ou as de toda a equipe.',
      'Numa mensagem que chegou, “Responder por e-mail” mostra o texto completo e envia a sua resposta em nome do instituto. O CRM registra a conversa e conclui a tarefa. Se a pessoa replicar, a mensagem vai para o e-mail de contato do ITT, e não para o CRM: registre-a como uma nova entrada.',
      'O grupo Sem dono aparece para todos: use “Pegar para mim” para assumir a tarefa, ou “Atribuir” para passá-la a alguém. O que passa a noite sem dono é avisado por e-mail aos administradores; os cadastros a completar aparecem ali só como um total.',
      'As tarefas de completar cadastro vêm da carga do Airtable e nascem sem dono. Pegue só as que pretende resolver nos próximos dias, porque a tarefa que você pega deixa de estar disponível para os outros. Corrija a ficha e clique em “Concluir”, dizendo o que foi feito ou que o dado não foi localizado. Como ninguém falou com a pessoa, a data do último contato não muda. Se falou, use “Registrar conversa”.',
    ],
  },
  entradas: {
    titulo: 'Entradas',
    icone: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5.5 5h13L21 13v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z"/>',
    textos: [
      'Guarda o que chega ao ITT: um pedido de informação, uma oferta de doação, alguém que quer ser voluntário. Quando algo chegar, clique em “Nova entrada” e anote quem é, por onde veio, o assunto e o que disse. Se a pessoa ainda não tem ficha, ela é criada ali mesmo.',
      'O CRM abre sozinho a tarefa de responder, com prazo sugerido de dois dias úteis desde a chegada. Se você não souber quem deve responder, deixe sem dono: ela aparece para todos em Minha fila. A entrada passa a “Respondida” quando essa tarefa é concluída. O que chega pelos formulários do site entra sozinho, sem ninguém digitar, e a pessoa recebe um e-mail com o número de protocolo e o prazo de dois dias úteis. O resto é registrado à mão.',
      'Rede social não é porta de entrada: a quem escreve por lá, indique o Fale com o ITT. Se for algo valioso demais para arriscar, como uma oferta de patrocínio, registre você mesmo, com “Outro” em “Por onde chegou”.',
    ],
  },
  pessoas: {
    titulo: 'Pessoas',
    icone: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.2.8 3.5 2.8 3.5 5.5"/>',
    textos: [
      'É o cadastro central: leads, doadores, voluntários, associados e diretores. A mesma pessoa pode ter vários papéis, então nunca crie uma segunda ficha para quem virou doador.',
      'Além dos dados de contato, a ficha reúne tarefas abertas, conversas, doações e histórico de mudanças. Antes de ligar ou escrever, abra a ficha: ela mostra o que já foi conversado e se a pessoa autorizou o contato. O filtro “Último contato” mostra com quem o ITT não fala há mais de seis meses.',
      'Para quem doa todo mês, preencha o valor, o dia e desde quando. Se a doação não for registrada até cinco dias depois da data, o CRM cria uma tarefa para alguém conferir. Quando a pessoa parar de doar, apague esses campos.',
    ],
  },
  empresas: {
    titulo: 'Empresas',
    icone: '<path d="M4 21V4a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v17M15 9h4a1 1 0 0 1 1 1v11M2.5 21h19"/><path d="M8 7h3M8 11h3M8 15h3"/>',
    textos: [
      'Guarda as organizações com que o ITT se relaciona: patrocinadoras, parceiras, fornecedoras e contatos institucionais. As conversas são sempre com pessoas, por isso cadastre o contato em Pessoas e ligue-o à empresa. Assim, a data do último contato da empresa se atualiza sozinha.',
    ],
  },
  doacoes: {
    titulo: 'Doações',
    icone: '<path d="M12 20.5 4.2 12.7a4.8 4.8 0 0 1 6.8-6.8l1 1 1-1a4.8 4.8 0 0 1 6.8 6.8z"/>',
    textos: [
      'Registra cada doação, em dinheiro, material, serviço ou equipamento, sempre ligada a quem doou. Cadastre assim que ela chegar: o CRM cria sozinho a tarefa de agradecer, que vai para quem cuida dessa pessoa ou, se não houver ninguém, fica sem dono. Concluí-la já marca a doação como agradecida. Doações com mais de 30 dias não geram essa tarefa.',
      'Para ver quem ainda falta agradecer, use o filtro “Agradecida?”. A lista soma os valores do que estiver filtrado, mas só os perfis Captação e Administrador os veem.',
    ],
  },
  projetos: {
    titulo: 'Projetos',
    icone: '<path d="M3 7a1 1 0 0 1 1-1h5l2 2.5h9a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    textos: [
      'Reúne os projetos do ITT, com responsável, patrocinador, datas, orçamento, objetivo e situação. Não serve para controlar as tarefas do projeto, e sim para dar uma visão geral e mostrar quais doações, eventos e documentos pertencem a cada um. Atualize quando a situação mudar.',
    ],
  },
  eventos: {
    titulo: 'Eventos',
    icone: '<rect x="3" y="5" width="18" height="16" rx="1.5"/><path d="M3 10h18M8 2.5V7M16 2.5V7"/>',
    textos: [
      'Guarda palestras, inaugurações, reuniões e ações de captação, com data, local, participantes e resultado. Cadastre no planejamento e volte depois para anotar o que o evento rendeu. Os contatos feitos ali vão para Pessoas, com a origem “Evento ITT”.',
    ],
  },
  documentos: {
    titulo: 'Documentos',
    icone: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h7"/>',
    textos: [
      'É um índice, não um depósito: o arquivo continua no Google Drive, e aqui ficam o link, o tipo, a data e a situação (rascunho, enviado, assinado ou arquivado). Cada documento pode ser ligado a uma pessoa, empresa, projeto ou evento. Um termo de parceria, por exemplo, fica ligado à ficha da empresa parceira, e ninguém precisa procurá-lo no Drive.',
    ],
  },
  usuarios: {
    titulo: 'Usuários',
    soAdministrador: true,
    icone: '<circle cx="8" cy="15.5" r="4.5"/><path d="m11.3 12.2 8.2-8.2M16 7.5l3 3M13.5 10l2 2"/>',
    textos: [
      'Só o administrador vê esta aba. Ela define quem entra no CRM e com qual perfil: Equipe não vê CPF nem valores doados, Captação vê tudo, e Administrador também exclui fichas e cuida dos usuários. Só aceita novos cadastros com e-mail do ITT.',
      'Quando alguém sair, desmarque “Pode entrar no CRM”. As tarefas abertas dessa pessoa ficam sem dono, para alguém assumir, e o histórico é preservado.',
    ],
  },
  base: {
    titulo: 'Dados e cópia',
    soAdministrador: true,
    icone: '<ellipse cx="12" cy="5.5" rx="8" ry="2.8"/><path d="M4 5.5v13c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8v-13M4 12c0 1.5 3.6 2.8 8 2.8s8-1.3 8-2.8"/>',
    textos: [
      'Só o administrador vê esta aba. “Baixar cópia dos dados” gera uma planilha com tudo o que está no CRM, uma aba para cada cadastro, que abre no Excel ou no Google Planilhas. É uma segurança a mais, além das cópias diárias da Netlify. Como contém CPF, guarde-a na pasta restrita do Drive.',
      'A carga dos dados do Airtable também é feita aqui, uma única vez. Ela apaga os exemplos fictícios e, se houver qualquer problema no arquivo, não grava nada. Junto com os dados, cria as tarefas, sem dono, para completar as fichas em que falta algo.',
    ],
  },
  registrar: {
    titulo: 'Botão “Registrar conversa”',
    icone: '<path d="M20 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3v4l5-4h8a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z"/><path d="M12 7.5v6M9 10.5h6"/>',
    textos: [
      'Use depois de qualquer contato: com quem foi, por onde, o que foi dito e se ficou algo pendente. Se ficou, diga o quê, quem fará e até quando, e isso vira uma tarefa na fila. O CRM depende desse hábito: conversa que não é registrada não gera tarefa nem aviso.',
    ],
  },
}

function icone(desenho) {
  const caixa = el('span', undefined, { className: 'icone' })
  caixa.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${desenho}</svg>`
  return caixa
}

function abrirAjuda() {
  const atual = document.querySelector('#barra [aria-current=page]')?.id.replace('ir-', '')
  const partes = Object.entries(AJUDA).filter(([, a]) => !a.soAdministrador || dados.perfil === 'Administrador')
  $('ajuda-lista').replaceChildren(...partes.map(([nome, a]) => {
    // O mesmo "name" faz o navegador fechar uma explicação ao abrir outra.
    const d = el('details', undefined, { open: nome === atual })
    d.setAttribute('name', 'ajuda')
    const s = el('summary')
    s.append(icone(a.icone), el('span', a.titulo))
    d.append(s, ...a.textos.map((t) => el('p', t)))
    return d
  }))
  $('ajuda').showModal()
  const aberta = $('ajuda-lista').querySelector('[open]')
  aberta?.scrollIntoView({ block: 'nearest' })
  aberta?.querySelector('summary').focus({ focusVisible: false })
}

export function montarAjuda() {
  for (const [nome, a] of Object.entries(AJUDA)) $(nome === 'registrar' ? nome : `ir-${nome}`).prepend(icone(a.icone))
  $('abrir-ajuda').prepend(icone('<circle cx="12" cy="12" r="9"/><path d="M9.3 9.3a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.3-2.7 4M12 17.2v.1"/>'))
  $('abrir-ajuda').addEventListener('click', abrirAjuda)
  $('ajuda-fechar').addEventListener('click', () => $('ajuda').close())
}
