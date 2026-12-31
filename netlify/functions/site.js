import { getDatabase } from '@netlify/database'
import { enviarPeloGmail } from '../lib/avisos.js'
import { origemAceita, receber } from '../lib/site.js'

// Formulários do site. Cinco envios por minuto de cada endereço: sobra para uma pessoa e falta para um robô.
export const config = {
  path: '/site/entrada',
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}

export default async (req) => {
  let resposta
  try {
    resposta = await receber(req, () => getDatabase().pool, enviarPeloGmail)
  } catch (erro) {
    console.error(erro)
    resposta = Response.json({ erro: 'Não foi possível enviar agora. Tente de novo em instantes.' }, { status: 500 })
  }
  // Sem isto, o navegador não deixa o site ler a resposta.
  const origem = req.headers.get('origin')
  if (origemAceita(origem)) resposta.headers.set('Access-Control-Allow-Origin', origem)
  resposta.headers.set('Vary', 'Origin')
  return resposta
}
