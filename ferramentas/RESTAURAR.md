# Restaurar o CRM do ITT a partir da planilha

**Versão 1.1, de 31/12/2026 às 19h.**

Este roteiro foi escrito para uma IA que nunca viu este projeto e vai ajudar uma pessoa sem conhecimento técnico. Ele basta sozinho.

## O que é

O CRM do Instituto Tadao Takahashi (ITT) guarda contatos, doações, conversas e tarefas. O aplicativo e o banco de dados (Postgres) ficam na Netlify. O código fica no GitHub, em `itt-campinas/crm-teste`.

No CRM, em **Mais > Dados e cópia**, o administrador baixa uma planilha, `CRM-do-ITT-copia-AAAA-MM-DD.xlsx`, com tudo o que está no banco. As cópias ficam na pasta restrita do Google Drive do ITT. O programa `ferramentas/restaurar.js` faz o caminho de volta: apaga o que está no banco e grava o que está na planilha.

O CRM não tem um botão para isso de propósito. Um arquivo velho apagaria dados novos com um clique.

## Regras para a IA

1. **Nunca peça para ver o endereço do banco.** Ele contém a senha. A pessoa o copia do painel da Netlify e o cola direto no programa, que não o mostra na tela.
2. **Nunca peça para ver a planilha.** Ela tem CPF e telefones de pessoas reais. O programa a lê no computador da pessoa. Você só precisa das mensagens que ele mostra.
3. **Ensaie antes, sempre.** Só passe à restauração depois de um ensaio sem erros, com os números confirmados pela pessoa.
4. **Peça a autorização** do administrador do CRM antes de usar `--substituir`.
5. **Um passo por vez**, em linguagem simples. Espere a pessoa contar o que apareceu.
6. **Se algo falhar, pare.** O programa grava tudo ou nada: em caso de erro, o banco continua como estava. Não edite a planilha nem o banco à mão para contornar o erro.

## Antes: é mesmo o caso?

| O que aconteceu | O que fazer |
|---|---|
| O site quebrou depois de uma publicação, mas os dados estão certos | Na Netlify, em Deploys, publicar de novo a versão anterior. Não restaurar nada |
| Dados apagados ou estragados, e a Netlify funciona | Na Netlify, em Data & Storage > Database > Backups, usar **Restore**. É mais simples e mais recente que a planilha |
| O Restore não existe, falhou ou não tem a data necessária | Este roteiro |
| O projeto na Netlify foi perdido | Este roteiro, começando por "Se a Netlify foi perdida" |

Avise a pessoa: tudo o que foi feito no CRM depois da data da planilha se perde.

## Passo a passo

**1. Guardar o estado atual.** Se o CRM ainda abrir, baixar uma cópia nova em Mais > Dados e cópia. Pedir à equipe que não use o CRM até o fim.

**2. Instalar o Node.js.** Baixar a versão LTS em https://nodejs.org e instalar com as opções sugeridas. Precisa ser a versão 22 ou mais nova. Para conferir, abrir o Terminal (no Windows, o PowerShell) e digitar:

```
node --version
```

**3. Baixar o código.** Em https://github.com/itt-campinas/crm-teste, botão **Code > Download ZIP**, e extrair. A pasta certa é a que contém `package.json` e a subpasta `ferramentas`; no Windows, ela costuma ficar dentro de outra com o mesmo nome. Se o repositório estiver fechado, é preciso entrar no GitHub com uma conta que tenha acesso.

**4. Preparar.** Copiar a planilha para dentro da pasta extraída, com o nome `copia.xlsx`. No Windows, ligar antes Exibir > Mostrar > Extensões de nomes de arquivos, para ela não virar `copia.xlsx.xlsx`. Abrir o Terminal nessa pasta (no Windows, botão direito na pasta > Abrir no Terminal) e digitar:

```
npm install
```

Se o PowerShell recusar com "a execução de scripts foi desabilitada", usar `npm.cmd install`.

**5. Copiar o endereço do banco.** No painel da Netlify, no projeto do CRM, em Database, copiar a *connection string* do ramo de produção. Ela começa com `postgres://` ou `postgresql://`. Não colar em conversa, e-mail ou documento.

**6. Ensaiar.**

```
node ferramentas/restaurar.js copia.xlsx
```

O programa pede o endereço. A pessoa cola (nada aparece na tela) e tecla Enter. O fim esperado é:

```
Ensaio concluído e conferido. Nada foi mudado.
```

Antes dessa linha, uma tabela mostra quantos registros há no banco e quantos há na planilha, e a soma das doações. **Pergunte à pessoa se os números da planilha fazem sentido.** Diferenças pequenas são o movimento depois da cópia. Uma coluna quase vazia indica a planilha errada ou o banco errado.

**7. Restaurar**, com a autorização do administrador:

```
node ferramentas/restaurar.js copia.xlsx --substituir
```

