// Financeiro: cobranças (consulta avulsa ou pacote), pagamentos, pendências e cobrança pelo WhatsApp.
'use strict';

const $ = (id) => document.getElementById(id);
const F = FinanceiroLogica;
const FORMAS = ['Pix', 'Dinheiro', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Convênio', 'Outro'];

let pacientes = [];
let cobrancas = [];
let pagamentos = [];
let profissional = '';
let editandoId = null;
let pagandoId = null;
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
const hojeISO = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const dataBR = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const pacientePorId = (id) => pacientes.find((p) => p.id === id) || null;
const nomeDoPaciente = (id) => (pacientePorId(id) || { nome: '(paciente removido)' }).nome;
const ROTULOS = { pendente: 'Pendente', parcial: 'Parcial', vencida: 'Vencida', pago: 'Pago' };

(async function iniciar() {
  const sessao = await exigirLogin();
  if (!sessao) return;
  $('btn-sair').addEventListener('click', sair);
  $('btn-novo').addEventListener('click', () => abrirCobranca(null));
  $('btn-cob-cancelar').addEventListener('click', () => $('janela-cobranca').close());
  $('btn-pg-fechar').addEventListener('click', () => $('janela-pagamento').close());
  $('form-cobranca').addEventListener('submit', salvarCobranca);
  $('form-pagamento').addEventListener('submit', salvarPagamento);
  $('c-tipo').addEventListener('change', () => { $('campo-sessoes').hidden = $('c-tipo').value !== 'pacote'; });
  ['f-paciente', 'f-situacao', 'f-mes'].forEach((id) => $(id).addEventListener('change', desenhar));
  FORMAS.forEach((f) => $('p-forma').append(new Option(f, f)));
  $('f-mes').value = hojeISO().slice(0, 7);

  try {
    const { data: pf } = await db.from('perfil_profissional').select('nome').maybeSingle();
    profissional = (pf && pf.nome) || '';
  } catch (e) { profissional = ''; }

  if (await carregar()) {
    const pre = new URLSearchParams(location.search).get('paciente');
    if (pre && pacientePorId(pre)) $('f-paciente').value = pre;
    desenhar();
  }
})();

async function carregar() {
  const [rp, rc, rg] = await Promise.all([
    db.from('pacientes').select('id, nome, telefone, ativo').order('nome'),
    db.from('cobrancas').select('*').order('criado_em', { ascending: false }),
    db.from('pagamentos').select('*').order('data_pagamento'),
  ]);
  if (rp.error || rc.error || rg.error) {
    console.error(rp.error || rc.error || rg.error);
    $('erro-pagina').textContent = 'Não foi possível carregar o financeiro. Confira se o SQL financeiro.sql foi executado no Supabase.';
    return false;
  }
  pacientes = rp.data;
  cobrancas = rc.data;
  pagamentos = rg.data;
  const filtro = $('f-paciente');
  const atual = filtro.value;
  filtro.replaceChildren(new Option('Todos os pacientes', ''), ...pacientes.map((p) => new Option(p.nome, p.id)));
  filtro.value = atual;
  return true;
}

function linhas() {
  const hoje = hojeISO();
  return cobrancas.map((c) => {
    const pgs = pagamentos.filter((p) => p.cobranca_id === c.id);
    return { cobranca: c, pagamentos: pgs, ...F.situacao(c, pgs, hoje) };
  });
}

function desenhar() {
  const todas = linhas();
  const filtro = { paciente: $('f-paciente').value, situacao: $('f-situacao').value };
  const visiveis = F.filtrar(todas, filtro).sort((a, b) => {
    const va = a.cobranca.vencimento || '9999-12-31';
    const vb = b.cobranca.vencimento || '9999-12-31';
    return filtro.situacao === 'abertas' || filtro.situacao === 'vencidas' ? va.localeCompare(vb) : 0;
  });
  desenharResumo(F.totais(F.filtrar(todas, { paciente: filtro.paciente, situacao: 'todas' }), $('f-mes').value || hojeISO().slice(0, 7)));

  const corpo = $('lista');
  corpo.replaceChildren();
  $('vazio').hidden = visiveis.length > 0;
  visiveis.forEach((l) => corpo.append(linhaDe(l)));
}

function desenharResumo(t) {
  const area = $('resumo');
  area.replaceChildren();
  const metrica = (rotulo, valor, detalhe, alerta) => {
    const caixa = el('div', 'metrica' + (alerta ? ' metrica-alerta' : ''));
    caixa.append(el('span', 'metrica-rotulo', rotulo), el('strong', 'metrica-valor', valor));
    if (detalhe) caixa.append(el('span', 'metrica-detalhe', detalhe));
    area.append(caixa);
  };
  metrica('Recebido no mês', F.formatar(t.recebidoNoMes));
  metrica('A receber', F.formatar(t.aReceber), 'Tudo que está em aberto');
  metrica('Vencido', F.formatar(t.vencido), t.qtdVencidas ? `${t.qtdVencidas} cobrança(s) vencida(s)` : 'Nada vencido', t.vencido > 0);
}

function linhaDe(l) {
  const c = l.cobranca;
  const p = pacientePorId(c.paciente_id);
  const tr = el('tr');
  tr.append(el('td', null, dataBR(c.vencimento)), el('td', null, nomeDoPaciente(c.paciente_id)));

  const tdDesc = el('td', null, c.descricao);
  if (c.tipo === 'pacote' && c.sessoes_total) {
    const linha = el('div', 'sessoes-linha');
    const mudar = (delta) => mudarSessoes(c, delta);
    const menos = el('button', 'btn btn-pequeno', '−'); menos.type = 'button'; menos.title = 'Desfazer uma consulta usada';
    const mais = el('button', 'btn btn-pequeno', '+1'); mais.type = 'button'; mais.title = 'Marcar uma consulta como usada';
    menos.disabled = c.sessoes_usadas <= 0;
    mais.disabled = c.sessoes_usadas >= c.sessoes_total;
    menos.addEventListener('click', () => mudar(-1));
    mais.addEventListener('click', () => mudar(1));
    linha.append(el('span', null, `${c.sessoes_usadas} de ${c.sessoes_total} consultas usadas`), menos, mais);
    tdDesc.append(linha);
  }
  tr.append(tdDesc, el('td', 'num', F.formatar(l.valor)), el('td', 'num', F.formatar(l.pago)), el('td', 'num', F.formatar(l.saldo)));

  const tdSt = el('td');
  tdSt.append(el('span', 'selo-status st-' + l.status, ROTULOS[l.status]));
  tr.append(tdSt);

  const acoes = el('td', 'acoes');
  const botao = (texto, classe, fn, titulo) => { const b = el('button', 'btn btn-pequeno ' + classe, texto); b.type = 'button'; if (titulo) b.title = titulo; b.addEventListener('click', fn); acoes.append(b); };
  botao(l.saldo > 0 ? 'Pagamento' : 'Pagamentos', '', () => abrirPagamento(c.id), 'Registrar ou ver pagamentos');
  if (l.saldo > 0 && p) {
    botao('Cobrar', '', () => cobrar(p, l), 'Abre o WhatsApp com a mensagem de cobrança');
  }
  botao('Editar', '', () => abrirCobranca(c));
  botao('Excluir', 'btn-perigo', () => excluirCobranca(c, l));
  tr.append(acoes);
  return tr;
}

function cobrar(p, l) {
  const url = AgendaLogica.linkWhatsApp(p.telefone, F.mensagemCobranca({
    nome: AgendaLogica.primeiroNome(p.nome), descricao: l.cobranca.descricao, saldo: l.saldo, vencimento: l.cobranca.vencimento, profissional,
  }));
  if (!url) { avisar('O telefone deste paciente está vazio ou inválido. Corrija no cadastro.'); return; }
  window.open(url, '_blank', 'noopener');
}

async function mudarSessoes(c, delta) {
  const novo = c.sessoes_usadas + delta;
  if (novo < 0 || novo > c.sessoes_total) return;
  const { error } = await db.from('cobrancas').update({ sessoes_usadas: novo }).eq('id', c.id);
  if (error) { console.error(error); avisar('Não foi possível atualizar as consultas do pacote.'); return; }
  c.sessoes_usadas = novo;
  desenhar();
}

// ---------- Cobrança ----------
function abrirCobranca(c) {
  editandoId = c ? c.id : null;
  $('cob-titulo').textContent = c ? 'Editar cobrança' : 'Nova cobrança';
  $('erro-cobranca').textContent = '';
  $('c-paciente').replaceChildren(...pacientes.filter((p) => p.ativo || (c && c.paciente_id === p.id)).map((p) => new Option(p.nome, p.id)));
  const pre = $('f-paciente').value;
  $('c-paciente').value = c ? c.paciente_id : (pre || ($('c-paciente').options[0] || {}).value || '');
  $('c-tipo').value = c ? c.tipo : 'consulta';
  $('campo-sessoes').hidden = $('c-tipo').value !== 'pacote';
  $('c-sessoes').value = c && c.sessoes_total ? c.sessoes_total : '';
  $('c-descricao').value = c ? c.descricao : '';
  $('c-valor').value = c ? F.paraCampo(F.centavos(c.valor)) : '';
  $('c-venc').value = c && c.vencimento ? c.vencimento : '';
  $('janela-cobranca').showModal();
}

async function salvarCobranca(e) {
  e.preventDefault();
  const erro = (t) => { $('erro-cobranca').textContent = t; };
  erro('');
  const paciente = $('c-paciente').value;
  const tipo = $('c-tipo').value;
  const descricao = $('c-descricao').value.trim();
  const valor = F.lerValor($('c-valor').value);
  const sessoes = $('c-sessoes').value ? Number($('c-sessoes').value) : null;
  if (!paciente) return erro('Escolha o paciente.');
  if (!descricao) return erro('Escreva uma descrição.');
  if (!valor || valor <= 0) return erro('Informe o valor, por exemplo 150,00.');
  if (tipo === 'pacote' && (!Number.isInteger(sessoes) || sessoes < 1 || sessoes > 200)) return erro('Informe quantas consultas tem o pacote (de 1 a 200).');
  const atual = editandoId ? cobrancas.find((c) => c.id === editandoId) : null;
  if (atual) {
    const pago = pagamentos.filter((p) => p.cobranca_id === atual.id).reduce((s, p) => s + F.centavos(p.valor), 0);
    if (valor < pago) return erro(`Já foram pagos ${F.formatar(pago)}; o valor não pode ser menor que isso.`);
    if (tipo === 'pacote' && sessoes < atual.sessoes_usadas) return erro('O pacote não pode ter menos consultas do que as já usadas.');
  }
  const dados = {
    paciente_id: paciente, tipo, descricao, valor: valor / 100,
    vencimento: $('c-venc').value || null,
    sessoes_total: tipo === 'pacote' ? sessoes : null,
  };
  $('btn-cob-salvar').disabled = true;
  const r = editandoId
    ? await db.from('cobrancas').update(dados).eq('id', editandoId)
    : await db.from('cobrancas').insert(dados);
  $('btn-cob-salvar').disabled = false;
  if (r.error) { console.error(r.error); return erro('Não foi possível salvar a cobrança.'); }
  $('janela-cobranca').close();
  await carregar();
  desenhar();
  avisar('Cobrança salva.');
}

async function excluirCobranca(c, l) {
  const aviso = l.pagamentos.length ? ` Os ${l.pagamentos.length} pagamento(s) registrados nela também serão apagados.` : '';
  if (!confirm(`Excluir a cobrança "${c.descricao}"?${aviso} Essa ação não pode ser desfeita.`)) return;
  const { error } = await db.from('cobrancas').delete().eq('id', c.id);
  if (error) { console.error(error); avisar('Não foi possível excluir a cobrança.'); return; }
  await carregar();
  desenhar();
  avisar('Cobrança excluída.');
}

// ---------- Pagamentos ----------
function abrirPagamento(id) {
  pagandoId = id;
  $('erro-pagamento').textContent = '';
  desenharPagamentos();
  $('p-data').value = hojeISO();
  $('p-obs').value = '';
  $('p-forma').value = FORMAS[0];
  $('janela-pagamento').showModal();
}

function desenharPagamentos() {
  const c = cobrancas.find((x) => x.id === pagandoId);
  const l = linhas().find((x) => x.cobranca.id === pagandoId);
  $('pg-resumo').textContent = `${nomeDoPaciente(c.paciente_id)} · ${c.descricao} · valor ${F.formatar(l.valor)} · pago ${F.formatar(l.pago)} · saldo ${F.formatar(l.saldo)}`;
  const lista = $('pg-lista');
  lista.replaceChildren();
  l.pagamentos.forEach((p) => {
    const linha = el('div', 'pg-linha');
    const texto = `${dataBR(p.data_pagamento)} · ${F.formatar(F.centavos(p.valor))} · ${p.forma}` + (p.obs ? ` · ${p.obs}` : '');
    const apagar = el('button', 'btn btn-pequeno btn-perigo', 'Remover');
    apagar.type = 'button';
    apagar.addEventListener('click', () => removerPagamento(p));
    linha.append(el('span', null, texto), apagar);
    lista.append(linha);
  });
  $('pg-novo').hidden = l.saldo <= 0;
  $('btn-pg-salvar').hidden = l.saldo <= 0;
  $('p-valor').value = l.saldo > 0 ? F.paraCampo(l.saldo) : '';
}

async function salvarPagamento(e) {
  e.preventDefault();
  const erro = (t) => { $('erro-pagamento').textContent = t; };
  erro('');
  const l = linhas().find((x) => x.cobranca.id === pagandoId);
  const valor = F.lerValor($('p-valor').value);
  if (!$('p-data').value) return erro('Informe a data do pagamento.');
  if (!valor || valor <= 0) return erro('Informe o valor recebido, por exemplo 150,00.');
  if (valor > l.saldo) return erro(`O valor é maior que o saldo em aberto (${F.formatar(l.saldo)}).`);
  $('btn-pg-salvar').disabled = true;
  const { error } = await db.from('pagamentos').insert({
    cobranca_id: pagandoId, data_pagamento: $('p-data').value, valor: valor / 100, forma: $('p-forma').value, obs: $('p-obs').value.trim() || null,
  });
  $('btn-pg-salvar').disabled = false;
  if (error) { console.error(error); return erro('Não foi possível registrar o pagamento.'); }
  await carregar();
  desenhar();
  abrirPagamento(pagandoId);
  avisar('Pagamento registrado.');
}

async function removerPagamento(p) {
  if (!confirm(`Remover o pagamento de ${F.formatar(F.centavos(p.valor))} de ${dataBR(p.data_pagamento)}?`)) return;
  const { error } = await db.from('pagamentos').delete().eq('id', p.id);
  if (error) { console.error(error); $('erro-pagamento').textContent = 'Não foi possível remover o pagamento.'; return; }
  await carregar();
  desenhar();
  desenharPagamentos();
}
