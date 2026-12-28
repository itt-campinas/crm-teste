-- O assunto diz do que se trata a entrada e, na fase 2, servirá para distribuir por regra.
alter table entradas
  add column assunto varchar(20) not null default 'Outro'
    check (assunto in ('Doação', 'Voluntariado', 'Cursos', 'Parceria', 'Informação', 'Outro')),
  drop constraint entradas_canal_check,
  add constraint entradas_canal_check check (canal in ('WhatsApp', 'Telefone', 'E-mail', 'Instagram', 'Site', 'Presencial', 'Outro'));
-- Entradas novas precisam dizer o assunto.
alter table entradas alter column assunto drop default;
alter table interacoes
  drop constraint interacoes_canal_check,
  add constraint interacoes_canal_check check (canal in ('WhatsApp', 'Telefone', 'E-mail', 'Instagram', 'Presencial', 'Outro'));
