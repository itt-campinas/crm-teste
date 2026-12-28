-- Perfis de acesso. O primeiro usuário real vira administrador.
alter table usuarios add column perfil varchar(20) not null default 'Equipe'
  check (perfil in ('Equipe', 'Captação', 'Administrador'));
update usuarios set perfil = 'Administrador' where email not like '%@example.com';

create table empresas (
  id           integer generated always as identity primary key,
  nome         varchar(120) not null check (btrim(nome) <> ''),
  cnpj         varchar(18),
  papeis       text[] not null default '{}',
  situacao     varchar(20),
  segmento     varchar(60),
  responsavel  varchar(200) references usuarios on update cascade,
  origem       varchar(30),
  email        varchar(200),
  telefone     varchar(30),
  link         varchar(500),
  observacoes  varchar(2000),
  versao       integer not null default 1,
  criado_em    timestamptz not null default now(),
  alterado_em  timestamptz not null default now()
);

-- Pessoas: vários papéis, e "não informado" passa a ser diferente de "não".
alter table pessoas add column papeis text[] not null default '{}';
update pessoas set papeis = array[papel];
alter table pessoas
  drop column papel,
  alter column situacao drop not null,
  alter column situacao drop default,
  alter column pode_contatar drop not null,
  alter column pode_contatar drop default,
  add column cpf              varchar(14),
  add column origem           varchar(30),
  add column segmento         varchar(30),
  add column empresa_id       integer references empresas,
  add column contato_itt_id   integer references pessoas,
  add column responsavel      varchar(200) references usuarios on update cascade,
  add column situacao_em      date,
  add column link             varchar(500);

create table projetos (
  id               integer generated always as identity primary key,
  nome             varchar(160) not null check (btrim(nome) <> ''),
  tipo             varchar(30),
  situacao         varchar(20),
  responsavel_id   integer references pessoas,
  patrocinador_id  integer references empresas,
  inicio           date,
  termino          date,
  orcamento        numeric(12,2),
  ods              text[] not null default '{}',
  objetivo         varchar(2000),
  publico          varchar(2000),
  voluntarios      varchar(500),
  observacoes      varchar(2000),
  versao           integer not null default 1,
  criado_em        timestamptz not null default now(),
  alterado_em      timestamptz not null default now()
);

create table eventos (
  id             integer generated always as identity primary key,
  nome           varchar(160) not null check (btrim(nome) <> ''),
  tipo           varchar(30),
  data           date,
  local          varchar(200),
  situacao       varchar(20),
  projeto_id     integer references projetos,
  participantes  varchar(4000),
  resultado      varchar(4000),
  versao         integer not null default 1,
  criado_em      timestamptz not null default now(),
  alterado_em    timestamptz not null default now()
);

create table doacoes (
  id              integer generated always as identity primary key,
  recebida_em     date not null,
  tipo            varchar(30) not null,
  pessoa_id       integer references pessoas,
  empresa_id      integer references empresas,
  valor           numeric(12,2) check (valor > 0),
  periodicidade   varchar(20),
  agradecida      boolean,
  agradecida_por  varchar(120),
  projeto_id      integer references projetos,
  evento_id       integer references eventos,
  descricao       varchar(2000),
  comprovante     varchar(500),
  versao          integer not null default 1,
  criado_em       timestamptz not null default now(),
  alterado_em     timestamptz not null default now(),
  check (pessoa_id is not null or empresa_id is not null)
);

create table documentos (
  id           integer generated always as identity primary key,
  nome         varchar(200) not null check (btrim(nome) <> ''),
  tipo         varchar(30),
  data         date,
  situacao     varchar(20),
  link         varchar(500),
  pessoa_id    integer references pessoas,
  empresa_id   integer references empresas,
  projeto_id   integer references projetos,
  evento_id    integer references eventos,
  observacoes  varchar(2000),
  versao       integer not null default 1,
  criado_em    timestamptz not null default now(),
  alterado_em  timestamptz not null default now()
);

-- O que chega ao ITT, como chegou. Cada entrada já nasce com a tarefa de respondê-la.
create table entradas (
  id           integer generated always as identity primary key,
  envio        uuid not null unique,
  recebida_em  date not null,
  canal        varchar(20) not null check (canal in ('WhatsApp', 'Telefone', 'E-mail', 'Presencial', 'Outro')),
  conteudo     varchar(4000) not null check (btrim(conteudo) <> ''),
  pessoa_id    integer not null references pessoas on delete cascade,
  autor        varchar(200) not null,
  criado_em    timestamptz not null default now()
);
-- Conversas: a empresa que a pessoa representava, o resultado e a entrada que deu origem.
alter table interacoes
  add column empresa_id integer references empresas,
  add column entrada_id integer references entradas on delete cascade,
  add column resultado  varchar(300);
create index interacoes_empresa on interacoes (empresa_id);
alter table tarefas add column entrada_id integer references entradas on delete cascade;
create index tarefas_entrada on tarefas (entrada_id);

-- O histórico passa a cobrir todos os cadastros.
alter table historico rename column pessoa_id to registro_id;
alter table historico alter column registro_id drop not null;
alter table historico add column entidade varchar(20) not null default 'pessoas';
drop index historico_pessoa;
create index historico_registro on historico (entidade, registro_id, id desc);

-- Exemplos fictícios
insert into empresas (nome, papeis, situacao, segmento, email) values
  ('Padaria Exemplo', '{Patrocinadora}', 'Ativo', 'Alimentação', 'padaria@example.com'),
  ('Escola Exemplo',  '{Parceira}', 'Em prospecção', 'Educação', null);
insert into projetos (nome, tipo, situacao, ods, patrocinador_id) values
  ('Curso de Robótica Exemplo', 'Monitoria', 'Em andamento', '{ODS 4 Educação}', (select id from empresas where nome = 'Padaria Exemplo'));
insert into eventos (nome, tipo, data, situacao, projeto_id) values
  ('Visita ao laboratório Exemplo', 'Demonstração', '2026-12-10', 'Realizado', (select id from projetos where nome = 'Curso de Robótica Exemplo'));
insert into doacoes (recebida_em, tipo, pessoa_id, valor, periodicidade, agradecida)
  select '2026-12-15', 'Financeira', id, 150, 'Avulsa', false from pessoas where nome = 'Bruno Exemplo';
insert into documentos (nome, tipo, data, situacao, empresa_id)
  select 'Proposta de patrocínio Exemplo', 'Proposta', '2026-12-12', 'Enviado', id from empresas where nome = 'Padaria Exemplo';
