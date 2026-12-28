-- Uma tarefa pode ficar sem dono, até alguém pegá-la ou o coordenador atribuí-la.
alter table tarefas alter column responsavel drop not null;

-- Tarefas criadas pelo próprio CRM: agradecer uma doação e perguntar pela doação mensal que não chegou.
alter table tarefas
  add column doacao_id integer references doacoes on delete cascade,
  add column mensal_de date,
  drop constraint tarefas_fila_check,
  add constraint tarefas_fila_check
    check (fila in ('Responder entradas', 'Agradecer', 'Primeiro contato', 'Retorno aguardado', 'Completar cadastro', 'Doação mensal'));
create unique index tarefas_agradecer on tarefas (doacao_id);
create unique index tarefas_mensal on tarefas (pessoa_id, mensal_de);

-- Doação mensal combinada com a pessoa. Sem dia, não há compromisso.
alter table pessoas
  add column mensal_valor numeric(12,2) check (mensal_valor > 0),
  add column mensal_dia   smallint check (mensal_dia between 1 and 31),
  add column mensal_desde date;
