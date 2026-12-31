// Jornadas completas: tudo o que pode chegar, seguido até a resolução em uma, duas ou três interações.
// O modelo abaixo diz o que DEVE acontecer, sem usar o código do servidor. A cada passo, os dois são comparados.
// npm test percorre uma amostra que passa por todas as chegadas e todos os caminhos.
// JORNADAS=todas npm test percorre todas as combinações.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { somarDias, verificarMensais } from '../netlify/lib/automaticas.js'
import { anotar } from '../netlify/lib/comum.js'
import { avisarEquipe } from '../netlify/lib/avisos.js'
import { responder } from '../netlify/lib/rotas.js'
import { hojeAqui } from '../src/dominio.js'
import { pool, recriarBanco } from './apoio.js'

const [ADM, EU, OUTRO, SAIU] = ['adm', 'eu', 'outro', 'saiu'].map((n) => `${n}@itt.test`)
const hoje = hojeAqui()
const [COMBINADO, ADIADO] = [5, 10].map((n) => somarDias(hoje, n))
const adiar = (prazo) => (prazo >= ADIADO ? somarDias(prazo, 1) : ADIADO)
const TODAS = process.env.JORNADAS === 'todas'

// ---- O que pode chegar ----

const combinar = (...listas) => listas.reduce((feitas, lista) => feitas.flatMap((f) => lista.map((x) => [...f, x])), [[]])
const CUIDA = [null, OUTRO, SAIU]
const chegadas = [
  ...combinar(['WhatsApp', 'Telefone', 'E-mail', 'Instagram', 'Facebook', 'LinkedIn', 'Site', 'Presencial', 'Outro'],
    ['Doação', 'Voluntariado', 'Cursos', 'Parceria', 'Informação', 'Outro'], ['novo', 'conhecido'], [null, OUTRO])
    .map(([canal, assunto, contato, dono]) => ({ porta: 'entrada', canal, assunto, contato, dono })),
  ...combinar(['WhatsApp', 'Telefone', 'E-mail', 'Instagram', 'Facebook', 'LinkedIn', 'Presencial', 'Outro'], [EU, OUTRO])
    .map(([canal, dono]) => ({ porta: 'conversa', canal, dono })),
  ...combinar(['Financeira', 'Material', 'Serviço / mentoria', 'Equipamento'], ['pessoa', 'empresa'], CUIDA)
    .map(([tipo, doador, cuida]) => ({ porta: 'doação', tipo, doador, cuida, dono: cuida === SAIU ? null : cuida })),
  ...CUIDA.map((cuida) => ({ porta: 'mensal', cuida, dono: cuida === SAIU ? null : cuida })),
  { porta: 'cadastro', dono: null },
]

// ---- O modelo ----

const FILA = { entrada: 'Responder entradas', conversa: 'Retorno aguardado', doação: 'Agradecer', mensal: 'Doação mensal', cadastro: 'Completar cadastro' }
const nova = (fila, dono, prazo = null) => ({ fila, dono, sit: 'Aberta', prazo, mudou: 1 })
const comeco = (c) => ({ tarefas: [nova(FILA[c.porta], c.dono, c.porta === 'conversa' ? COMBINADO : null)], conversas: c.porta === 'conversa' ? 1 : 0, agradecida: false })
const aberta = (m) => m.tarefas.find((t) => ['Aberta', 'Aguardando'].includes(t.sit))

function possiveis(m) {
  const t = aberta(m)
  if (!t) return []
  const daqui = !t.dono ? ['pegar', 'atribuir', 'concluir', 'seguir', 'cancelar']
    : ['concluir', 'seguir', 'adiar', 'transferir', 'cancelar', t.sit === 'Aberta' ? 'esperar' : 'retomar']
  return [...daqui, ...(t.fila === 'Agradecer' ? ['marcar'] : t.fila === 'Doação mensal' ? ['chegou'] : t.fila === 'Completar cadastro' ? ['completar'] : [])]
}

function seguir(m, acao, c) {
  const n = structuredClone(m)
  const t = aberta(n)
  t.mudou++
  if (acao === 'pegar') t.dono = EU
  if (acao === 'atribuir') t.dono = OUTRO
  if (acao === 'transferir') t.dono = t.dono === OUTRO ? EU : OUTRO
  if (acao === 'adiar') t.prazo = adiar(t.prazo)
  if (acao === 'esperar') t.sit = 'Aguardando'
  if (acao === 'retomar') t.sit = 'Aberta'
  if (acao === 'cancelar' || acao === 'marcar' || acao === 'chegou') t.sit = 'Cancelada'
  if (acao === 'concluir' || acao === 'seguir') {
    t.sit = 'Concluída'
    t.dono ??= EU
    n.conversas++
  }
  if (acao === 'completar') {
    t.sit = 'Concluída'
    t.dono ??= EU
    t.semConversa = true
  }
  if (acao === 'marcar' || (t.sit === 'Concluída' && t.fila === 'Agradecer')) n.agradecida = true
  if (acao === 'seguir') n.tarefas.push(nova('Retorno aguardado', OUTRO, COMBINADO))
  if (acao === 'chegou') n.tarefas.push(nova('Agradecer', c.dono))
  return n
}

