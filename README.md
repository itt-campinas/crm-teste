# CRM do ITT (teste)

**Versão 1.4, de 31/12/2026 às 19h.**

Aplicativo de relacionamento do Instituto Tadao Takahashi. Este repositório **nunca** contém dados reais.

| Parte | Onde |
|---|---|
| Telas | `public/` e `src/` |
| Cadastros e seus campos | `src/entidades.js`, usado pela tela e pelo servidor |
| Regras das conversas, tarefas, entradas e usuários | `src/dominio.js` |
| Servidor | `netlify/functions/` e `netlify/lib/` |
| Formulários do site | `netlify/lib/formularios.js` (campos) e `netlify/lib/site.js` (o que acontece com eles). As páginas ficam no repositório `site-piloto` |
| Banco (Postgres da Netlify) | `netlify/database/migrations/` |
| Envio de e-mail | Gmail, com `EMAIL_USUARIO` e `EMAIL_SENHA` (senha de app) nas variáveis da Netlify |
| Login | Netlify Identity, só por convite |

## Regras

- Registrar uma conversa, concluir tarefas e combinar o próximo passo é uma operação só: ou grava tudo, ou não grava nada.
- Cada registro leva uma identificação. Repetir o mesmo envio não duplica a conversa.
- Quem registra precisa dizer se ficou algo pendente.
- O prazo original de uma tarefa nunca muda. Adiar, transferir ou cancelar exige motivo e fica no histórico.
- O aviso por e-mail leva só as tarefas de quem o recebe. Sai às 8h, se houver tarefa vencida ou para hoje, ou quando a pessoa pede. Se falhar, a fila não muda, e há nova tentativa às 8h20 e às 8h40.
- Uma tarefa pode ficar sem dono. Todos a veem, qualquer um pode pegá-la, e o que passa a noite assim vai no aviso da manhã dos administradores.
- Doação nova cria a tarefa de agradecer (`netlify/lib/automaticas.js`). Concluir a tarefa marca a doação, e marcar a doação encerra a tarefa. Doação com mais de 30 dias não gera tarefa.
- Doação mensal combinada (dia e início, na ficha da pessoa) que não aparece em 5 dias cria uma tarefa por vencimento. Registrar a doação encerra a tarefa.
- Nenhuma tarefa aberta fica com quem saiu: desativar o usuário deixa as tarefas dele sem dono. Corrigir o doador move a tarefa de agradecer; desmarcar “agradecida” a reabre.
- Antes dos avisos das 8h, a `ronda` procura o que ficou solto: tarefas de inativos, doações mensais sem registro e doações recentes sem agradecimento.
- No aviso aos administradores, as tarefas sem dono da fila “Completar cadastro” viram uma linha com o total. É de propósito: são muitas e esconderiam o que espera resposta.
- As tarefas automáticas vão para o responsável pelo relacionamento; sem ele, ficam sem dono.
- Os cinco formulários do site (contato, voluntário, padrinho, parceiro e doador) viram entrada na hora, com a tarefa de responder em dois dias úteis. A pessoa recebe um e-mail com o protocolo, que é o número da entrada (`protocolo()`, em `src/dominio.js`). A inscrição em cursos fica no Google Forms, de propósito: é um processo de seleção, ainda não mapeado.
- Quem já tem ficha não a tem alterada pelo formulário, porque qualquer um pode digitar o e-mail de outra pessoa. O nome e o celular informados ficam no texto da entrada. O parceiro também não cria a empresa: alguém confere antes.
- Quem pede só notícias fica registrado, mas não ocupa a fila: a tarefa já nasce encerrada.
- “Responder por e-mail” envia, registra a conversa e conclui a tarefa. Se o envio falhar, nada é gravado. A réplica da pessoa vai para o e-mail de contato, e não para o CRM, até a caixa ser integrada.
- Rede social não é porta de entrada (`CANAIS_ENTRADA`), mas é canal de conversa (`CANAIS`) e origem da ficha.
- Toda entrada nova tem um assunto (`ASSUNTOS`, em `src/dominio.js`) e já cria a tarefa de respondê-la. A situação da entrada vem dessa tarefa.
- Concluir uma tarefa exige registrar a conversa. A exceção é a fila “Completar cadastro” (`SEM_CONVERSA`, em `src/dominio.js`): basta dizer o que foi feito, e o último contato não muda.
- A data do último contato vem das conversas; ninguém a digita.
- Quem salva uma tela desatualizada recebe um aviso, em vez de apagar o trabalho de outra pessoa.

