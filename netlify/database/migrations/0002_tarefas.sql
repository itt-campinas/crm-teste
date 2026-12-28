-- Equipe. Quem entra pela primeira vez é incluído automaticamente.
create table usuarios (
  email  varchar(200) primary key,
  nome   varchar(120) not null,
  ativo  boolean not null default true
);

-- O que foi conversado. "envio" identifica cada formulário enviado:
-- repetir o mesmo envio não duplica o registro.
create table interacoes (
  id         integer generated always as identity primary key,
  envio      uuid not null unique,
  pessoa_id  integer not null references pessoas on delete cascade,
  data       date not null,
  canal      varchar(20) not null check (canal in ('WhatsApp', 'Telefone', 'E-mail', 'Presencial', 'Outro')),
  resumo     varchar(2000) not null check (btrim(resumo) <> ''),
  autor      varchar(200) not null,
  criado_em  timestamptz not null default now()
);
create index interacoes_pessoa on interacoes (pessoa_id, data desc, id desc);

create table tarefas (
  id              integer generated always as identity primary key,
  pessoa_id       integer not null references pessoas on delete cascade,
  origem_id       integer references interacoes,
  conclusao_id    integer references interacoes,
  fila            varchar(30) not null
                  check (fila in ('Responder entradas', 'Agradecer', 'Primeiro contato', 'Retorno aguardado', 'Completar cadastro')),
  descricao       varchar(300) not null check (btrim(descricao) <> ''),
  responsavel     varchar(200) not null references usuarios on update cascade,
  prazo_original  date not null,
  prazo           date not null,
  situacao        varchar(20) not null default 'Aberta'
                  check (situacao in ('Aberta', 'Aguardando', 'Concluída', 'Cancelada')),
  motivo          varchar(500),
  versao          integer not null default 1,
  criado_em       timestamptz not null default now(),
  alterado_em     timestamptz not null default now(),
  check (situacao not in ('Aguardando', 'Cancelada') or btrim(motivo) <> ''),
  check ((situacao = 'Concluída') = (conclusao_id is not null))
);
create index tarefas_abertas on tarefas (prazo) where situacao in ('Aberta', 'Aguardando');
create index tarefas_pessoa on tarefas (pessoa_id);

-- O histórico passa a cobrir também as tarefas.
alter table historico drop constraint historico_acao_check;
alter table historico
  add column tarefa_id integer,
  add column assunto   varchar(300),
  add column motivo    varchar(500),
  add constraint historico_acao_check check (acao in ('criou', 'alterou', 'excluiu', 'concluiu', 'cancelou'));

-- Exemplos fictícios
insert into usuarios (email, nome) values
  ('marta@example.com', 'Marta (fictícia)'),
  ('nilo@example.com',  'Nilo (fictício)');

insert into tarefas (pessoa_id, fila, descricao, responsavel, prazo_original, prazo)
select p.id, t.fila, t.descricao, t.responsavel, hoje.d + t.dias, hoje.d + t.dias
  from (values
    ('Ana Exemplo',   'Primeiro contato',   'Contar como funciona o curso de Python',        'marta@example.com', -3),
    ('Bruno Exemplo', 'Agradecer',          'Agradecer a doação e perguntar se quer recibo', 'nilo@example.com',   0),
    ('Carla Exemplo', 'Retorno aguardado',  'Confirmar se ela vem à visita ao laboratório',  'marta@example.com',  2),
    ('Davi Exemplo',  'Completar cadastro', 'Conseguir um e-mail ou telefone',               'nilo@example.com',  20)
  ) as t (nome, fila, descricao, responsavel, dias)
  cross join (select (now() at time zone 'America/Sao_Paulo')::date as d) as hoje
  join pessoas p on p.nome = t.nome;
