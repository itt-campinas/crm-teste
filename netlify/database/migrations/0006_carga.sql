-- Código do registro no Airtable: liga cada ficha à sua origem e impede carregar duas vezes.
alter table pessoas  add column codigo_origem varchar(20) unique;
alter table empresas add column codigo_origem varchar(20) unique;
alter table projetos add column codigo_origem varchar(20) unique;
alter table doacoes  add column codigo_origem varchar(20) unique;
