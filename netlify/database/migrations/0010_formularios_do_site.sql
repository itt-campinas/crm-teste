-- Quando saiu o e-mail automático que confirma o recebimento, com o protocolo. Vazio: não saiu, ou a entrada não veio do site.
alter table entradas add column confirmada_em timestamptz;
create index entradas_confirmadas on entradas (confirmada_em) where confirmada_em is not null;
