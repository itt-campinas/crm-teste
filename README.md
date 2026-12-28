# CRM do ITT (teste)

Aplicativo de relacionamento do Instituto Tadao Takahashi. Este repositório **nunca** contém dados reais.

| Parte | Onde |
|---|---|
| Telas | `public/` e `src/` |
| Cadastros e seus campos | `src/entidades.js`, usado pela tela e pelo servidor |
| Regras das conversas, tarefas, entradas e usuários | `src/dominio.js` |
| Servidor | `netlify/functions/` e `netlify/lib/` |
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
- As tarefas automáticas vão para o responsável pelo relacionamento; sem ele, ficam sem dono.
- Toda entrada nova tem um assunto (`ASSUNTOS`, em `src/dominio.js`) e já cria a tarefa de respondê-la. A situação da entrada vem dessa tarefa.
- A data do último contato vem das conversas; ninguém a digita.
- Quem salva uma tela desatualizada recebe um aviso, em vez de apagar o trabalho de outra pessoa.

## Cópia e carga

- **Dados e cópia**, em Mais, só aparece para o administrador.
- **Baixar cópia dos dados** (`netlify/lib/copia.js`) gera um `.xlsx` com uma aba por tabela, com CPF e valores. Cada cópia baixada fica no histórico. Tabela nova precisa entrar em `TABELAS`, e um teste avisa se for esquecida.
- **A carga do Airtable** (`netlify/lib/carga.js`) é feita uma única vez. Apaga os exemplos, confere quantidades e soma das doações, e grava tudo ou nada.
- A faixa de ambiente de teste e a nota nos e-mails somem sozinhas depois da carga.
- A Netlify também copia o banco todos os dias. Para recuperar: Data & Storage, Database, Backups, Restore.

### Restaurar a partir da planilha

É o último recurso, para quando o Restore não resolve. O CRM não tem esse botão de propósito: um arquivo velho apagaria dados novos com um clique. O programa fica em `ferramentas/` e não faz parte do aplicativo publicado.

```
npm install
DATABASE_URL="endereço do banco" node ferramentas/restaurar.js copia.xlsx
DATABASE_URL="endereço do banco" node ferramentas/restaurar.js copia.xlsx --substituir
```

A primeira forma ensaia, confere tudo e não muda nada. A segunda **apaga o que está no banco** e grava a planilha, ou não muda nada se algo falhar. Num Postgres vazio, cria também as tabelas. O endereço do banco aparece no painel da Netlify, em Database; é um segredo, e não vai para conversa nem para arquivo.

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

## Publicação

Cada envio ao ramo `main` publica uma nova versão. Mudanças no banco entram como um novo arquivo numerado em `migrations/`; os já publicados não devem ser editados.

Testes: `DATABASE_URL=postgres://… npm test`, com um banco vazio (as tabelas são recriadas).

`testes/jornadas.test.js` segue cada tipo de chegada até a resolução em uma, duas ou três interações e compara o CRM, a cada passo, com um modelo escrito à parte. O `npm test` percorre uma amostra; `JORNADAS=todas npm test` percorre todas as combinações, o que leva alguns minutos. Regra nova que mude o caminho de uma tarefa entra primeiro no modelo.
