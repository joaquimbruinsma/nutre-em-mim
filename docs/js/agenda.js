// Agenda de retornos: marcar, acompanhar, dar baixa e lembrar pelo WhatsApp; lista de pacientes sem retorno.
'use strict';

const $ = (id) => document.getElementById(id);
const STATUS = { agendado: 'Agendado', realizado: 'Realizado', faltou: 'Faltou', cancelado: 'Cancelado' };
const TIPOS = ['Retorno', 'Primeira consulta', 'Reavaliação', 'Outro'];
const DIAS_PARA_PROXIMO = 30;
const janela = $('janela');

let pacientes = [];
let retornos = [];
let profissional = '';
let editandoId = null;
let temporizador;

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}
function avisar(texto) {
  const e = $('aviso');
  e.textContent = texto;
  e.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => (e.hidden = true), 4000);
}
const p2 = (n) => String(n).padStart(2, '0');
const dataISO = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const horaISO = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const dataCurta = (d) => d.toLocaleDateString('pt-BR');
const hora = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const nomeDoPaciente = (id) => (pacientes.find((p) => p.id === id) || { nome: '(paciente removido)' }).nome;
const pacientePorId = (id) => pacientes.find((p) => p.id === id) || null;

// ---------- Início ----------
(async function iniciar() {
  const sessao = await exigirLogin();
  if (!sessao) return;
  $('btn-sair').addEventListener('click', sair);
  $('btn-novo').addEventListener('click', () => abrirFormulario(null));
  $('btn-cancelar').addEventListener('click', () => janela.close());
  $('form-retorno').addEventListener('submit', salvar);
  $('filtro').addEventListener('change', desenharLista);
  $('ver-lista').addEventListener('click', () => escolherVisao('lista'));
  $('ver-mes').addEventListener('click', () => escolherVisao('mes'));
  $('mes-anterior').addEventListener('click', () => mudarMes(-1));
  $('mes-proximo').addEventListener('click', () => mudarMes(1));
  $('mes-hoje').addEventListener('click', () => {
    const h = new Date();
    mesVisto = { ano: h.getFullYear(), mes: h.getMonth() };
    diaSelecionado = AgendaLogica.chaveDia(h);
    desenharCalendario();
  });
  let visao = 'lista';
  try { visao = localStorage.getItem('agenda-visao') === 'mes' ? 'mes' : 'lista'; } catch (e) { visao = 'lista'; }
  escolherVisao(visao);

  TIPOS.forEach((t) => $('r-tipo').append(new Option(t, t)));
  Object.entries(STATUS).forEach(([k, v]) => $('r-status').append(new Option(v, k)));

  try {
    const { data: pf } = await db.from('perfil_profissional').select('nome').maybeSingle();
    profissional = (pf && pf.nome) || '';
  } catch (e) { profissional = ''; }

  await carregar();
})();

async function carregar() {
  const rp = await db.from('pacientes').select('id, nome, telefone, ativo').order('nome');
  if (rp.error) {
    console.error(rp.error);
    $('erro-pagina').textContent = 'Não foi possível carregar os pacientes.';
    return;
  }
  pacientes = rp.data;

  // lê todos os retornos, em páginas de 1000 (limite do Supabase por consulta)
  const todos = [];
  for (let desloc = 0; ; desloc += 1000) {
    const r = await db.from('retornos').select('*').order('inicio', { ascending: true }).range(desloc, desloc + 999);
    if (r.error) {
      console.error(r.error);
      $('erro-pagina').textContent = 'Não foi possível carregar os retornos. Confira se o SQL de anamnese e agenda foi executado no Supabase.';
      return;
    }
    todos.push(...r.data);
    if (r.data.length < 1000) break;
  }
  retornos = todos;
  $('erro-pagina').textContent = '';
  desenhar();
}

function desenhar() {
  desenharResumo();
  desenharSemRetorno();
  desenharLista();
  desenharCalendario();
}

// ---------- Calendário do mês ----------
const hoje0 = new Date();
let mesVisto = { ano: hoje0.getFullYear(), mes: hoje0.getMonth() };
let diaSelecionado = AgendaLogica.chaveDia(hoje0);
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function escolherVisao(visao) {
  $('secao-mes').hidden = visao !== 'mes';
  $('secao-lista').hidden = visao !== 'lista';
  $('ver-mes').classList.toggle('btn-primario', visao === 'mes');
  $('ver-lista').classList.toggle('btn-primario', visao === 'lista');
  try { localStorage.setItem('agenda-visao', visao); } catch (e) { /* sem armazenamento: tudo bem */ }
}

