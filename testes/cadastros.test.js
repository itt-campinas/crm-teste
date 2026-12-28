import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { responder } from '../netlify/lib/rotas.js'
import { ASSUNTOS, CANAIS, CANAIS_ENTRADA, diasUteis, DOMINIO, hojeAqui } from '../src/dominio.js'
import { ENTIDADES, lerValor, normalizarCnpj, normalizarCpf, validarFicha } from '../src/entidades.js'
import { pool, recriarBanco } from './apoio.js'

const [ADM, CAP, EQ] = ['adm', 'cap', 'eq'].map((n) => `${n}@${DOMINIO}`)
const CPF = '111.444.777-35'
const hoje = hojeAqui()
let acessos

async function chamar(quem, metodo, caminho, corpo, criarAcesso = async (e) => { acessos.push(e) }) {
  const req = new Request(`http://local/api/${caminho}`, { method: metodo, body: corpo && JSON.stringify(corpo) })
  const r = await responder(req, quem, pool, { criarAcesso })
  return { status: r.status, ...(await r.json()) }
}
const total = async (tabela) => (await pool.query(`SELECT count(*)::int AS n FROM ${tabela}`)).rows[0].n
const achar = async (quem, e, nome) => (await chamar(quem, 'GET', 'cadastros'))[e].find((r) => r.nome === nome)
const entrada = (mais = {}) => ({
  envio: crypto.randomUUID(), assunto: 'Cursos', canal: 'E-mail', recebida_em: hoje, conteudo: 'Quero saber do curso.', responsavel: EQ, prazo: hoje, ...mais,
})

beforeEach(async () => {
  acessos = []
  await recriarBanco()
  const inicio = await Promise.all(['fila', 'cadastros', 'usuarios'].map((r) => chamar(ADM, 'GET', r)))
  assert.deepEqual(inicio.map((r) => r.status), [200, 200, 200])
  await chamar(ADM, 'POST', 'usuarios', { email: CAP, nome: 'Cap', perfil: 'Captação' })
  await chamar(ADM, 'POST', 'usuarios', { email: EQ, nome: 'Eq', perfil: 'Equipe' })
})
after(() => pool.end())

test('acesso: só entra quem está cadastrado e ativo', async () => {
  assert.deepEqual(acessos, [CAP, EQ])
  assert.equal((await chamar(ADM, 'GET', 'fila')).perfil, 'Administrador')
  assert.equal((await chamar('fora@itt.test', 'GET', 'cadastros')).status, 403)
  await chamar(ADM, 'PUT', 'usuarios', { email: EQ, nome: 'Eq', perfil: 'Equipe', ativo: false })
  assert.equal((await chamar(EQ, 'GET', 'cadastros')).status, 403)
})

test('usuários: só o administrador cuida deles, e nunca falta um', async () => {
  for (const quem of [CAP, EQ]) {
    assert.equal((await chamar(quem, 'GET', 'usuarios')).status, 403)
    assert.equal((await chamar(quem, 'POST', 'usuarios', { email: 'x@itt.test', nome: 'X', perfil: 'Administrador' })).status, 403)
    assert.equal((await chamar(quem, 'PUT', 'usuarios', { email: quem, nome: 'X', perfil: 'Administrador' })).status, 403)
  }
  const mim = { email: ADM, nome: 'Adm', perfil: 'Administrador' }
  assert.equal((await chamar(ADM, 'PUT', 'usuarios', { ...mim, perfil: 'Equipe' })).status, 422)
  assert.equal((await chamar(ADM, 'PUT', 'usuarios', { ...mim, ativo: false })).status, 422)
  assert.equal((await chamar(ADM, 'POST', 'usuarios', { email: EQ.toUpperCase(), nome: 'X', perfil: 'Equipe' })).status, 422)
})

