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

## Publicação

Cada envio ao ramo `main` publica uma nova versão. Mudanças no banco entram como um novo arquivo numerado em `migrations/`; os já publicados não devem ser editados.

Testes: `DATABASE_URL=postgres://… npm test`, com um banco vazio (as tabelas são recriadas).