function mudarMes(delta) {
  const d = new Date(mesVisto.ano, mesVisto.mes + delta, 1);
  mesVisto = { ano: d.getFullYear(), mes: d.getMonth() };
  desenharCalendario();
}

function desenharCalendario() {
  const area = $('calendario');
  area.replaceChildren();
  $('mes-titulo').textContent = new Date(mesVisto.ano, mesVisto.mes, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const mapa = AgendaLogica.porDia(retornos);
  const hojeChave = AgendaLogica.chaveDia(new Date());

  DIAS_SEMANA.forEach((d) => area.append(el('div', 'cal-semana', d)));
  AgendaLogica.gradeDoMes(mesVisto.ano, mesVisto.mes).forEach((semana) => semana.forEach((dia) => {
    const chave = AgendaLogica.chaveDia(dia);
    const itens = mapa[chave] || [];
    const celula = el('button', 'cal-dia');
    celula.type = 'button';
    if (dia.getMonth() !== mesVisto.mes) celula.classList.add('fora');
    if (chave === hojeChave) celula.classList.add('hoje');
    if (chave === diaSelecionado) celula.classList.add('selecionado');
    celula.setAttribute('aria-label', `${dia.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}: ${itens.length} retorno(s)`);
    celula.append(el('span', 'cal-num', String(dia.getDate())));
    itens.slice(0, 3).forEach((r) => {
      const atrasado = r.status === 'agendado' && chave < hojeChave;
      celula.append(el('span', 'cal-chip st-' + r.status + (atrasado ? ' atrasado' : ''), `${hora(r.inicio)} ${nomeDoPaciente(r.paciente_id).split(/\s+/)[0]}`));
    });
    if (itens.length > 3) celula.append(el('span', 'cal-mais', `+${itens.length - 3}`));
    if (itens.length) celula.append(el('span', 'cal-conta', String(itens.length)));
    celula.addEventListener('click', () => { diaSelecionado = chave; desenharCalendario(); });
    area.append(celula);
  }));
  desenharDia(mapa[diaSelecionado] || []);
}

function desenharDia(itens) {
  const area = $('dia-detalhe');
  area.replaceChildren();
  const [a, m, d] = diaSelecionado.split('-').map(Number);
  const data = new Date(a, m - 1, d);
  const cab = el('div', 'cabeca-secao');
  cab.append(el('h3', 'dia-cab', data.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })));
  const novo = el('button', 'btn btn-pequeno btn-primario', 'Novo retorno neste dia');
  novo.type = 'button';
  novo.addEventListener('click', () => abrirFormulario(null, '', data, true));
  cab.append(novo);
  area.append(cab);
  if (!itens.length) { area.append(el('p', 'nota', 'Nenhum retorno neste dia.')); return; }
  const caixa = el('div', 'tabela-caixa');
  const tabela = el('table', 'tabela-retornos');
  const corpo = el('tbody');
  itens.forEach((r) => corpo.append(linhaRetorno(r)));
  tabela.append(corpo);
  caixa.append(tabela);
  area.append(caixa);
}

// ---------- Resumo ----------
function desenharResumo() {
  const c = AgendaLogica.contadores(retornos, AgendaLogica.semRetorno(pacientes, retornos));
  const area = $('resumo');
  area.replaceChildren();
  [['Hoje', c.hoje, 'proximos'], ['Próximos 7 dias', c.proximos7, 'proximos'], ['Atrasados sem baixa', c.atrasados, 'atrasados'], ['Sem retorno marcado', c.semRetorno, null]].forEach(([rotulo, n, filtro]) => {
    const caixa = el('div', 'metrica' + (rotulo.startsWith('Atrasados') && n > 0 ? ' metrica-alerta' : ''));
    caixa.append(el('span', 'metrica-rotulo', rotulo), el('strong', 'metrica-valor', String(n)));
    if (filtro && n > 0 && filtro === 'atrasados') {
      const ver = el('button', 'btn btn-pequeno', 'Ver atrasados');
      ver.type = 'button';
      ver.addEventListener('click', () => { $('filtro').value = 'atrasados'; desenharLista(); });
      caixa.append(ver);
    }
    area.append(caixa);
  });
}