## Segurança

- A API aceita 120 pedidos por minuto de cada endereço (`rateLimit`, em `netlify/functions/api.js`). O que passar disso recebe o erro 429.
- **O voluntário digital, a IA da fase 2, não pode ser ligado sem as proteções dele.** A lista, com o motivo de cada uma, está em “Segurança”, no documento do projeto. Ela não fica aqui porque este repositório é público.
- `/site/entrada` é a única porta aberta ao público. Só grava, não lê nem informa se a pessoa já tem ficha. Aceita 5 envios por minuto de cada endereço, só a partir do site (`ORIGENS`), e no máximo 200 entradas e 40 e-mails por hora (`LIMITES`, em `netlify/lib/site.js`). Acima disso, os e-mails param primeiro, e as entradas continuam.
- Robôs simples caem numa armadilha: um campo invisível e um tempo mínimo de 3 segundos. É de propósito que não haja um serviço de verificação externo: seria mais um fornecedor. Se o spam passar, é o próximo passo.
- O e-mail automático não repete nada do que a pessoa digitou. Senão, serviria para mandar propaganda a terceiros em nome do ITT.
- Todo dado vai para o banco como parâmetro, nunca dentro do comando SQL. `testes/site.test.js` tenta ataques em cada campo a cada `npm test`.
- Senhas e chaves ficam só nas variáveis da Netlify, nunca no código.

## Cópia e carga

- **Dados e cópia**, em Mais, só aparece para o administrador.
- **Baixar cópia dos dados** (`netlify/lib/copia.js`) gera um `.xlsx` com uma aba por tabela, com CPF e valores. Cada cópia baixada fica no histórico. Tabela nova precisa entrar em `TABELAS`, e um teste avisa se for esquecida.
- **A carga do Airtable** (`netlify/lib/carga.js`) é feita uma única vez. Apaga os exemplos, confere quantidades e soma das doações, e grava tudo ou nada.
- O arquivo da carga traz também `tarefas`: `{ pessoa, descricao, dias }`, no máximo uma por pessoa. Elas nascem sem dono, na fila “Completar cadastro”, com o prazo contado do dia da carga. A lista é obrigatória, mesmo vazia, porque a carga não se repete.
- A faixa de ambiente de teste e a nota nos e-mails somem sozinhas depois da carga.
- A Netlify também copia o banco todos os dias. Para recuperar: Data & Storage, Database, Backups, Restore.

### Restaurar a partir da planilha

É o último recurso, para quando o Restore não resolve. O CRM não tem esse botão de propósito: um arquivo velho apagaria dados novos com um clique. O programa fica em `ferramentas/` e não faz parte do aplicativo publicado.

**Passo a passo, para uma pessoa ou para qualquer IA: [`ferramentas/RESTAURAR.md`](ferramentas/RESTAURAR.md).** Por padrão, o programa só ensaia. Para gravar, é preciso acrescentar `--substituir`.

A planilha traz os usuários e os perfis, mas não as senhas, que ficam só no login da Netlify. `testes/restaurar.test.js` faz o caminho inteiro a cada `npm test`: apaga tudo, restaura e compara.

## Perfis

| Perfil | O que pode |
|---|---|
| Equipe | Vê e altera tudo, menos o CPF e os valores doados. Pode preenchê-los se estiverem vazios |
| Captação | Vê e altera tudo |
| Administrador | O mesmo, e ainda exclui fichas, cuida dos usuários e baixa a cópia dos dados |

O corte é feito no servidor (`netlify/lib/cadastros.js`): o dado restrito não chega à tela de quem não pode vê-lo. Para restringir outro campo, marque-o com `restrito: true` em `src/entidades.js`. Só entra quem está em Usuários, ativo, e só contas `@institutotadao-itt.org.br` podem ser cadastradas (`DOMINIO`, em `src/dominio.js`).

## Padrão das listagens

Toda listagem do aplicativo, atual ou nova, segue o mesmo padrão:

- **Zebrado:** linhas alternadas em cinza-claro (`--zebra` em `public/estilo.css`), sem linha separadora.
- **Linhas por página:** 5, 10, 20 ou 50, com a escolha lembrada no navegador.
- **Páginas:** números, setas e salto de 5 páginas, acima e abaixo da lista.

