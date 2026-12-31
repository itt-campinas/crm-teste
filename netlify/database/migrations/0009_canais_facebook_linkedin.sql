-- Facebook e LinkedIn passam a ser canais, tanto do que chega quanto das conversas.
alter table entradas
  drop constraint entradas_canal_check,
  add constraint entradas_canal_check check (canal in ('WhatsApp', 'Telefone', 'E-mail', 'Instagram', 'Facebook', 'LinkedIn', 'Site', 'Presencial', 'Outro'));
alter table interacoes
  drop constraint interacoes_canal_check,
  add constraint interacoes_canal_check check (canal in ('WhatsApp', 'Telefone', 'E-mail', 'Instagram', 'Facebook', 'LinkedIn', 'Presencial', 'Outro'));