O programa pede o endereço outra vez: copiá-lo de novo da Netlify. O fim esperado é `Restaurado e conferido campo por campo.`

Se a conexão cair antes dessa linha, rodar de novo o ensaio (passo 6). Se os números do banco já forem iguais aos da planilha, com um registro a mais no histórico, a restauração foi feita. Se não forem, repetir o passo 7: com o CRM parado, repetir não causa dano.

**8. Conferir no CRM.** Entrar, abrir Pessoas, Doações e Minha fila, e comparar algumas fichas com a planilha. No histórico fica o registro "Dados restaurados da planilha". Em Mais > Usuários, conferir quem está ativo: uma cópia antiga pode trazer de volta alguém que já saiu.

**9. Limpar.** Apagar deste computador a planilha e a pasta do código, e esvaziar a lixeira. Copiar outro texto qualquer, para o endereço do banco sair da área de transferência. Avisar a equipe de que pode voltar a usar o CRM.

## Mensagens de erro

| Mensagem | O que significa |
|---|---|
| Isto não é o endereço de um banco Postgres | Foi colado outro texto. Copiar de novo da Netlify |
| Este arquivo não é uma planilha .xlsx, ou está incompleto | Arquivo errado ou download interrompido. Baixar de novo do Drive |
| ENOENT: no such file or directory | O nome ou o lugar da planilha está errado. Ela precisa estar na pasta do código, com o nome `copia.xlsx` |
| Falta a aba … | A planilha foi alterada. Usar o arquivo original |
| o banco não tem a coluna … | O banco está numa versão mais antiga que a planilha. Publicar a versão atual do código na Netlify e tentar de novo |
| Atenção: a planilha não tem a coluna … | Só um aviso. A planilha é anterior a essa coluna, que fica com o valor padrão |
| valor inesperado, ou texto cortado | Uma célula foi alterada. Usar o arquivo original |
| ENOTFOUND, ECONNREFUSED ou timeout | Sem ligação com o banco. Conferir a internet e o endereço, ou tentar de outra rede |
| password authentication failed | O endereço mudou. Copiar de novo da Netlify |

## Se a Netlify foi perdida

Esta parte ainda não foi ensaiada.

1. Criar um projeto na Netlify ligado ao repositório `itt-campinas/crm-teste`. A primeira publicação cria o banco e as tabelas, com exemplos fictícios.
2. Ativar o Identity, com cadastro só por convite.
3. Criar as variáveis `EMAIL_USUARIO` e `EMAIL_SENHA` (senha de app do Gmail), usadas nos avisos.
4. Seguir os passos 2 a 7. Os exemplos são apagados.
5. Convidar primeiro o administrador, pelo painel da Netlify, em Identity, com o mesmo e-mail que está na aba `usuarios`. Só então ele consegue entrar e fazer a conferência do passo 8.
6. Os formulários do site gravam no endereço antigo do CRM. No repositório `itt-campinas/site-piloto`, trocar `DESTINO`, em `formulario.js`, pelo endereço novo.
7. Convidar os demais da mesma forma. A lista e os perfis estão na aba `usuarios`, mas as senhas não: ficavam só no login da Netlify. O administrador aproveita para rever quem deve continuar. Quem não for convidado não entra.

O programa também funciona com outro banco Postgres vazio, e cria as tabelas (ensaiado na versão 16). Serve para consultar os dados mesmo sem o aplicativo.

## Se o programa não existir mais, ou não funcionar

Os dados continuam recuperáveis. A planilha se explica assim:

- **Uma aba por tabela**, com o mesmo nome dela. A exceção é a aba `conversas`, que é a tabela `interacoes`. A primeira linha traz o nome das colunas.
- **Colunas terminadas em `_nome`** são só para leitura, ao lado do número da ficha ligada (`pessoa_id` e `pessoa_nome`). Não existem no banco.
- **Sim e Não** são verdadeiro e falso. **Listas** vêm separadas por "; ". Célula vazia é nulo, exceto nas listas, em que é uma lista vazia.
- **Datas** estão como texto, `AAAA-MM-DD`. A coluna `mudancas`, do histórico, é JSON.
- **Ordem de gravação**, por causa das ligações: usuarios, empresas, pessoas, projetos, eventos, doacoes, documentos, entradas, interacoes, tarefas, historico. Em `pessoas`, `contato_itt_id` aponta para a própria tabela.
- **Os números das fichas (`id`) precisam ser mantidos.** Depois, a numeração automática continua a partir do maior número já usado, contando também os que só aparecem em `historico` (`registro_id` e `tarefa_id`). Senão, uma ficha nova herda o histórico de uma excluída.
- **A estrutura das tabelas** está em `netlify/database/migrations/`, em arquivos numerados.
- Grave tudo numa única transação e, antes de confirmar, compare o banco com a planilha, campo por campo.