test('usuários: se o login não puder ser aberto, nada é gravado', async () => {
  const falhar = async () => { throw new Error('fora do ar') }
  const antes = await total('usuarios')
  assert.equal((await chamar(ADM, 'POST', 'usuarios', { email: `n@${DOMINIO}`, nome: 'N', perfil: 'Equipe' }, falhar)).status, 502)
  assert.equal(await total('usuarios'), antes)
})

test('usuários: só contas do ITT são cadastradas', async () => {
  const antes = acessos.length
  for (const email of ['x@gmail.com', `x@sub.${DOMINIO}`, `x@${DOMINIO}.com`, `x@falso${DOMINIO}`, `x@${DOMINIO}@gmail.com`]) {
    const r = await chamar(ADM, 'POST', 'usuarios', { email, nome: 'X', perfil: 'Equipe' })
    assert.deepEqual([r.status, Object.keys(r.erros)], [422, ['email']], email)
  }
  assert.equal(acessos.length, antes)
  await pool.query("INSERT INTO usuarios (email, nome) VALUES ('antigo@gmail.com', 'Antigo')")
  assert.equal((await chamar(ADM, 'PUT', 'usuarios', { email: 'antigo@gmail.com', nome: 'Antigo', perfil: 'Equipe', ativo: false })).status, 200)
})

test('perfis: a Equipe não recebe CPF nem valor, em lugar nenhum', async () => {
  const bruno = await achar(CAP, 'pessoas', 'Bruno Exemplo')
  assert.equal((await chamar(CAP, 'PUT', `pessoas/${bruno.id}`, { ...bruno, cpf: '11144477735' })).ficha.cpf, CPF)
  const visto = await chamar(EQ, 'GET', 'cadastros')
  const b = visto.pessoas.find((p) => p.id === bruno.id)
  assert.deepEqual([b.cpf, b.ocultos, visto.doacoes[0].valor, visto.doacoes[0].ocultos], [null, ['cpf'], null, ['valor']])
  const salvo = await chamar(EQ, 'PUT', `pessoas/${b.id}`, { ...b, telefone: '(19) 5555-0999' })
  const ficha = await chamar(EQ, 'GET', `pessoas/${b.id}`)
  const doacao = await chamar(EQ, 'PUT', `doacoes/${visto.doacoes[0].id}`, { ...visto.doacoes[0], agradecida: true })
  for (const r of [visto, salvo, ficha, doacao]) assert.doesNotMatch(JSON.stringify(r), /111\.444|11144477|150/)
  assert.deepEqual(ficha.historico.find((h) => h.mudancas.cpf).mudancas.cpf, { oculto: true })
  const depois = await chamar(CAP, 'GET', 'cadastros')
  assert.equal(depois.pessoas.find((p) => p.id === b.id).cpf, CPF)
  assert.deepEqual([depois.doacoes[0].valor, depois.doacoes[0].agradecida], [150, true])
})

test('perfis: a Equipe preenche CPF vazio, mas não troca o que existe', async () => {
  const ana = await achar(EQ, 'pessoas', 'Ana Exemplo')
  const r = await chamar(EQ, 'PUT', `pessoas/${ana.id}`, { ...ana, cpf: CPF })
  assert.deepEqual([r.status, r.ficha.cpf, r.ficha.ocultos], [200, null, ['cpf']])
  await chamar(EQ, 'PUT', `pessoas/${ana.id}`, { ...r.ficha, cpf: '529.982.247-25' })
  assert.equal((await achar(CAP, 'pessoas', 'Ana Exemplo')).cpf, CPF)
})

test('excluir: só o administrador, e não o que está em uso', async () => {
  const padaria = await achar(ADM, 'empresas', 'Padaria Exemplo')
  assert.equal((await chamar(CAP, 'DELETE', `empresas/${padaria.id}`, { versao: 1 })).status, 403)
  assert.equal((await chamar(ADM, 'DELETE', `empresas/${padaria.id}`, { versao: 1 })).status, 409)
  const escola = await achar(ADM, 'empresas', 'Escola Exemplo')
  assert.equal((await chamar(ADM, 'DELETE', `empresas/${escola.id}`, { versao: 1 })).status, 200)
})