// ---------- Pacientes sem retorno ----------
function desenharSemRetorno() {
  const lista = AgendaLogica.semRetorno(pacientes, retornos);
  const corpo = $('lista-sem');
  corpo.replaceChildren();
  lista.forEach((p) => {
    const tr = el('tr');
    tr.append(el('td', 'nome', p.nome), el('td', null, p.telefone || '—'), el('td', null, p.ultimo ? dataCurta(p.ultimo) : '—'));
    const acoes = el('td', 'acoes');
    const agendar = el('button', 'btn btn-pequeno btn-primario', 'Agendar retorno');
    agendar.addEventListener('click', () => abrirFormulario(null, p.id));
    const zap = el('button', 'btn btn-pequeno', 'WhatsApp');
    zap.title = 'Abre o WhatsApp com uma mensagem para combinar o retorno';
    zap.addEventListener('click', () => abrirWhatsApp(p, AgendaLogica.mensagemAgendar({ nome: p.nome, profissional })));
    acoes.append(agendar, zap);
    tr.append(acoes);
    corpo.append(tr);
  });
  $('sem-vazio').hidden = lista.length > 0;
}

// ---------- Lista de retornos ----------
function desenharLista() {
  const filtro = $('filtro').value || 'proximos';
  const lista = AgendaLogica.filtrar(retornos, filtro);
  const area = $('lista-dias');
  area.replaceChildren();
  AgendaLogica.agruparPorDia(lista).forEach((g) => {
    area.append(el('h3', 'dia-cab', g.data.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })));
    const caixa = el('div', 'tabela-caixa');
    const tabela = el('table', 'tabela-retornos');
    const corpo = el('tbody');
    g.itens.forEach((r) => corpo.append(linhaRetorno(r)));
    tabela.append(corpo);
    caixa.append(tabela);
    area.append(caixa);
  });
  $('retornos-vazio').hidden = lista.length > 0;
}

function linhaRetorno(r) {
  const tr = el('tr');
  const p = pacientePorId(r.paciente_id);
  tr.append(el('td', 'hora-retorno', hora(r.inicio)));
  const tdNome = el('td', 'nome', nomeDoPaciente(r.paciente_id));
  if (r.observacao) tdNome.append(el('div', 'obs-retorno', r.observacao));
  tr.append(tdNome, el('td', null, r.tipo));
  const tdSt = el('td');
  tdSt.append(el('span', 'selo-status st-' + r.status, STATUS[r.status] || r.status));
  tr.append(tdSt);

  const acoes = el('td', 'acoes');
  const botao = (texto, classe, fn, titulo) => { const b = el('button', 'btn btn-pequeno ' + classe, texto); b.type = 'button'; if (titulo) b.title = titulo; b.addEventListener('click', fn); acoes.append(b); return b; };
  if (r.status === 'agendado') {
    if (p) botao('Lembrar', '', () => abrirWhatsApp(p, AgendaLogica.mensagemLembrete({ nome: p.nome, inicio: r.inicio, profissional })), 'Abre o WhatsApp com a mensagem de lembrete');
    botao('Realizado', '', () => mudarStatus(r, 'realizado'));
    botao('Faltou', '', () => mudarStatus(r, 'faltou'));
    botao('Cancelar', '', () => mudarStatus(r, 'cancelado'));
  }
  botao('Editar', '', () => abrirFormulario(r));
  botao('Excluir', 'btn-perigo', () => excluir(r));
  tr.append(acoes);
  return tr;
}

// ---------- WhatsApp ----------
function abrirWhatsApp(paciente, mensagem) {
  const link = AgendaLogica.linkWhatsApp(paciente.telefone, mensagem);
  if (!link) { avisar('O telefone deste paciente está vazio ou inválido. Edite o cadastro do paciente.'); return; }
  window.open(link, '_blank', 'noopener');
}

