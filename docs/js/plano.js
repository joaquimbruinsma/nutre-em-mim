// Plano alimentar de um paciente: lista de planos, editor com busca na TACO, totais e impressão.
'use strict';

const $ = (id) => document.getElementById(id);
const REFEICOES_PADRAO = [
  ['Café da manhã', '07:00'], ['Lanche da manhã', '10:00'], ['Almoço', '12:30'],
  ['Lanche da tarde', '16:00'], ['Jantar', '19:30'], ['Ceia', '21:30'],
];

let paciente = null;
let tacoMeta = null;
let tacoPreparado = [];
let ibgePreparado = [];
let ibgeFonte = '';
let indice = [];
let mapa = new Map();
let proprios = [];
let planos = [];
let plano = null;          // plano aberto no editor
let sujo = false;          // há alterações não salvas
let linhas = [];           // referências às linhas de itens da tela (para atualizar números sem redesenhar)
let subtotais = [];
let focoNovo = null;
let temporizador;
let medidasDados = null;   // medidas caseiras do IBGE (preparadas para busca)
let medidasFonte = '';
let subst = null;          // lista de substituição de alimentos
let perfil = null;         // perfil profissional (cabeçalho da impressão)
const cacheMedidas = new Map();

// ---------- Utilidades ----------
function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}
function fmt(v, casas = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}
function dataBR(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}
function hojeISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function num(texto) {
  const t = String(texto ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}
function idCurto() { return 'r' + Math.random().toString(36).slice(2, 9); }
function avisar(texto) {
  const e = $('aviso');
  e.textContent = texto;
  e.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => (e.hidden = true), 3500);
}
function erroPagina(texto) {
  $('erro-pagina').textContent = texto;
  $('conteudo').hidden = true;
}
const resolver = (ref) => mapa.get(ref) || null;

// ---------- Início ----------
(async function iniciar() {
  const sessao = await exigirLogin();
  if (!sessao) return;
  $('btn-sair').addEventListener('click', sair);

  const id = new URLSearchParams(location.search).get('paciente');
  if (!id || !/^[0-9a-fA-F-]{36}$/.test(id)) {
    erroPagina('Paciente não informado. Volte à lista e use o botão “Plano”.');
    return;
  }
  const { data, error } = await db.from('pacientes').select('*').eq('id', id).maybeSingle();
  if (error || !data) {
    if (error) console.error(error);
    erroPagina('Não foi possível abrir este paciente.');
    return;
  }
  paciente = data;

  try {
    const resp = await fetch('data/taco.json');
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    tacoMeta = await resp.json();
    tacoPreparado = Nutricao.prepararTaco(tacoMeta.alimentos);
  } catch (e) {
    console.error(e);
    erroPagina('Não foi possível carregar a tabela de alimentos (TACO). Abra o sistema pelo endereço do site ou pelo Live Server.');
    return;
  }

  try {
    const ri = await fetch('data/ibge.json');
    if (ri.ok) { const ib = await ri.json(); ibgePreparado = Nutricao.prepararIbge(ib.alimentos); ibgeFonte = ib.fonte; }
  } catch (e) { console.error('ibge', e); }
  try {
    const rm = await fetch('data/medidas.json');
    if (rm.ok) { const md = await rm.json(); medidasDados = Nutricao.prepararMedidas(md); medidasFonte = md.fonte; }
  } catch (e) { console.error('medidas', e); }
  try {
    const rs = await fetch('data/substituicoes.json');
    if (rs.ok) subst = await rs.json();
  } catch (e) { console.error('substituições', e); }
  try {
    const { data: pf } = await db.from('perfil_profissional').select('*').maybeSingle();
    perfil = pf || null;
  } catch (e) { perfil = null; }

  $('conteudo').hidden = false;
  $('paciente-info').textContent = paciente.nome;
  $('fonte-taco').textContent = 'Fonte dos dados nutricionais: ' + tacoMeta.fonte + ' Valores por 100 g de alimento.' + (ibgeFonte ? ' Alimentos do IBGE: ' + ibgeFonte : '') + (medidasFonte ? ' Medidas caseiras: ' + medidasFonte : '');

  await carregarProprios();
  await carregarPlanos();

  $('btn-novo-plano').addEventListener('click', () => abrirEditor(null));
  $('btn-nova-refeicao').addEventListener('click', adicionarRefeicao);
  $('btn-salvar-plano').addEventListener('click', salvarPlano);
  $('btn-imprimir').addEventListener('click', imprimir);
  $('btn-fechar').addEventListener('click', fecharEditor);
  ['p-nome', 'p-data', 'p-obs'].forEach((i) => $(i).addEventListener('input', lerCabecalho));
  $('form-ref').addEventListener('submit', salvarRef);
  $('btn-ref-cancelar').addEventListener('click', () => $('janela-ref').close());
  $('btn-ref-limpar').addEventListener('click', limparRef);
  $('btn-carregar-peso').addEventListener('click', carregarPesoAvaliacao);
  document.querySelectorAll('input[name="r-modo"]').forEach((r) => r.addEventListener('change', () => trocarModo(r.value)));
  ['r-peso', 'r-kcal', 'r-prot', 'r-carb', 'r-lip'].forEach((i) => $(i).addEventListener('input', atualizarTotalRef));
  $('btn-nutri-fechar').addEventListener('click', () => $('janela-nutri').close());
  $('btn-trocas-cancelar').addEventListener('click', () => $('janela-trocas').close());
  $('btn-trocas-adicionar').addEventListener('click', adicionarTrocas);
  $('trocas-busca').addEventListener('input', desenharListaTrocas);
  $('trocas-grupo').addEventListener('change', desenharListaTrocas);
  window.addEventListener('beforeunload', (e) => { if (sujo) { e.preventDefault(); e.returnValue = ''; } });
})();

// ---------- Dados ----------
function reconstruirIndice() {
  indice = [...tacoPreparado, ...ibgePreparado, ...proprios.map(Nutricao.prepararProprio)];
  mapa = new Map(indice.map((a) => [a.ref, a]));
}

async function carregarProprios() {
  const { data, error } = await db.from('alimentos_proprios').select('*').order('nome');
  if (error) {
    console.error(error);
    avisar('Não foi possível carregar os alimentos próprios (rode o SQL do plano alimentar no Supabase).');
    proprios = [];
  } else {
    proprios = data;
  }
  reconstruirIndice();
}

async function carregarPlanos() {
  const { data, error } = await db.from('planos').select('*').eq('paciente_id', paciente.id).order('data_plano', { ascending: false });
  if (error) {
    console.error(error);
    avisar('Não foi possível carregar os planos (rode o SQL do plano alimentar no Supabase).');
    planos = [];
  } else {
    planos = data;
  }
  desenharLista();
}

