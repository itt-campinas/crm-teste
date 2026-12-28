# Cadastro do ITT (teste)

Aplicativo experimental de cadastro de pessoas do Instituto Tadao Takahashi. **Só contém dados fictícios.**

| Parte | Onde |
|---|---|
| Tela | `public/` e `src/app.js` |
| Regras dos campos | `src/dominio.js` |
| Servidor | `netlify/functions/pessoas.js` e `netlify/lib/pessoas.js` |
| Banco (Postgres da Netlify) | `netlify/database/migrations/` |
| Login | Netlify Identity, só por convite |

Cada envio ao ramo `main` publica uma nova versão. Mudanças no banco entram como um novo arquivo numerado em `migrations/`; os já publicados não devem ser editados.

Testes: `DATABASE_URL=postgres://… npm test`, com um banco vazio (as tabelas são recriadas).
