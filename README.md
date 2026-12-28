# Cadastro do ITT (teste)

Aplicativo experimental de relacionamento do Instituto Tadao Takahashi. **Só contém dados fictícios.**

| Parte | Onde |
|---|---|
| Telas | `public/` e `src/` |
| Regras dos campos | `src/dominio.js`, usado pela tela e pelo servidor |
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
- Quem salva uma tela desatualizada recebe um aviso, em vez de apagar o trabalho de outra pessoa.

## Padrão das listagens

Toda listagem do aplicativo, atual ou nova, segue o mesmo padrão:

- **Zebrado:** linhas alternadas em cinza-claro (`--zebra` em `public/estilo.css`), sem linha separadora.
- **Linhas por página:** 5, 10, 20 ou 50, com a escolha lembrada no navegador.
- **Páginas:** números, setas e salto de 5 páginas, acima e abaixo da lista.

Use `paginador()`, de `src/paginas.js`, em vez de refazer o controle.

## Publicação

Cada envio ao ramo `main` publica uma nova versão. Mudanças no banco entram como um novo arquivo numerado em `migrations/`; os já publicados não devem ser editados.

Testes: `DATABASE_URL=postgres://… npm test`, com um banco vazio (as tabelas são recriadas).