// ---------- Baixa e exclusão ----------
async function mudarStatus(r, status) {
  const { error } = await db.from('retornos').update({ status, atualizado_em: new Date().toISOString() }).eq('id', r.id);
  if (error) { console.error(error); avisar('Não foi possível atualizar.'); return; }
  r.status = status;
  avisar(`Retorno marcado como “${STATUS[status].toLowerCase()}”.`);
  desenhar();
  // Ao dar baixa, pergunta pelo próximo retorno (se o paciente ainda estiver sem nenhum).
  if (status === 'realizado' || status === 'faltou') {
    const semFuturo = AgendaLogica.semRetorno(pacientes, retornos).some((p) => p.id === r.paciente_id);
    if (semFuturo && confirm(`Agendar o próximo retorno de ${nomeDoPaciente(r.paciente_id)}?`)) {
      const sugestao = new Date(r.inicio);
      sugestao.setDate(sugestao.getDate() + DIAS_PARA_PROXIMO);
      abrirFormulario(null, r.paciente_id, sugestao);
    }
  }
}

async function excluir(r) {
  if (!confirm(`Excluir o retorno de ${nomeDoPaciente(r.paciente_id)} em ${dataCurta(new Date(r.inicio))}? Essa ação não pode ser desfeita.`)) return;
  const { error } = await db.from('retornos').delete().eq('id', r.id);
  if (error) { console.error(error); avisar('Não foi possível excluir.'); return; }
  retornos = retornos.filter((x) => x.id !== r.id);
  avisar('Retorno excluído.');
  desenhar();
}

// ---------- Formulário ----------
function abrirFormulario(r, pacienteId, sugestaoData, semHora) {
  editandoId = r ? r.id : null;
  $('janela-titulo').textContent = r ? 'Editar retorno' : 'Novo retorno';
  $('erro').textContent = '';
  const sel = $('r-paciente');
  sel.replaceChildren();
  const atuais = pacientes.filter((p) => p.ativo || (r && p.id === r.paciente_id));
  sel.append(new Option('Escolha o paciente', ''));
  atuais.forEach((p) => sel.append(new Option(p.nome, p.id)));
  sel.value = r ? r.paciente_id : (pacienteId || '');

  const d = r ? new Date(r.inicio) : (sugestaoData || null);
  $('r-data').value = d ? dataISO(d) : '';
  $('r-hora').value = d && !semHora ? horaISO(d) : '';
  $('r-tipo').value = r ? r.tipo : 'Retorno';
  $('campo-status').hidden = !r;
  $('r-status').value = r ? r.status : 'agendado';
  $('r-obs').value = r && r.observacao ? r.observacao : '';
  janela.showModal();
}

async function salvar(e) {
  e.preventDefault();
  $('erro').textContent = '';
  const pacienteId = $('r-paciente').value;
  if (!pacienteId) { $('erro').textContent = 'Escolha o paciente.'; return; }
  const inicio = AgendaLogica.combinarDataHora($('r-data').value, $('r-hora').value);
  if (!inicio) { $('erro').textContent = 'Informe a data e a hora.'; return; }
  const status = editandoId ? $('r-status').value : 'agendado';

  if (status === 'agendado') {
    if (inicio.getTime() < Date.now() && !confirm('Essa data e hora já passaram. Salvar assim mesmo?')) return;
    const outro = AgendaLogica.conflito(retornos, inicio, editandoId);
    if (outro && !confirm(`Já existe um retorno perto desse horário (${nomeDoPaciente(outro.paciente_id)}, às ${hora(outro.inicio)}). Agendar mesmo assim?`)) return;
  }

  const dados = {
    paciente_id: pacienteId,
    inicio: inicio.toISOString(),
    tipo: TIPOS.includes($('r-tipo').value) ? $('r-tipo').value : 'Retorno',
    status,
    observacao: $('r-obs').value.trim() || null,
    atualizado_em: new Date().toISOString(),
  };
  $('btn-salvar').disabled = true;
  const resposta = editandoId
    ? await db.from('retornos').update(dados).eq('id', editandoId)
    : await db.from('retornos').insert(dados);
  $('btn-salvar').disabled = false;
  if (resposta.error) {
    console.error(resposta.error);
    $('erro').textContent = 'Não foi possível salvar. Tente novamente.';
    return;
  }
  janela.close();
  avisar(editandoId ? 'Retorno atualizado.' : 'Retorno agendado.');
  await carregar();
}