// Todos os caminhos de até três interações. "resolvidos" terminam sem nada em aberto; "parados" ficam no meio.
function caminhos(c) {
  const resolvidos = [[], [], []]
  const parados = [[]]
  const andar = (m, feito) => {
    for (const a of possiveis(m)) {
      const depois = seguir(m, a, c)
      const caminho = [...feito, a]
      if (!aberta(depois)) resolvidos[caminho.length - 1].push(caminho)
      else {
        parados.push(caminho)
        if (caminho.length < 3) andar(depois, caminho)
      }
    }
  }
  andar(comeco(c), [])
  return { resolvidos, parados }
}

// ---- O sistema de verdade ----

async function chamar(metodo, caminho, corpo) {
  const r = await responder(new Request(`http://local/api/${caminho}`, { method: metodo, body: JSON.stringify(corpo) }), EU, pool)
  return { status: r.status, ...(await r.json()) }
}
const um = async (sql, ...v) => (await pool.query(sql, v)).rows[0]
let contador = 0
const pessoaNova = async (mais = {}) => {
  const campos = { nome: `Pessoa (${++contador})`, ...mais }
  const cs = Object.keys(campos)
  return (await um(`INSERT INTO pessoas (${cs}) VALUES (${cs.map((_, i) => `$${i + 1}`)}) RETURNING id`, ...Object.values(campos))).id
}
const conversar = (pessoa, canal, concluir, proxima) => chamar('POST', 'registros', {
  envio: crypto.randomUUID(), pessoa_id: pessoa, canal, data: hoje, resumo: 'Conversamos.', concluir, pendencia: proxima ? 'sim' : 'nao',
  proxima: proxima && { descricao: 'Próximo passo', responsavel: proxima, prazo: COMBINADO },
})

async function chegar(c) {
  if (c.porta === 'entrada') {
    const nome = `Contato (${++contador})`
    const quem = c.contato === 'novo' ? { nome, email: `c${contador}@exemplo.test` } : { pessoa_id: await pessoaNova() }
    const r = await chamar('POST', 'entradas', { envio: crypto.randomUUID(), assunto: c.assunto, canal: c.canal, recebida_em: hoje, conteudo: 'Mensagem.', prazo: hoje, responsavel: c.dono, ...quem })
    assert.equal(r.status, 201)
    const e = await um('SELECT e.*, p.papeis, p.situacao FROM entradas e JOIN pessoas p ON p.id = e.pessoa_id WHERE e.id = $1', r.entrada)
    assert.deepEqual([e.assunto, e.canal], [c.assunto, c.canal])
    if (c.contato === 'novo') assert.deepEqual([e.papeis, e.situacao], [['Lead'], 'Em prospecção'])
    return { pessoa: e.pessoa_id, entrada: r.entrada }
  }
  if (c.porta === 'conversa') {
    const pessoa = await pessoaNova()
    assert.equal((await conversar(pessoa, c.canal, [], c.dono)).status, 201)
    return { pessoa }
  }
  if (c.porta === 'mensal') {
    const pessoa = await pessoaNova({ responsavel: c.cuida, mensal_dia: 1, mensal_desde: '2020-01-01' })
    await verificarMensais(pool)
    await pool.query('UPDATE pessoas SET mensal_dia = NULL, mensal_desde = NULL WHERE id = $1', [pessoa])
    return { pessoa }
  }
  if (c.porta === 'cadastro') {
    const pessoa = await pessoaNova()
    const { id } = await um(`INSERT INTO tarefas (pessoa_id, fila, descricao, prazo_original, prazo) VALUES ($1, 'Completar cadastro', 'Falta o telefone', $2, $2) RETURNING id`, pessoa, hoje)
    await anotar(pool, { registro: pessoa, tarefa: id, assunto: 'Falta o telefone', acao: 'criou', usuario: ADM })
    return { pessoa }
  }
  const empresa = c.doador === 'empresa' ? (await um('INSERT INTO empresas (nome) VALUES ($1) RETURNING id', `Empresa ${++contador}`)).id : null
  const pessoa = await pessoaNova({ responsavel: c.cuida, empresa_id: empresa })
  const dados = { recebida_em: hoje, tipo: c.tipo, ...(empresa ? { empresa_id: empresa } : { pessoa_id: pessoa }) }
  const r = await chamar('POST', 'doacoes', dados)
  assert.deepEqual([r.status, r.agradecimento], [201, 'criada'])
  return { pessoa, doacao: r.ficha.id, dados }
}