Use `montarLista()`, de `src/lista.js`, que já traz busca, filtros, zebrado e páginas.

## Mensagens

O resultado de cada operação aparece no alto da tela, numa caixa colorida que fica até a próxima ação. Use `avisar(texto, tipo)`, de `src/comum.js`; dentro de uma janela, `mensagem(alvo, texto, tipo)`.

| Tipo | Cor | Quando |
|---|---|---|
| `certo` | Verde | A operação deu certo |
| `atencao` | Amarela | Falta uma providência, ou outra pessoa mudou a ficha antes |
| `erro` | Vermelha | A operação não aconteceu |

## Ajuda

O botão Ajuda abre a explicação da tela atual. Os textos e os ícones, que também aparecem no menu, ficam em `src/ajuda.js`. Quem cria ou muda uma tela atualiza a explicação dela.

## Novo campo

Inclua-o em `src/entidades.js` e numa nova migração. A tela, a validação, a busca e o histórico passam a tratá-lo.

## Mudou uma coisa, confira as outras

Uma mudança só está pronta quando tudo o que a espelha mudou junto, no mesmo envio. Vale para pessoas e para qualquer IA.

| Se mudar | Acompanha sozinho | Um teste acusa se for esquecido | Precisa ser revisto |
|---|---|---|---|
| Coluna de uma tabela | A cópia e a restauração, que leem as colunas do banco | Tipo de dado que a planilha não sabe levar e trazer | Ajuda da tela, este LEIA-ME, documento do projeto |
| Tabela | | Falta na cópia, na restauração, no ensaio ou no `RESTAURAR.md` | A lista de tabelas do documento do projeto |
| Regra ou caminho de uma tarefa | | Diferença entre o CRM e o modelo de `testes/jornadas.test.js` | Ajuda da tela, Regras deste LEIA-ME, documento do projeto e, se for lição de método, o guia |
| Campo ou opção de um formulário do site | | Resposta de “Como conheceu” sem origem na ficha | `formulario-*.html`, no `site-piloto`, e `netlify/lib/formularios.js`, juntos |
| Endereço do site ou do CRM | | | `ORIGENS`, em `netlify/lib/site.js`, e `DESTINO`, em `formulario.js`, no `site-piloto` |
| Lista de opções, como assunto e canal | As telas e os filtros | Opção que o banco não aceita | A migração que a libera |
| Tela ou texto da tela | | | Ajuda da tela e, se for citada, o `RESTAURAR.md` |
| Comando ou mensagem da restauração | | | `RESTAURAR.md` |
| Este LEIA-ME, o `RESTAURAR.md`, o documento do projeto ou o guia | | | A cópia em PDF no Drive do ITT |
| Limitação nova ou resolvida | | | "O que o CRM não faz, e por quê", no documento do projeto |

Antes de publicar, procure no repositório e nos documentos o nome do que mudou. No pedido de integração, diga o que foi revisto.

## Onde ficam os documentos

Nenhum documento fica em um lugar só. Edita-se a versão oficial, e a cópia em PDF, com o mesmo nome, é trocada ao fim de cada sessão de trabalho em que ela mudar.

Todo documento traz no alto a **versão, a data e a hora**. Quem muda o documento muda esse rótulo. Se o rótulo da cópia for igual ao da oficial, as duas estão sincronizadas; se for diferente, vale a oficial. Correção ou acréscimo pequeno muda o número depois do ponto; mudança grande, o primeiro.

| Documento | Versão oficial | Cópia |
|---|---|---|
| LEIA-ME e `RESTAURAR.md` | Este repositório | Drive do ITT, pasta do CRM |
| Documento do projeto e guia dos voluntários | Claude | Drive do ITT, pasta do CRM |

## Publicação

Cada envio ao ramo `main` publica uma nova versão. Mudanças no banco entram como um novo arquivo numerado em `migrations/`; os já publicados não devem ser editados.

Testes: `DATABASE_URL=postgres://… npm test`, com um banco vazio (as tabelas são recriadas).

`testes/jornadas.test.js` segue cada tipo de chegada até a resolução em uma, duas ou três interações e compara o CRM, a cada passo, com um modelo escrito à parte. O `npm test` percorre uma amostra; `JORNADAS=todas npm test` percorre todas as combinações, o que leva alguns minutos. Regra nova que mude o caminho de uma tarefa entra primeiro no modelo.
