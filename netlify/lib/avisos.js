import nodemailer from 'nodemailer'
import { hojeAqui } from '../../src/dominio.js'
import { json } from './comum.js'

const dataBR = (iso) => iso.split('-').reverse().join('/')

// Envia pelo Gmail. A conta e a senha de app ficam nas variáveis da Netlify, nunca no código.
export async function enviarPeloGmail(mensagem) {
  const { EMAIL_USUARIO: user, EMAIL_SENHA: senha } = process.env
  if (!user || !senha) throw Object.assign(new Error('conta de envio ausente'), { semConta: true })
  await nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass: senha.replace(/\s/g, '') },
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 8000,
  }).sendMail({ from: { name: 'CRM do ITT (teste)', address: user }, ...mensagem })
}

export function montar(tarefas, hoje, endereco) {
  const grupos = [
    ['VENCIDAS', tarefas.filter((t) => t.prazo < hoje)],
    ['PARA HOJE', tarefas.filter((t) => t.prazo === hoje)],
    ['PRÓXIMAS', tarefas.filter((t) => t.prazo > hoje)],
  ].filter(([, lista]) => lista.length)
  const total = `${tarefas.length} ${tarefas.length === 1 ? 'tarefa aberta' : 'tarefas abertas'}`
  return {
    subject: `CRM do ITT: ${total}`,
    text: [
      `Você tem ${total}.`,
      ...grupos.map(([titulo, lista]) =>
        [titulo, ...lista.map((t) => `- ${t.nome}: ${t.descricao} (até ${dataBR(t.prazo)})`)].join('\n')),
      `Para registrar a conversa ou adiar, abra a sua fila:\n${endereco}`,
      'Ambiente de teste, com pessoas fictícias.',
    ].join('\n\n'),
  }
}

// O aviso vai só para quem pediu, com as próprias tarefas. Se falhar, nada muda na fila.
export async function avisarMe(pool, usuario, endereco, enviar) {
  const { rows } = await pool.query(
    `SELECT p.nome, t.descricao, t.prazo::text FROM tarefas t JOIN pessoas p ON p.id = t.pessoa_id
      WHERE t.responsavel = $1 AND t.situacao IN ('Aberta', 'Aguardando') ORDER BY t.prazo, t.id`, [usuario])
  if (!rows.length) return json({ erro: 'Você não tem tarefas abertas. Transfira uma para você e tente de novo.' }, 422)
  try {
    await enviar({ to: usuario, ...montar(rows, hojeAqui(), endereco) })
  } catch (erro) {
    console.error('Falha no envio do aviso:', erro.code ?? erro.message, erro.responseCode ?? '')
    if (erro.semConta) return json({ erro: 'O envio de e-mail ainda não foi configurado.' }, 503)
    const motivo = erro.code === 'EAUTH' ? 'O Gmail recusou a conta ou a senha de app.' : 'O serviço de e-mail não respondeu.'
    return json({ erro: `O aviso não foi enviado. ${motivo} As tarefas continuam na fila.` }, 502)
  }
  return json({ para: usuario })
}