test('todos os cadastros: criam, alteram e guardam o histórico', async () => {
  const pessoa = await achar(ADM, 'pessoas', 'Ana Exemplo')
  const minimo = { doacoes: { recebida_em: '2026-12-01', tipo: 'Financeira', pessoa_id: pessoa.id, valor: '1.234,56' } }
  for (const e of Object.keys(ENTIDADES)) {
    const novo = await chamar(ADM, 'POST', e, minimo[e] ?? { nome: 'Teste' })
    assert.equal(novo.status, 201, e)
    const longo = ENTIDADES[e].campos.find((c) => c.tipo === 'longo').nome
    const alterado = await chamar(ADM, 'PUT', `${e}/${novo.ficha.id}`, { ...novo.ficha, [longo]: 'Nota' })
    assert.deepEqual([alterado.status, alterado.ficha[longo], alterado.ficha.versao], [200, 'Nota', 2], e)
    const { historico } = await chamar(ADM, 'GET', `${e}/${novo.ficha.id}`)
    assert.deepEqual(historico.map((h) => h.acao), ['alterou', 'criou'], e)
    assert.deepEqual(Object.keys(historico[0].mudancas), [longo], e)
    if (e === 'doacoes') assert.equal(novo.ficha.valor, 1234.56)
  }
  assert.equal((await chamar(ADM, 'POST', 'documentos', { nome: 'X', projeto_id: 9999 })).status, 409)
})

test('entrada: cria o contato, a entrada e a tarefa, e a resposta fecha o ciclo', async () => {
  const corpo = entrada({ nome: 'Fábio Exemplo', email: 'FABIO@example.com' })
  const rs = await Promise.all([1, 2, 3].map(() => chamar(EQ, 'POST', 'entradas', corpo)))
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 200, 201])
  let c = await chamar(EQ, 'GET', 'cadastros')
  const [e] = c.entradas
  assert.deepEqual([c.entradas.length, e.situacao, c.pessoas.filter((p) => p.nome === 'Fábio Exemplo').length], [1, 'Aguardando resposta', 1])
  const t = (await chamar(EQ, 'GET', 'fila')).tarefas.find((x) => x.pessoa_id === e.pessoa_id)
  assert.deepEqual([t.fila, t.descricao], ['Responder entradas', 'Responder (Cursos): Quero saber do curso.'])
  await chamar(EQ, 'POST', 'registros', {
    envio: crypto.randomUUID(), pessoa_id: e.pessoa_id, canal: 'E-mail', data: hoje, resumo: 'Respondi.', resultado: 'Vai se inscrever',
    concluir: [{ id: t.id, versao: t.versao }], pendencia: 'nao',
  })
  c = await chamar(EQ, 'GET', 'cadastros')
  assert.deepEqual([c.entradas[0].situacao, c.pessoas.find((p) => p.id === e.pessoa_id).ultimo_contato], ['Respondida', hoje])
  const { rows: [i] } = await pool.query('SELECT entrada_id, resultado FROM interacoes')
  assert.deepEqual(i, { entrada_id: e.id, resultado: 'Vai se inscrever' })
  const p = c.pessoas.find((x) => x.id === e.pessoa_id)
  assert.equal((await chamar(ADM, 'DELETE', `pessoas/${p.id}`, { versao: p.versao })).status, 200)
  assert.equal(await total('entradas'), 0)
})

