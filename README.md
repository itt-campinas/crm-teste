# Cadastro do ITT (teste)

Aplicativo experimental de relacionamento do Instituto Tadao Takahashi. **Só contém dados fictícios.**

| Parte | Onde |
|---|---|
| Telas | `public/` e `src/` |
| Regras dos campos | `src/dominio.js`, usado pela tela e pelo servidor |
| Servidor | `netlify/functions/api.js` e `netlify/lib/` |
| Banco (Postgres da Netlify) | `netlify/database/migrations/` |
| Login | Netlify Identity, só por convite |

## Regras

- Registrar uma conversa, concluir tarefas e combinar o próximo passo é uma operação só: ou grava tudo, ou não grava nada.
- Cada registro leva uma identificação. Repetir o mesmo envio não duplica a conversa.
- Quem registra precisa dizer se ficou algo pendente.
- O prazo original de uma tarefa nunca muda. Adiar, transferir ou cancelar exige motivo e fica no histórico.
- Quem salva uma tela desatualizada recebe um aviso, em vez de apagar o trabalho de outra pessoa.

## Publicação

Cada envio ao ramo `main` publica uma nova versão. Mudanças no banco entram como um novo arquivo numerado em `migrations/`; os já publicados não devem ser editados.

Testes: `DATABASE_URL=postgres://… npm test`, com um banco vazio (as tabelas são recriadas).
