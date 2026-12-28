-- Dia do último aviso enviado: evita repetir e permite tentar de novo quando falha.
ALTER TABLE usuarios ADD COLUMN ultimo_aviso date;