const tarefasDe = async (pessoa) => (await pool.query(
  `SELECT t.id, t.fila, t.responsavel, t.situacao, t.prazo::text, t.prazo_original::text, t.motivo, t.conclusao_id, t.versao, t.doacao_id,
          (SELECT count(*)::int FROM historico h WHERE h.tarefa_id = t.id) AS registros
     FROM tarefas t WHERE t.pessoa_id = $1 ORDER BY t.id`, [pessoa])).rows

async function agir(acao, t, s) {
  const mudar = (mais) => chamar('PUT', `tarefas/${t.id}`, { versao: t.versao, situacao: t.situacao, prazo: t.prazo, responsavel: t.responsavel ?? '', motivo: 'Porque sim', ...mais })
  const esta = [{ id: t.id, versao: t.versao }]
  return {
    pegar: () => chamar('POST', `pegar/${t.id}`, {}),
    atribuir: () => mudar({ responsavel: OUTRO, motivo: '' }),
    transferir: () => mudar({ responsavel: t.responsavel === OUTRO ? EU : OUTRO }),
    adiar: () => mudar({ prazo: adiar(t.prazo) }),
    esperar: () => mudar({ situacao: 'Aguardando' }),
    retomar: () => mudar({ situacao: 'Aberta' }),
    cancelar: () => mudar({ situacao: 'Cancelada' }),
    concluir: () => conversar(s.pessoa, 'WhatsApp', esta),
    completar: () => chamar('POST', `concluir/${t.id}`, { versao: t.versao, nota: 'Telefone incluído' }),
    seguir: () => conversar(s.pessoa, 'WhatsApp', esta, OUTRO),
    marcar: async () => chamar('PUT', `doacoes/${t.doacao_id}`, { ...s.dados, agradecida: true, versao: (await um('SELECT versao FROM doacoes WHERE id = $1', t.doacao_id)).versao }),
    chegou: async () => {
      s.dados = { recebida_em: hoje, tipo: 'Financeira', pessoa_id: s.pessoa }
      const r = await chamar('POST', 'doacoes', s.dados)
      s.doacao = r.ficha.id
      return r
    },
  }[acao]()
}

function conferir(tarefas, m, antes) {
  assert.deepEqual(tarefas.map((t) => [t.fila, t.responsavel, t.situacao, t.registros]), m.tarefas.map((t) => [t.fila, t.dono, t.sit, t.mudou]))
  tarefas.forEach((t, i) => {
    if (m.tarefas[i].prazo) assert.equal(t.prazo, m.tarefas[i].prazo)
    if (antes[i]) assert.equal(t.prazo_original, antes[i].prazo_original, 'o prazo original mudou')
    assert.equal(t.situacao === 'Concluída' && !m.tarefas[i].semConversa, t.conclusao_id !== null, 'concluída sem conversa')
    if (['Cancelada', 'Aguardando'].includes(t.situacao)) assert.ok(t.motivo, 'sem motivo')
  })
  assert.ok(tarefas.filter((t) => ['Aberta', 'Aguardando'].includes(t.situacao)).length <= 1)
}

const situacaoDaEntrada = (t) => ({ Concluída: 'Respondida', Cancelada: 'Encerrada sem resposta' })[t.sit] ?? (t.dono ? 'Aguardando resposta' : 'Sem dono')
const esperadas = new Map()
const conta = { jornadas: 0, passos: 0, recusas: 0 }

