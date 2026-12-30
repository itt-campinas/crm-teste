-- Completar um cadastro não é falar com a pessoa: essa tarefa pode ser concluída sem conversa,
-- desde que se diga o que foi feito. Nas outras filas, concluir continua exigindo a conversa.
alter table tarefas
  drop constraint tarefas_check1,
  add constraint tarefas_conclusao check (conclusao_id is null or situacao = 'Concluída'),
  add constraint tarefas_concluida check (
    situacao <> 'Concluída' or conclusao_id is not null
    or (fila = 'Completar cadastro' and coalesce(btrim(motivo), '') <> ''));