// ---------- Lista de planos ----------
function desenharLista() {
  const corpo = $('lista-planos');
  corpo.replaceChildren();
  planos.forEach((p) => {
    const r = Nutricao.totais((p.conteudo && p.conteudo.refeicoes) || [], resolver);
    const tr = el('tr');
    tr.append(el('td', 'nome', p.nome), el('td', null, dataBR(p.data_plano)), el('td', null, fmt(r.total.kcal, 0) + ' kcal'));
    const acoes = el('td', 'acoes');
    const abrir = el('button', 'btn btn-pequeno', 'Abrir');
    abrir.addEventListener('click', () => abrirEditor(p));
    const dup = el('button', 'btn btn-pequeno', 'Duplicar');
    dup.addEventListener('click', () => duplicar(p));
    const apagar = el('button', 'btn btn-pequeno btn-perigo', 'Excluir');
    apagar.addEventListener('click', () => excluir(p));
    acoes.append(abrir, dup, apagar);
    tr.append(acoes);
    corpo.append(tr);
  });
  $('planos-vazio').hidden = planos.length > 0;
}

async function duplicar(p) {
  const copia = {
    paciente_id: paciente.id,
    nome: (p.nome + ' (cópia)').slice(0, 120),
    data_plano: hojeISO(),
    metas: p.metas || {},
    conteudo: p.conteudo || { refeicoes: [] },
    observacoes: p.observacoes,
  };
  const { error } = await db.from('planos').insert(copia);
  if (error) { console.error(error); avisar('Não foi possível duplicar o plano.'); return; }
  avisar('Plano duplicado.');
  await carregarPlanos();
}

async function excluir(p) {
  if (!confirm(`Excluir o plano "${p.nome}"? Essa ação não pode ser desfeita.`)) return;
  const { error } = await db.from('planos').delete().eq('id', p.id);
  if (error) { console.error(error); avisar('Não foi possível excluir o plano.'); return; }
  if (plano && plano.id === p.id) fecharEditor(true);
  avisar('Plano excluído.');
  await carregarPlanos();
}

