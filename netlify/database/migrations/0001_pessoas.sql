create table pessoas (
  id             integer generated always as identity primary key,
  nome           varchar(120) not null check (btrim(nome) <> ''),
  email          varchar(200),
  telefone       varchar(30),
  papel          varchar(20) not null default 'Lead'
                 check (papel in ('Lead', 'Doador', 'Voluntário', 'Associado', 'Diretoria')),
  situacao       varchar(20) not null default 'Em prospecção'
                 check (situacao in ('Em prospecção', 'Ativo', 'Inativo', 'Encerrado')),
  pode_contatar  boolean not null default true,
  observacoes    varchar(2000),
  versao         integer not null default 1,
  criado_em      timestamptz not null default now(),
  alterado_em    timestamptz not null default now()
);

-- Registro de quem fez o quê. Não referencia pessoas por chave estrangeira
-- para que o histórico sobreviva à exclusão da ficha.
create table historico (
  id         integer generated always as identity primary key,
  pessoa_id  integer not null,
  acao       varchar(10) not null check (acao in ('criou', 'alterou', 'excluiu')),
  usuario    varchar(200) not null,
  mudancas   jsonb not null,
  em         timestamptz not null default now()
);
create index historico_pessoa on historico (pessoa_id, id desc);

insert into pessoas (nome, email, telefone, papel, situacao, pode_contatar, observacoes) values
  ('Ana Exemplo',   'ana@example.com',   '(19) 5555-0101', 'Lead',       'Em prospecção', true,  'Dado fictício. Perguntou sobre o curso de Python.'),
  ('Bruno Exemplo', 'bruno@example.com', '(19) 5555-0102', 'Doador',     'Ativo',         true,  'Dado fictício.'),
  ('Carla Exemplo', 'carla@example.com', null,             'Lead',       'Em prospecção', true,  'Dado fictício. Conhecida em um evento.'),
  ('Davi Exemplo',  null,                null,             'Doador',     'Inativo',       false, 'Dado fictício. Sem e-mail nem telefone.'),
  ('Elisa Exemplo', 'elisa@example.com', '(19) 5555-0105', 'Voluntário', 'Ativo',         true,  'Dado fictício.');