async function percorrer(c, caminho) {
  const s = await chegar(c)
  let m = comeco(c)
  let tarefas = await tarefasDe(s.pessoa)
  conferir(tarefas, m, [])
  for (const acao of caminho) {
    const alvo = tarefas.find((t) => ['Aberta', 'Aguardando'].includes(t.situacao))
    // Fora de "Completar cadastro", não há como concluir sem conversa.
    if (alvo.fila !== 'Completar cadastro') {
      assert.equal((await agir('completar', alvo, s)).status, 422)
      conta.recusas++
    }
    const r = await agir(acao, alvo, s)
    assert.ok(r.status < 300, `${acao}: ${JSON.stringify(r)}`)
    m = seguir(m, acao, c)
    const depois = await tarefasDe(s.pessoa)
    conferir(depois, m, tarefas)
    tarefas = depois
    conta.passos++
  }
  const { n } = await um('SELECT count(*)::int AS n FROM interacoes WHERE pessoa_id = $1', s.pessoa)
  assert.equal(n, m.conversas)
  if (s.doacao) assert.equal((await um('SELECT agradecida FROM doacoes WHERE id = $1', s.doacao)).agradecida === true, m.agradecida)
  if (s.entrada) esperadas.set(s.entrada, situacaoDaEntrada(m.tarefas[0]))
  // Do que terminou não se sai: toda ação sobre uma tarefa encerrada é recusada e nada muda.
  for (const t of tarefas.filter((x) => ['Concluída', 'Cancelada'].includes(x.situacao))) {
    for (const acao of ['pegar', 'atribuir', 'adiar', 'transferir', 'esperar', 'retomar', 'cancelar', 'concluir', 'seguir', 'completar']) {
      const r = await agir(acao, { ...t, responsavel: t.responsavel ?? EU }, s)
      assert.ok([409, 422].includes(r.status), `${acao} em tarefa ${t.situacao}: ${r.status}`)
      conta.recusas++
    }
  }
  assert.deepEqual(await tarefasDe(s.pessoa), tarefas)
  conta.jornadas++
}

async function emParalelo(lista, fazer) {
  const fila = lista.entries()
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (const [, item] of fila) {
      await fazer(...item).catch((erro) => { throw Object.assign(erro, { message: `${JSON.stringify(item)}\n${erro.message}` }) })
    }
  }))
}

before(async () => {
  await recriarBanco()
  await pool.query('TRUNCATE pessoas, empresas, projetos, eventos, documentos, doacoes, historico CASCADE')
  await pool.query('DELETE FROM usuarios')
  await pool.query(`INSERT INTO usuarios (email, nome, perfil, ativo) VALUES ($1, 'Adm', 'Administrador', true), ($2, 'Eu', 'Captação', true), ($3, 'Outro', 'Equipe', true), ($4, 'Saiu', 'Equipe', false)`, [ADM, EU, OUTRO, SAIU])
})
after(() => pool.end())

test('jornadas: cada chegada, resolvida em uma, duas e três interações', async () => {
  const vez = {}
  const lista = chegadas.flatMap((c) => {
    const { resolvidos } = caminhos(c)
    if (TODAS) return resolvidos.flat().map((p) => [c, p])
    // Amostra: um caminho de cada tamanho por chegada, em rodízio, até passar por todos.
    return resolvidos.map((ps, i) => {
      const chave = `${c.porta}${i}${Boolean(c.dono)}`
      vez[chave] = (vez[chave] ?? -1) + 1
      return [c, ps[vez[chave] % ps.length]]
    })
  })
  await emParalelo(lista, percorrer)
})

test('jornadas interrompidas: o que para no meio continua à vista, e alguém é avisado', async (ctx) => {
  // Uma chegada de cada feitio basta: canal e assunto não mudam o caminho.
  const feitios = new Map(chegadas.map((c) => [`${c.porta}|${c.dono}`, c]))
  await emParalelo([...feitios.values()].flatMap((c) => caminhos(c).parados.map((p) => [c, p])), percorrer)
  const lista = await responder(new Request('http://local/api/cadastros'), EU, pool).then((r) => r.json())
  assert.deepEqual(new Map(lista.entradas.map((e) => [e.id, e.situacao])), new Map([...esperadas].sort((a, b) => b[0] - a[0])))

  const abertas = (await pool.query("SELECT p.nome, t.responsavel, t.fila FROM tarefas t JOIN pessoas p ON p.id = t.pessoa_id WHERE t.situacao IN ('Aberta', 'Aguardando')")).rows
  assert.ok(abertas.length > 100)
  const { tarefas } = await responder(new Request('http://local/api/fila'), EU, pool).then((r) => r.json())
  assert.equal(tarefas.length, abertas.length)
  const cartas = {}
  await avisarEquipe(pool, '', async (m) => { cartas[m.to] = m.text }, somarDias(hoje, 15))
  // Os cadastros a completar sem dono vão só como total.
  const soTotal = (t) => !t.responsavel && t.fila === 'Completar cadastro'
  for (const t of abertas.filter((x) => !soTotal(x))) assert.ok(cartas[t.responsavel ?? ADM].includes(t.nome), `ninguém foi avisado sobre ${t.nome}`)
  assert.ok(cartas[ADM].includes(`Cadastros a completar: ${abertas.filter(soTotal).length} sem dono.`))
  ctx.diagnostic(`${chegadas.length} chegadas, ${conta.jornadas} jornadas, ${conta.passos} interações conferidas, ${conta.recusas} ações proibidas recusadas, ${abertas.length} em aberto e avisadas`)
})