test('entrada: não duplica contato nem grava pela metade', async () => {
  const antes = await total('pessoas')
  const r = await chamar(EQ, 'POST', 'entradas', entrada({ nome: 'Outra Ana', email: 'ANA@example.com' }))
  assert.deepEqual([r.status, Object.keys(r.erros)], [422, ['email']])
  assert.equal((await chamar(EQ, 'POST', 'entradas', entrada({ nome: 'Novo', responsavel: 'x@itt.test' }))).status, 422)
  assert.deepEqual([await total('pessoas'), await total('entradas')], [antes, 0])
})

test('conversa: guarda a empresa que a pessoa representava', async () => {
  const ana = await achar(EQ, 'pessoas', 'Ana Exemplo')
  const padaria = await achar(EQ, 'empresas', 'Padaria Exemplo')
  await chamar(EQ, 'PUT', `pessoas/${ana.id}`, { ...ana, empresa_id: padaria.id })
  await chamar(EQ, 'POST', 'registros', { envio: crypto.randomUUID(), pessoa_id: ana.id, canal: 'Telefone', data: hoje, resumo: 'Oi.', concluir: [], pendencia: 'nao' })
  assert.equal((await achar(EQ, 'empresas', 'Padaria Exemplo')).ultimo_contato, hoje)
  assert.equal((await chamar(EQ, 'GET', `pessoas/${ana.id}`)).conversas[0].empresa, 'Padaria Exemplo')
})

test('regras: CPF, CNPJ, valores, links e datas', () => {
  assert.deepEqual([normalizarCpf('111.444.777-35'), normalizarCpf('111.444.777-36'), normalizarCpf('111.111.111-11')], [CPF, null, null])
  assert.deepEqual([normalizarCnpj('11222333000181'), normalizarCnpj('12.ABC.345/01DE-35'), normalizarCnpj('11222333000182')],
    ['11.222.333/0001-81', '12.ABC.345/01DE-35', null])
  assert.deepEqual(['150', '1.234', '1.234,56', '1234.56', 'R$ 10,5'].map(lerValor), [150, 1234, 1234.56, 1234.56, 10.5])
  assert.ok(['1,234.56', 'abc', '-5'].every((v) => Number.isNaN(lerValor(v))))
  const erros = (e, d) => Object.keys(validarFicha(e, d, hoje).erros ?? {})
  assert.deepEqual(erros('pessoas', { nome: 'X', link: 'javascript:alert(1)' }), ['link'])
  assert.deepEqual(erros('doacoes', { recebida_em: hoje, tipo: 'Material' }), ['pessoa_id'])
  assert.deepEqual(erros('doacoes', { recebida_em: '2999-01-01', tipo: 'Material', pessoa_id: 1 }), ['recebida_em'])
  assert.deepEqual(erros('projetos', { nome: 'X', inicio: '2026-02-01', termino: '2026-01-01' }), ['termino'])
  assert.deepEqual([diasUteis('2026-12-28', 2), diasUteis('2027-01-01', 2)], ['2026-12-30', '2027-01-05'])
})

test('entrada: exige o assunto, e o banco aceita toda a lista de assuntos e canais', async () => {
  const pessoa = (await achar(ADM, 'pessoas', 'Ana Exemplo')).id
  assert.ok((await chamar(EQ, 'POST', 'entradas', entrada({ pessoa_id: pessoa, assunto: '' }))).erros.assunto)
  for (const assunto of ASSUNTOS) assert.equal((await chamar(EQ, 'POST', 'entradas', entrada({ pessoa_id: pessoa, assunto }))).status, 201, assunto)
  for (const canal of CANAIS_ENTRADA) assert.equal((await chamar(EQ, 'POST', 'entradas', entrada({ pessoa_id: pessoa, canal }))).status, 201, canal)
  const conversa = (canal) => chamar(EQ, 'POST', 'registros', { envio: crypto.randomUUID(), pessoa_id: pessoa, canal, data: hoje, resumo: 'Oi', pendencia: 'nao' })
  for (const canal of CANAIS) assert.equal((await conversa(canal)).status, 201, canal)
  assert.equal((await conversa('Site')).status, 422)
})
