import { $, api, avisar, dados, gravar, mensagem, mostrarErros, opcoes } from './comum.js'
import { DOMINIO, PERFIS, validarUsuario } from './dominio.js'
import { montarLista } from './lista.js'

const EXPLICA = {
  Equipe: 'Vê e altera tudo, menos o CPF e os valores doados.',
  Captação: 'Vê e altera tudo, inclusive o CPF e os valores doados.',
  Administrador: 'Vê e altera tudo, exclui fichas e cuida dos usuários.',
}
const form = $('form-usuario')
const campos = form.elements
let aberto = null
let mostrar

export function montarUsuarios() {
  mostrar = montarLista({
    nome: 'usuarios', titulo: 'Usuários', um: 'usuário', varios: 'usuários', botaoNovo: 'Novo usuário',
    aoCriar: () => abrir(null), abrir,
    colunas: [
      { rotulo: 'Nome', valor: (u) => u.nome },
      { rotulo: 'E-mail', valor: (u) => u.email },
      { rotulo: 'Perfil', valor: (u) => u.perfil },
      { rotulo: 'Pode entrar?', valor: (u) => (u.ativo ? 'Sim' : 'Não') },
      { rotulo: 'Tarefas abertas', valor: (u) => String(u.tarefas) },
    ],
    filtros: [{ rotulo: 'Perfil', opcoes: PERFIS.map((p) => [p, p]), aceita: (u, v) => u.perfil === v }],
    textoDe: (u) => `${u.nome} ${u.email}`,
  })
}
export const mostrarUsuarios = () => mostrar(dados.usuarios)

const explicar = () => { $('perfil-explica').textContent = EXPLICA[campos.perfil.value] }

function abrir(u) {
  aberto = u
  form.reset()
  mostrarErros(form)
  mensagem(form.querySelector('.erro-geral'))
  $('usuario-titulo').textContent = u ? u.nome : 'Novo usuário'
  campos.email.value = u?.email ?? ''
  campos.email.readOnly = Boolean(u)
  campos.email.placeholder = `nome@${DOMINIO}`
  campos.nome.value = u?.nome ?? ''
  campos.perfil.value = u?.perfil ?? 'Equipe'
  campos.ativo.checked = u?.ativo ?? true
  $('campo-ativo').hidden = !u
  explicar()
  $('usuario').showModal()
}
campos.perfil.append(...opcoes(PERFIS))
campos.perfil.addEventListener('change', explicar)

form.addEventListener('submit', async (ev) => {
  ev.preventDefault()
  const corpo = { email: campos.email.value, nome: campos.nome.value, perfil: campos.perfil.value, ativo: campos.ativo.checked }
  const novo = !aberto
  const { erros } = validarUsuario(corpo, novo)
  mostrarErros(form, erros ?? {})
  if (erros) return
  let soltas = 0
  if (await gravar(form, $('usuario-salvar'), async () => { ({ soltas } = await api('usuarios', { metodo: novo ? 'POST' : 'PUT', corpo })) })) {
    if (soltas) avisar(`Usuário salvo. ${soltas === 1 ? '1 tarefa dele ficou sem dono' : `${soltas} tarefas dele ficaram sem dono`}: atribua em Minha fila.`, 'atencao')
    else if (!novo) avisar('Usuário salvo.')
    // Amarela, porque falta uma providência: avisar a pessoa.
    else avisar(`Usuário cadastrado. Avise a pessoa: ela entra com o Google, usando ${corpo.email.trim().toLowerCase()}, ou cria uma senha em “Esqueci a senha”.`, 'atencao')
  }
})
$('usuario-cancelar').addEventListener('click', () => $('usuario').close())