// ---------- Editor ----------
function abrirEditor(p) {
  if (sujo && !confirm('Há alterações não salvas no plano aberto. Descartar e continuar?')) return;
  if (p) {
    const c = JSON.parse(JSON.stringify(p.conteudo || { refeicoes: [] }));
    plano = {
      id: p.id, nome: p.nome, data_plano: p.data_plano, metas: p.metas || {}, observacoes: p.observacoes || '',
      refeicoes: (c.refeicoes || []).map((r) => ({ id: r.id || idCurto(), nome: r.nome || '', horario: r.horario || '', obs: r.obs || '', itens: (r.itens || []).map(normalizarItem) })),
      gruposTrocas: c.trocas && c.trocas.v === 2 && Array.isArray(c.trocas.grupos) ? c.trocas.grupos : [],
      atualizadoEm: p.atualizado_em || null,
    };
  } else {
    plano = {
      id: null, nome: '', data_plano: hojeISO(), metas: {}, observacoes: '',
      refeicoes: REFEICOES_PADRAO.map(([nome, horario]) => ({ id: idCurto(), nome, horario, obs: '', itens: [] })),
      gruposTrocas: [],
      atualizadoEm: null,
    };
  }
  sujo = false;
  $('editor-titulo').textContent = p ? 'Editar plano' : 'Novo plano';
  $('erro-plano').textContent = '';
  $('p-nome').value = plano.nome;
  $('p-data').value = plano.data_plano;
  $('p-obs').value = plano.observacoes;
  $('secao-editor').hidden = false;
  renderizarRefeicoes();
  montarTrocas();
  $('secao-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function fecharEditor(forcar) {
  if (forcar !== true && sujo && !confirm('Há alterações não salvas. Fechar mesmo assim?')) return;
  plano = null;
  sujo = false;
  $('secao-editor').hidden = true;
}

function lerCabecalho() {
  if (!plano) return;
  plano.nome = $('p-nome').value;
  plano.data_plano = $('p-data').value;
  plano.observacoes = $('p-obs').value;
  sujo = true;
  atualizarNumeros();
}

function adicionarRefeicao() {
  plano.refeicoes.push({ id: idCurto(), nome: 'Nova refeição', horario: '', obs: '', itens: [] });
  sujo = true;
  renderizarRefeicoes();
}

function renderizarRefeicoes() {
  const caixa = $('refeicoes');
  caixa.replaceChildren();
  linhas = [];
  subtotais = [];
  plano.refeicoes.forEach((ref, ri) => caixa.append(cartaoRefeicao(ref, ri)));
  atualizarNumeros();
  if (focoNovo) {
    const alvo = linhas.find((l) => l.ri === focoNovo.ri && l.ii === focoNovo.ii);
    if (alvo) { alvo.entradaQ.focus(); alvo.entradaQ.select(); }
    focoNovo = null;
  }
}

function cartaoRefeicao(ref, ri) {
  const cartao = el('div', 'cartao refeicao');

  const cab = el('div', 'refeicao-cab');
  const nome = document.createElement('input');
  nome.type = 'text'; nome.maxLength = 80; nome.value = ref.nome; nome.className = 'refeicao-nome';
  nome.setAttribute('aria-label', 'Nome da refeição');
  nome.addEventListener('input', () => { ref.nome = nome.value; sujo = true; atualizarNumeros(); });
  const hora = document.createElement('input');
  hora.type = 'time'; hora.value = ref.horario || ''; hora.className = 'refeicao-hora';
  hora.setAttribute('aria-label', 'Horário');
  hora.addEventListener('input', () => { ref.horario = hora.value; sujo = true; atualizarNumeros(); });
  const sub = el('span', 'refeicao-sub', '0 kcal');
  subtotais[ri] = sub;
  const sobe = el('button', 'btn btn-pequeno', '↑');
  sobe.type = 'button'; sobe.title = 'Subir refeição'; sobe.disabled = ri === 0;
  sobe.addEventListener('click', () => mover(ri, -1));
  const desce = el('button', 'btn btn-pequeno', '↓');
  desce.type = 'button'; desce.title = 'Descer refeição'; desce.disabled = ri === plano.refeicoes.length - 1;
  desce.addEventListener('click', () => mover(ri, 1));
  const remover = el('button', 'btn btn-pequeno btn-perigo', 'Remover');
  remover.type = 'button';
  remover.addEventListener('click', () => {
    if (ref.itens.length && !confirm(`Remover "${ref.nome}" e os ${ref.itens.length} alimento(s) dela?`)) return;
    plano.refeicoes.splice(ri, 1);
    sujo = true;
    renderizarRefeicoes();
  });
  cab.append(nome, hora, sub, sobe, desce, remover);
  cartao.append(cab);

  if (ref.itens.length) {
    const caixa = el('div', 'tabela-caixa');
    const tabela = el('table', 'tabela-itens');
    const thead = el('thead');
    const trh = el('tr');
    ['Alimento', 'Quantidade e medida', 'Gramas', 'kcal', 'P (g)', 'C (g)', 'L (g)', ''].forEach((t) => trh.append(el('th', null, t)));
    thead.append(trh);
    const corpo = el('tbody');
    ref.itens.forEach((it, ii) => { normalizarItem(it, true); corpo.append(linhaItem(ref, ri, it, ii)); });
    tabela.append(thead, corpo);
    caixa.append(tabela);
    cartao.append(caixa);
  } else {
    cartao.append(el('p', 'nota', 'Nenhum alimento ainda. Use a busca abaixo.'));
  }

  cartao.append(campoBusca(ref, ri));
  const obs = document.createElement('input');
  obs.type = 'text'; obs.maxLength = 300; obs.value = ref.obs || ''; obs.placeholder = 'Observação da refeição (opcional)';
  obs.className = 'refeicao-obs'; obs.setAttribute('aria-label', 'Observação da refeição');
  obs.addEventListener('input', () => { ref.obs = obs.value; sujo = true; });
  cartao.append(obs);
  return cartao;
}

function mover(ri, delta) {
  const alvo = ri + delta;
  if (alvo < 0 || alvo >= plano.refeicoes.length) return;
  [plano.refeicoes[ri], plano.refeicoes[alvo]] = [plano.refeicoes[alvo], plano.refeicoes[ri]];
  sujo = true;
  renderizarRefeicoes();
}

// Garante os campos novos (quantidade, medida, gramas por medida, trocas). Itens antigos só tinham gramas.
function normalizarItem(it, noLugar) {
  const novo = noLugar ? it : { ...it };
  if (!novo.un) { novo.un = 'g'; novo.qtd = Number(novo.g) || 0; novo.gu = 1; }
  novo.qtd = Number(novo.qtd) || 0;
  novo.gu = Number(novo.gu) || (novo.un === 'g' ? 1 : 0);
  novo.trocas = novo.trocas || '';
  novo.medida = novo.medida || '';
  novo.g = Nutricao.gramasDoItem(novo);
  return novo;
}
function novoItem(a) { return normalizarItem({ ref: a.ref, nome: a.n, un: 'g', qtd: 100, gu: 1 }); }
const valorBR = (v) => (typeof v === 'number' ? String(v).replace('.', ',') : '');

function sugestoesDe(it) {
  if (!medidasDados) return null;
  if (!cacheMedidas.has(it.ref)) cacheMedidas.set(it.ref, Nutricao.medidasPara(medidasDados, it.nome, undefined, mapa.get(it.ref)));
  return cacheMedidas.get(it.ref);
}

function linhaItem(ref, ri, it, ii) {
  const tr = el('tr');
  const alimento = resolver(it.ref);

  // Alimento + "Pode trocar por"
  const tdNome = el('td', 'nome');
  tdNome.append(el('div', 'item-nome', it.nome));
  if (!alimento) tdNome.append(el('div', 'aviso-item', 'Alimento não encontrado (foi removido?)'));
  const trocas = document.createElement('input');
  trocas.type = 'text'; trocas.maxLength = 600; trocas.value = it.trocas || ''; trocas.className = 'entrada-trocas';
  trocas.placeholder = 'Pode trocar por: (opcional)';
  trocas.setAttribute('aria-label', 'Pode trocar por, para ' + it.nome);
  trocas.addEventListener('input', () => { it.trocas = trocas.value; sujo = true; });
  tdNome.append(trocas);
  if (subst) {
    const bTrocas = el('button', 'btn btn-pequeno btn-trocas', 'Escolher da lista de substituição');
    bTrocas.type = 'button';
    bTrocas.addEventListener('click', () => abrirTrocas(it, trocas));
    tdNome.append(bTrocas);
  }
  tr.append(tdNome);

  // Quantidade digitada + medida em lista
  const sug = sugestoesDe(it);
  const tdQ = el('td', 'cel-qtd');
  const linhaQ = el('div', 'linha-qtd');
  const entradaQ = document.createElement('input');
  entradaQ.type = 'text'; entradaQ.inputMode = 'decimal'; entradaQ.className = 'entrada-g';
  entradaQ.value = it.qtd > 0 ? valorBR(it.qtd) : '';
  entradaQ.setAttribute('aria-label', 'Quantidade de ' + it.nome);
  const sel = document.createElement('select');
  sel.className = 'sel-medida';
  sel.setAttribute('aria-label', 'Medida de ' + it.nome);
  sel.append(new Option('g (gramas)', 'g'));
  if (sug) sug.medidas.forEach((m) => sel.append(new Option(`${m.tipo} (≈ ${Nutricao.rotuloQuantidade(m.g, 'g')})`, m.tipo)));
  sel.append(new Option('Outra medida…', '__outra'));
  let valorSel = 'g';
  if (it.un && it.un !== 'g') {
    const igual = sug && sug.medidas.find((m) => m.tipo === it.un && Math.abs(m.g - it.gu) < 0.01);
    valorSel = igual ? it.un : '__outra';
  }
  sel.value = valorSel;
  linhaQ.append(entradaQ, sel);
  tdQ.append(linhaQ);

  const cG = el('td', 'num');
  const cKcal = el('td', 'num'); const cP = el('td', 'num'); const cC = el('td', 'num'); const cL = el('td', 'num');

  entradaQ.addEventListener('input', () => {
    const v = num(entradaQ.value);
    it.qtd = Number.isFinite(v) && v > 0 ? v : 0;
    it.g = Nutricao.gramasDoItem(it);
    entradaQ.classList.toggle('invalido', entradaQ.value.trim() !== '' && !(v > 0));
    sujo = true;
    atualizarNumeros();
  });
  // Trocar a medida mantém os gramas e recalcula a quantidade (ex.: 100 g de arroz = 4 colheres de sopa).
  sel.addEventListener('change', () => {
    const gAtual = it.g;
    if (sel.value === 'g') {
      it.un = 'g'; it.gu = 1; it.qtd = gAtual > 0 ? Math.round(gAtual * 10) / 10 : it.qtd;
    } else if (sel.value === '__outra') {
      it.un = 'unidade'; it.qtd = 1; it.gu = gAtual > 0 ? Math.round(gAtual * 10) / 10 : 0;
    } else {
      const m = sug.medidas.find((x) => x.tipo === sel.value);
      it.un = m.tipo; it.gu = m.g; it.qtd = gAtual > 0 ? Math.round((gAtual / m.g) * 10) / 10 : 1;
    }
    it.g = Nutricao.gramasDoItem(it);
    sujo = true;
    focoNovo = { ri, ii };
    renderizarRefeicoes();
  });

  // Medida própria: nome e gramas por unidade digitados
  if (valorSel === '__outra') {
    const outra = el('div', 'medida-outra');
    const nomeM = document.createElement('input');
    nomeM.type = 'text'; nomeM.maxLength = 40; nomeM.value = it.un === 'g' ? '' : it.un; nomeM.placeholder = 'Medida (ex.: scoop)';
    nomeM.setAttribute('aria-label', 'Nome da medida');
    nomeM.addEventListener('input', () => { it.un = nomeM.value.trim() || 'unidade'; sujo = true; });
    const guIn = document.createElement('input');
    guIn.type = 'text'; guIn.inputMode = 'decimal'; guIn.value = it.gu > 0 ? valorBR(it.gu) : ''; guIn.placeholder = 'g por unidade';
    guIn.setAttribute('aria-label', 'Gramas por unidade da medida');
    guIn.addEventListener('input', () => {
      const v = num(guIn.value);
      it.gu = Number.isFinite(v) && v > 0 ? v : 0;
      it.g = Nutricao.gramasDoItem(it);
      guIn.classList.toggle('invalido', guIn.value.trim() !== '' && !(v > 0));
      sujo = true;
      atualizarNumeros();
    });
    outra.append(nomeM, guIn);
    tdQ.append(outra);
  }
  if (sug) {
    tdQ.append(el('div', 'ref-medida', (sug.exata ? 'Medidas do IBGE para este alimento' : sug.aproximada ? 'Referência aproximada (IBGE): ' + sug.referencia : 'Medidas (IBGE): ' + sug.referencia)));
  }
  tr.append(tdQ, cG, cKcal, cP, cC, cL);

  const tdX = el('td', 'acoes');
  const x = el('button', 'btn btn-pequeno btn-perigo', '✕');
  x.type = 'button'; x.title = 'Remover alimento'; x.setAttribute('aria-label', 'Remover ' + it.nome);
  x.addEventListener('click', () => { ref.itens.splice(ii, 1); sujo = true; renderizarRefeicoes(); });
  tdX.append(x); tr.append(tdX);

  linhas.push({ ri, ii, it, entradaQ, cG, cKcal, cP, cC, cL });
  return tr;
}

// ---------- Busca de alimentos ----------
function campoBusca(ref, ri) {
  const caixa = el('div', 'busca-alimento');
  const input = document.createElement('input');
  input.type = 'search'; input.placeholder = 'Buscar alimento para adicionar (ex.: arroz integral)';
  input.setAttribute('aria-label', 'Buscar alimento'); input.autocomplete = 'off';
  const lista = el('ul', 'resultados-busca');
  lista.hidden = true;
  let achados = [];
  let ativo = -1;

  function fechar() { lista.hidden = true; ativo = -1; }
  function marcar() { [...lista.children].forEach((li, i) => li.classList.toggle('ativo', i === ativo)); }
  function escolher(a) {
    if (!a) return;
    ref.itens.push(novoItem(a));
    sujo = true;
    focoNovo = { ri, ii: ref.itens.length - 1 };
    renderizarRefeicoes();
  }
  function mostrar() {
    achados = Nutricao.buscar(indice, input.value, 12);
    lista.replaceChildren();
    ativo = achados.length ? 0 : -1;
    if (!input.value.trim()) { fechar(); return; }
    if (!achados.length) {
      lista.append(el('li', 'sem-resultado', 'Nenhum alimento encontrado. Você pode cadastrar em “Alimentos próprios”.'));
    }
    achados.forEach((a, i) => {
      const li = el('li');
      li.append(el('span', 'res-nome', a.n));
      const detalhe = typeof a.kcal === 'number' ? fmt(a.kcal, 0) + ' kcal/100 g' : 'sem dados de energia';
      li.append(el('span', 'res-detalhe', (a.origem === 'proprio' ? 'própria · ' : a.origem === 'ibge' ? 'IBGE · ' : 'TACO · ') + detalhe));
      li.addEventListener('mousedown', (e) => { e.preventDefault(); escolher(a); });
      lista.append(li);
      if (i === 0) li.classList.add('ativo');
    });
    lista.hidden = false;
  }

  input.addEventListener('input', mostrar);
  input.addEventListener('focus', () => { if (input.value.trim()) mostrar(); });
  input.addEventListener('blur', () => setTimeout(fechar, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (achados.length) { ativo = (ativo + 1) % achados.length; marcar(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (achados.length) { ativo = (ativo - 1 + achados.length) % achados.length; marcar(); } }
    else if (e.key === 'Enter') { e.preventDefault(); escolher(achados[ativo >= 0 ? ativo : 0]); }
    else if (e.key === 'Escape') { fechar(); }
  });
  caixa.append(input, lista);
  return caixa;
}

// ---------- Números e totais ----------
function atualizarNumeros() {
  if (!plano) return;
  const r = Nutricao.totais(plano.refeicoes, resolver);

  linhas.forEach((l) => {
    l.cG.textContent = l.it.g > 0 ? fmt(l.it.g, Number.isInteger(l.it.g) ? 0 : 1) + ' g' : '—';
    const alimento = resolver(l.it.ref);
    if (!alimento) {
      [l.cKcal, l.cP, l.cC, l.cL].forEach((c) => (c.textContent = '—'));
      return;
    }
    const n = Nutricao.nutrientesDoItem(alimento, l.it.g);
    l.cKcal.textContent = n.semEnergia ? 'sem dados' : fmt(n.valores.kcal, 0);
    l.cKcal.classList.toggle('sem-dados', n.semEnergia);
    l.cP.textContent = fmt(n.valores.prot, 1);
    l.cC.textContent = fmt(n.valores.carb, 1);
    l.cL.textContent = fmt(n.valores.lip, 1);
  });
  subtotais.forEach((el_, i) => {
    if (el_ && r.porRefeicao[i]) el_.textContent = fmt(r.porRefeicao[i].kcal, 0) + ' kcal';
  });
  desenharPainel(r);
  GraficoRefeicoes.desenhar($('grafico-refeicoes'), plano.refeicoes, r.porRefeicao, r.total);
}

const NOME_MACRO = { prot: 'Proteínas', carb: 'Carboidratos', lip: 'Lipídios' };
const SIGLA_MACRO = { prot: 'PTN', carb: 'CHO', lip: 'LIP' };
const MACROS = ['prot', 'carb', 'lip'];
const valorCampo = (v) => (typeof v === 'number' ? String(v).replace('.', ',') : '');
const arred = (v, c) => Math.round(v * 10 ** c) / 10 ** c;
const NS_SVG = 'http://www.w3.org/2000/svg';

function criarSvg(nome, atributos) {
  const e = document.createElementNS(NS_SVG, nome);
  Object.entries(atributos).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
}

// Rosca com a distribuição das calorias (proteínas, carboidratos e lipídios) e a energia total no centro.
function desenharDonut(d, kcal) {
  const R = 52;
  const L = 2 * Math.PI * R;
  const svg = criarSvg('svg', { viewBox: '0 0 140 140', class: 'donut', role: 'img' });
  const partes = MACROS.map((k) => [k, d[k] || 0]);
  const soma = partes.reduce((t, [, v]) => t + v, 0);
  svg.setAttribute('aria-label', soma > 0
    ? 'Distribuição das calorias: ' + partes.map(([k, v]) => `${NOME_MACRO[k]} ${fmt(v, 0)}%`).join(', ')
    : 'Nenhum alimento no plano');
  svg.append(criarSvg('circle', { cx: 70, cy: 70, r: R, class: 'donut-trilho' }));
  if (soma > 0) {
    let acumulado = 0;
    partes.forEach(([k, v]) => {
      const len = (v / 100) * L;
      svg.append(criarSvg('circle', {
        cx: 70, cy: 70, r: R, class: 'donut-seg seg-' + k,
        'stroke-dasharray': `${len} ${L - len}`, 'stroke-dashoffset': -acumulado, transform: 'rotate(-90 70 70)',
      }));
      acumulado += len;
    });
  }
  const valor = criarSvg('text', { x: 70, y: 72, 'text-anchor': 'middle', class: 'donut-valor' });
  valor.textContent = fmt(kcal, 0);
  const un = criarSvg('text', { x: 70, y: 90, 'text-anchor': 'middle', class: 'donut-un' });
  un.textContent = 'kcal';
  svg.append(valor, un);
  return svg;
}

// Selo com a meta. Verde: dentro de 10% da meta. Seta: ↑ falta para a meta, ↓ passou da meta.
function selo(atual, alvo, texto) {
  const c = Nutricao.compararMeta(atual, alvo);
  const seta = c.direcao === 'abaixo' ? ' ↑' : c.direcao === 'acima' ? ' ↓' : '';
  const s = el('span', 'selo-meta ' + (c.dentro ? 'selo-ok' : 'selo-fora'), texto + seta);
  const dir = c.direcao === 'abaixo' ? 'abaixo da meta' : c.direcao === 'acima' ? 'acima da meta' : 'na meta';
  const tol = fmt(Nutricao.TOLERANCIA * 100, 0);
  s.title = `${dir} (${c.dentro ? 'dentro' : 'fora'} da tolerância de ${tol}%)`;
  s.setAttribute('aria-label', `Meta ${texto}: ${dir}, ${c.dentro ? 'dentro' : 'fora'} da tolerância de ${tol}%`);
  return s;
}

function desenharPainel(r) {
  const p = $('painel');
  p.replaceChildren();
  p.append(el('h2', null, 'Resumo de nutrientes'));
  const t = r.total;
  const m = (plano && plano.metas) || {};
  const peso = m.peso > 0 ? m.peso : null;
  const d = Nutricao.distribuicao(t);
  const a = Nutricao.alvos(m);

  p.append(desenharDonut(d, t.kcal));

  const tab = el('table', 'resumo-macros');
  tab.append(el('caption', 'so-leitor', 'Macronutrientes do plano e metas'));
  MACROS.forEach((k) => {
    const tr = el('tr');
    const c1 = el('td');
    const rot = el('span', 'rotulo-macro rot-' + k, SIGLA_MACRO[k]);
    rot.title = NOME_MACRO[k];
    c1.append(rot);
    tr.append(
      c1,
      el('td', 'num', peso ? fmt(t[k] / peso, 2) + ' g/kg' : '—'),
      el('td', 'num', `${fmt(t[k], 1)} g` + (d[k] !== null ? ` (${fmt(d[k], 1)}%)` : ''))
    );
    const c4 = el('td', 'num');
    if (a[k]) c4.append(selo(t[k], a[k].g, `${fmt(a[k].g, 0)} g` + (a[k].pct !== null ? ` (${fmt(a[k].pct, 0)}%)` : '')));
    tr.append(c4);
    tab.append(tr);
  });
  const trK = el('tr', 'linha-kcal');
  const cK = el('td'); cK.append(el('strong', null, 'Kcal'));
  const cKv = el('td', 'num'); cKv.colSpan = 2; cKv.append(el('strong', null, fmt(t.kcal, 0) + ' kcal'));
  const cKs = el('td', 'num');
  if (a.kcal) cKs.append(selo(t.kcal, a.kcal, fmt(a.kcal, 0) + ' kcal'));
  trK.append(cK, cKv, cKs);
  tab.append(trK);
  p.append(tab);

  p.append(el('p', 'fibra-linha', 'Fibra alimentar: ' + fmt(t.fibra, 1) + ' g'));
  if (a.kcal || a.prot) {
    p.append(el('p', 'nota', `Verde: até ${fmt(Nutricao.TOLERANCIA * 100, 0)}% de diferença da meta. ↑ falta para a meta · ↓ passou da meta.` + (a.kcalDerivada ? ' A energia da meta foi calculada pelos macronutrientes.' : '')));
  } else {
    p.append(el('p', 'nota', 'Defina os valores de referência (peso, energia e macronutrientes) para comparar o plano com as metas.'));
  }
  if (peso === null && a.prot === null && m.modo === 'gkg') {
    p.append(el('p', 'aviso-calculo', 'Para usar metas em g/kg, informe o peso nos valores de referência.'));
  }

  const acoes = el('div', 'acoes-painel');
  const bTodos = el('button', 'btn btn-primario largo', 'Ver todos os nutrientes');
  bTodos.type = 'button';
  bTodos.addEventListener('click', abrirTodos);
  const bRef = el('button', 'btn largo', 'Configurar valores de referência');
  bRef.type = 'button';
  bRef.addEventListener('click', abrirRef);
  acoes.append(bTodos, bRef);
  p.append(acoes);

  if (r.semDados.length) {
    p.append(el('p', 'aviso-calculo', 'Sem dados de energia na TACO: ' + r.semDados.join('; ') + '. Esses itens não entram na soma. Cadastre-os em “Alimentos próprios” (ex.: pelo rótulo).'));
  }
  if (r.naoEncontrados.length) {
    p.append(el('p', 'aviso-calculo', 'Alimentos não encontrados (talvez removidos): ' + r.naoEncontrados.join('; ') + '.'));
  }
}

// ---------- Todos os nutrientes ----------
function abrirTodos() {
  const r = Nutricao.totais(plano.refeicoes, resolver);
  const tab = $('tabela-todos');
  tab.replaceChildren();
  let grupo = '';
  Nutricao.NUTRIENTES.forEach((n) => {
    if (n.grupo !== grupo) {
      grupo = n.grupo;
      const trg = el('tr', 'grupo');
      const th = el('th', null, grupo);
      th.colSpan = 2;
      trg.append(th);
      tab.append(trg);
    }
    const tr = el('tr');
    tr.append(el('td', null, n.rotulo), el('td', 'num', fmt(r.total[n.k], n.casas) + ' ' + n.un));
    tab.append(tr);
  });
  $('janela-nutri').showModal();
}

// ---------- Valores de referência ----------
function modoRef() { return document.querySelector('input[name="r-modo"]:checked').value; }

function lerRef() {
  return {
    peso: num($('r-peso').value), kcal: num($('r-kcal').value), modo: modoRef(),
    prot: num($('r-prot').value), carb: num($('r-carb').value), lip: num($('r-lip').value),
  };
}

function rotulosRef() {
  const gkg = modoRef() === 'gkg';
  MACROS.forEach((k) => { $('r-' + k + '-rot').textContent = `${NOME_MACRO[k]} (${gkg ? 'g/kg' : '%'})`; });
}

function atualizarTotalRef() {
  const v = lerRef();
  const barra = $('r-barra');
  barra.replaceChildren();
  const valores = MACROS.map((k) => (v[k] > 0 ? v[k] : 0));
  let larguras;
  if (v.modo === 'pct') {
    const soma = valores.reduce((x, y) => x + y, 0);
    $('r-total').textContent = `Total: ${fmt(soma, 1)}%` + (soma > 0 && Math.abs(soma - 100) > 0.5 ? ' (precisa somar 100%)' : '');
    larguras = valores;
  } else {
    const peso = v.peso > 0 ? v.peso : null;
    const kcals = MACROS.map((k, i) => (peso ? valores[i] * peso * Nutricao.KCAL_POR_G[k] : 0));
    const somaKcal = kcals.reduce((x, y) => x + y, 0);
    const somaGkg = valores.reduce((x, y) => x + y, 0);
    $('r-total').textContent = peso
      ? `Total: ${fmt(somaGkg, 2)} g/kg · cerca de ${fmt(somaKcal, 0)} kcal com o peso informado`
      : 'Informe o peso para ver o total em kcal.';
    larguras = kcals.map((x) => (somaKcal > 0 ? (x / somaKcal) * 100 : 0));
  }
  MACROS.forEach((k, i) => {
    const s = el('span', 'barra-' + k);
    s.style.width = Math.min(100, larguras[i]) + '%';
    barra.append(s);
  });
}

function abrirRef() {
  const m = plano.metas || {};
  $('erro-ref').textContent = '';
  $('info-ref').textContent = '';
  $('r-peso').value = valorCampo(m.peso);
  $('r-kcal').value = valorCampo(m.kcal);
  document.querySelector(`input[name="r-modo"][value="${m.modo === 'gkg' ? 'gkg' : 'pct'}"]`).checked = true;
  MACROS.forEach((k) => { $('r-' + k).value = valorCampo(m[k]); });
  rotulosRef();
  atualizarTotalRef();
  $('janela-ref').showModal();
}

// Ao trocar de percentuais para g/kg (ou o contrário), converte os valores quando há dados para isso.
function trocarModo(novo) {
  const anterior = novo === 'gkg' ? 'pct' : 'gkg';
  const peso = num($('r-peso').value);
  const kcal = num($('r-kcal').value);
  const v = MACROS.map((k) => num($('r-' + k).value));
  let novos = null;
  if (v.every((x) => x !== null && Number.isFinite(x)) && peso > 0) {
    if (anterior === 'pct' && kcal > 0) {
      novos = MACROS.map((k, i) => arred((((v[i] / 100) * kcal) / Nutricao.KCAL_POR_G[k]) / peso, 2));
    } else if (anterior === 'gkg') {
      const kk = MACROS.map((k, i) => v[i] * peso * Nutricao.KCAL_POR_G[k]);
      const base = kcal > 0 ? kcal : kk.reduce((x, y) => x + y, 0);
      if (base > 0) novos = kk.map((x) => arred((x / base) * 100, 1));
    }
  }
  MACROS.forEach((k, i) => { $('r-' + k).value = novos ? valorCampo(novos[i]) : ''; });
  rotulosRef();
  atualizarTotalRef();
}

async function carregarPesoAvaliacao() {
  $('erro-ref').textContent = '';
  $('info-ref').textContent = '';
  const { data, error } = await db.from('avaliacoes').select('peso, data_avaliacao')
    .eq('paciente_id', paciente.id).order('data_avaliacao', { ascending: false }).limit(1);
  if (error) {
    console.error(error);
    $('erro-ref').textContent = 'Não foi possível consultar as avaliações.';
    return;
  }
  if (!data.length || !(data[0].peso > 0)) {
    $('erro-ref').textContent = 'Este paciente ainda não tem uma avaliação com peso.';
    return;
  }
  $('r-peso').value = valorCampo(data[0].peso);
  $('info-ref').textContent = `Peso de ${dataBR(data[0].data_avaliacao)} carregado.`;
  atualizarTotalRef();
}

function salvarRef(e) {
  e.preventDefault();
  const v = lerRef();
  const erro = (t) => { $('erro-ref').textContent = t; };
  $('info-ref').textContent = '';
  if (v.peso !== null && (Number.isNaN(v.peso) || v.peso < 2 || v.peso > 400)) return erro('Peso: informe um valor entre 2 e 400 kg.');
  if (v.kcal !== null && (Number.isNaN(v.kcal) || v.kcal < 300 || v.kcal > 10000)) return erro('Energia: informe um valor entre 300 e 10000 kcal.');

  const preenchidos = MACROS.filter((k) => v[k] !== null);
  if (preenchidos.length) {
    if (preenchidos.length < 3) return erro('Preencha os três macronutrientes ou deixe os três em branco.');
    const maximo = v.modo === 'pct' ? 100 : 10;
    for (const k of MACROS) {
      if (Number.isNaN(v[k]) || v[k] < 0 || v[k] > maximo) return erro(`${NOME_MACRO[k]}: informe um valor entre 0 e ${maximo}.`);
    }
    if (v.modo === 'pct') {
      const soma = v.prot + v.carb + v.lip;
      if (Math.abs(soma - 100) > 0.5) return erro('Os percentuais precisam somar 100%.');
      if (!(v.kcal > 0)) return erro('Informe a energia (kcal) para usar percentuais.');
    } else if (!(v.peso > 0)) {
      return erro('Informe o peso para usar g/kg.');
    }
  }

  const metas = {};
  Object.entries(v).forEach(([k, x]) => { if (x !== null && x !== undefined) metas[k] = x; });
  plano.metas = metas;
  sujo = true;
  $('janela-ref').close();
  atualizarNumeros();
}

function limparRef() {
  plano.metas = {};
  sujo = true;
  $('janela-ref').close();
  atualizarNumeros();
}

// ---------- Salvar ----------
function validarPlano() {
  lerCabecalho();
  if (!plano.nome.trim()) return 'Dê um nome ao plano.';
  if (!plano.data_plano) return 'Informe a data do plano.';
  for (const ref of plano.refeicoes) {
    for (const it of ref.itens) {
      if (!(it.g > 0) || it.g > 5000) return `Informe a quantidade (em gramas, até 5000) de "${it.nome}" na refeição "${ref.nome}".`;
    }
  }
  return null;
}

async function salvarPlano() {
  $('erro-plano').textContent = '';
  const problema = validarPlano();
  if (problema) { $('erro-plano').textContent = problema; return; }

  const metas = {};
  Object.entries(plano.metas).forEach(([k, v]) => { if (v !== null && v !== undefined) metas[k] = v; });
  const dados = {
    paciente_id: paciente.id,
    nome: plano.nome.trim().slice(0, 120),
    data_plano: plano.data_plano,
    metas,
    conteudo: {
      refeicoes: plano.refeicoes.map((r) => ({
        id: r.id, nome: (r.nome || '').trim() || 'Refeição', horario: r.horario || '', obs: (r.obs || '').trim(),
        itens: r.itens.map((i) => ({ ref: i.ref, nome: i.nome, qtd: i.qtd, un: i.un, gu: i.gu, g: i.g, trocas: (i.trocas || '').trim(), medida: (i.medida || '').trim() })),
      })),
      trocas: { grupos: plano.gruposTrocas, v: 2 },
    },
    observacoes: plano.observacoes.trim() || null,
    atualizado_em: new Date().toISOString(),
  };

  $('btn-salvar-plano').disabled = true;
  let erro;
  if (plano.id) {
    ({ error: erro } = await db.from('planos').update(dados).eq('id', plano.id));
  } else {
    const r = await db.from('planos').insert(dados).select('id').single();
    erro = r.error;
    if (!erro) plano.id = r.data.id;
  }
  $('btn-salvar-plano').disabled = false;

  if (erro) {
    console.error(erro);
    $('erro-plano').textContent = 'Não foi possível salvar. Tente novamente.';
    return;
  }
  sujo = false;
  plano.atualizadoEm = new Date().toISOString();
  $('editor-titulo').textContent = 'Editar plano';
  avisar('Plano salvo.');
  await carregarPlanos();
}

// ---------- Lista de substituição ----------

function montarTrocas() {
  const caixa = $('trocas-grupos');
  caixa.replaceChildren();
  if (!subst) { $('cartao-trocas').hidden = true; return; }
  $('cartao-trocas').hidden = false;
  subst.grupos.forEach((g) => {
    const rotulo = el('label', 'check');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = plano.gruposTrocas.includes(g.id);
    cb.addEventListener('change', () => {
      plano.gruposTrocas = cb.checked ? [...new Set([...plano.gruposTrocas, g.id])] : plano.gruposTrocas.filter((x) => x !== g.id);
      sujo = true;
      previaTrocas();
    });
    rotulo.append(cb, document.createTextNode(` ${g.titulo}${g.regra ? ' (' + g.regra.toLowerCase() + ')' : ''}`));
    caixa.append(rotulo);
  });
  previaTrocas();
}

// Um grupo da lista: título e tabela "alimento → uma porção equivale a".
function blocoTroca(g, classe) {
  const bloco = el('div', classe);
  bloco.append(el('h3', null, g.titulo + (g.regra ? ` (${g.regra.toLowerCase()})` : '')));
  if (g.texto) {
    bloco.append(el('p', null, g.texto));
    return bloco;
  }
  const tab = el('table', classe + '-tabela');
  const trh = el('tr');
  (g.colunas || ['Alimentos', 'Uma porção equivale a']).forEach((c) => trh.append(el('th', null, c)));
  const thead = el('thead'); thead.append(trh);
  const corpo = el('tbody');
  g.linhas.forEach(([a, b]) => { const tr = el('tr'); tr.append(el('td', null, a), el('td', null, b)); corpo.append(tr); });
  tab.append(thead, corpo);
  bloco.append(tab);
  return bloco;
}

// ---------- Escolher trocas da lista de substituição (para o "Pode trocar por" de um item) ----------
let trocasAlvo = null;               // { it, input }
let trocasMarcadas = new Set();

function grupoSugerido(it) {
  const palavra = Nutricao.normalizar(it.nome).split(/[ ,]+/)[0] || '';
  if (palavra.length < 3) return '';
  const radical = palavra.replace(/s$/, '');
  // Prefere o grupo em que algum alimento COMEÇA pela palavra (arroz → Cereais e tubérculos, não "biscoito de arroz").
  const g = subst.grupos.find((x) => x.linhas.some(([n]) => Nutricao.normalizar(n).startsWith(radical)))
    || subst.grupos.find((x) => x.linhas.some(([n]) => Nutricao.normalizar(n).includes(radical)));
  return g ? g.id : '';
}

function abrirTrocas(it, input) {
  if (!subst) return;
  trocasAlvo = { it, input };
  trocasMarcadas = new Set();
  $('trocas-titulo').textContent = 'Escolher trocas para: ' + it.nome;
  $('trocas-busca').value = '';
  const sel = $('trocas-grupo');
  sel.replaceChildren();
  sel.append(new Option('Todos os grupos', ''));
  subst.grupos.filter((g) => g.linhas.length).forEach((g) => sel.append(new Option(g.titulo, g.id)));
  sel.value = grupoSugerido(it);
  desenharListaTrocas();
  $('janela-trocas').showModal();
}

function desenharListaTrocas() {
  const termo = Nutricao.normalizar($('trocas-busca').value);
  const gid = $('trocas-grupo').value;
  const area = $('trocas-lista');
  area.replaceChildren();
  subst.grupos.forEach((g) => {
    if (!g.linhas.length || (gid && g.id !== gid)) return;
    const linhas = g.linhas.filter(([a, b]) => !termo || Nutricao.normalizar(a + ' ' + b).includes(termo));
    if (!linhas.length) return;
    area.append(el('h3', null, g.titulo + (g.regra ? ` (${g.regra.toLowerCase()})` : '')));
    linhas.forEach(([a, b]) => {
      const texto = `${a}: ${b}`;
      const rotulo = el('label', 'check linha-troca');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = trocasMarcadas.has(texto);
      cb.addEventListener('change', () => { if (cb.checked) trocasMarcadas.add(texto); else trocasMarcadas.delete(texto); });
      rotulo.append(cb, document.createTextNode(` ${a} — ${b}`));
      area.append(rotulo);
    });
  });
  if (!area.children.length) area.append(el('p', 'nota', 'Nenhum alimento encontrado.'));
}

function adicionarTrocas() {
  if (!trocasAlvo) return;
  const { it, input } = trocasAlvo;
  const atuais = (it.trocas || '').split(';').map((x) => x.trim()).filter(Boolean);
  const existentes = new Set(atuais.map((x) => x.toLowerCase()));
  trocasMarcadas.forEach((t) => { if (!existentes.has(t.toLowerCase())) atuais.push(t); });
  it.trocas = atuais.join('; ').slice(0, 600);
  input.value = it.trocas;
  sujo = true;
  trocasAlvo = null;
  $('janela-trocas').close();
}

function previaTrocas() {
  const area = $('trocas-previa');
  area.replaceChildren();
  if (!subst) return;
  subst.grupos.filter((g) => plano.gruposTrocas.includes(g.id)).forEach((g) => area.append(blocoTroca(g, 'troca-grupo')));
  if (!area.children.length) area.append(el('p', 'nota', 'Nenhum grupo selecionado.'));
}

// ---------- Impressão (no formato do plano de exemplo) ----------
function textoQuantidade(it, mostrarGramas) {
  const g = it.g > 0 ? it.g : Nutricao.gramasDoItem(it);
  const gTxt = fmt(g, Number.isInteger(g) ? 0 : 1) + ' g';
  if (it.un && it.un !== 'g') {
    const base = Nutricao.rotuloQuantidade(it.qtd, it.un);
    return mostrarGramas ? `${base} (${gTxt})` : base;
  }
  if (it.medida && it.medida.trim()) return mostrarGramas ? `${it.medida.trim()} (${gTxt})` : it.medida.trim();
  return gTxt;
}

function imprimir() {
  const antes = sujo;
  lerCabecalho();
  sujo = antes;
  const mostrarNutri = $('chk-nutri').checked;
  const mostrarGramas = $('chk-gramas').checked;
  const r = Nutricao.totais(plano.refeicoes, resolver);
  const area = $('impressao');
  area.replaceChildren();
  const inteiro = (v) => fmt(v, 0);

  // Topo: logotipo à esquerda e, ao lado, título, dados do plano e resumo
  const topo = el('div', 'imp-topo');
  const temLogo = !!(perfil && perfil.logo);
  if (temLogo) {
    const img = document.createElement('img');
    img.src = perfil.logo; img.alt = 'Logo'; img.className = 'imp-logo';
    topo.append(img);
  }
  const blocoTopo = el('div', 'imp-bloco');
  if (perfil && !temLogo) {
    // sem logotipo, o nome e o contato da profissional aparecem acima do título
    const linhaProf = [perfil.nome, perfil.especialidade, perfil.crn ? 'CRN ' + perfil.crn : '', perfil.telefone, perfil.email].filter(Boolean).join(' · ');
    if (linhaProf) blocoTopo.append(el('p', 'imp-prof-linha', linhaProf));
  }
  blocoTopo.append(el('p', 'imp-sobre', 'PLANO ALIMENTAR'), el('h1', null, paciente.nome));
  const atualizado = plano.atualizadoEm ? dataBR(plano.atualizadoEm) : dataBR(hojeISO());
  blocoTopo.append(el('p', 'imp-meta', [plano.nome ? plano.nome.trim() : '', `Atualizado em ${atualizado}`, `Emitido em ${dataBR(hojeISO())}`].filter(Boolean).join(' · ')));
  if (mostrarNutri) {
    const resumo = el('div', 'imp-resumo');
    [['Energia', inteiro(r.total.kcal) + ' kcal'], ['Proteína', inteiro(r.total.prot) + ' g'], ['Carboidrato', inteiro(r.total.carb) + ' g'], ['Gordura', inteiro(r.total.lip) + ' g']]
      .forEach(([rot, v]) => { const c = el('div', 'imp-caixa'); c.append(el('span', null, rot), el('strong', null, v)); resumo.append(c); });
    blocoTopo.append(resumo);
  }
  topo.append(blocoTopo);
  area.append(topo, el('div', 'imp-linha'));

  // Refeições
  plano.refeicoes.forEach((ref, i) => {
    const bloco = el('section', 'imp-refeicao');
    const cabRef = el('div', 'imp-refeicao-cab');
    cabRef.append(el('h2', null, `${ref.horario ? ref.horario + ' · ' : ''}${ref.nome || 'Refeição'}`));
    if (mostrarNutri && r.porRefeicao[i]) {
      const s = r.porRefeicao[i];
      cabRef.append(el('span', 'imp-sub', `${inteiro(s.kcal)} kcal · P ${inteiro(s.prot)} · C ${inteiro(s.carb)} · G ${inteiro(s.lip)}`));
    }
    bloco.append(cabRef);
    if (!ref.itens.length) bloco.append(el('p', 'imp-obs', '—'));
    ref.itens.forEach((it) => {
      normalizarItem(it, true);
      const linha = el('div', 'imp-item');
      const esq = el('div', 'imp-item-esq');
      esq.append(el('div', 'imp-item-nome', it.nome));
      if (it.trocas && it.trocas.trim()) esq.append(el('div', 'imp-troca', 'Pode trocar por: ' + it.trocas.trim()));
      const dir = el('div', 'imp-item-dir');
      dir.append(el('div', null, textoQuantidade(it, mostrarGramas)));
      const alimento = resolver(it.ref);
      if (mostrarNutri && alimento && typeof alimento.kcal === 'number') {
        dir.append(el('div', 'imp-item-kcal', inteiro(Nutricao.nutrientesDoItem(alimento, it.g).valores.kcal) + ' kcal'));
      }
      linha.append(esq, dir);
      bloco.append(linha);
    });
    if (ref.obs) bloco.append(el('p', 'imp-obs', ref.obs));
    area.append(bloco);
  });

  if (plano.observacoes && plano.observacoes.trim()) {
    const obs = el('section', 'imp-refeicao');
    const c = el('div', 'imp-refeicao-cab');
    c.append(el('h2', null, 'Orientações gerais'));
    obs.append(c, el('p', 'imp-orient', plano.observacoes.trim()));
    area.append(obs);
  }

  // Lista de substituição (nova página)
  const grupos = subst ? subst.grupos.filter((g) => plano.gruposTrocas.includes(g.id)) : [];
  if (grupos.length) {
    const sec = el('section', 'imp-trocas');
    sec.append(el('p', 'imp-sobre', 'LISTA DE SUBSTITUIÇÃO'), el('h1', null, subst.titulo || 'Lista de substituição de alimentos'));
    sec.append(el('p', 'imp-meta', 'Cada alimento pode ser trocado por outro do mesmo grupo, na quantidade indicada. Fonte: ' + subst.fonte + '.'));
    const grade = el('div', 'imp-trocas-grade');
    grupos.forEach((g) => grade.append(blocoTroca(g, 'imp-troca-grupo')));
    sec.append(grade);
    area.append(sec);
  }

  const rodape = el('div', 'imp-rodape');
  rodape.textContent = perfil ? [perfil.nome, perfil.especialidade, perfil.crn ? 'CRN ' + perfil.crn : '', perfil.telefone, perfil.email].filter(Boolean).join(' · ') : 'Plano alimentar';
  area.append(rodape);
  // O navegador usa o título da página como nome do arquivo ao salvar em PDF.
  const tituloAntes = document.title;
  document.title = `Plano alimentar - ${paciente.nome}`;
  window.print();
  document.title = tituloAntes;
}
