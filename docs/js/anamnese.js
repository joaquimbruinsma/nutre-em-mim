// Anamnese de um paciente: lista, editor com as perguntas do modelo (pergunta → caixa de resposta) e histórico.
'use strict';

const $ = (id) => document.getElementById(id);
let paciente = null;
let modelo = [];          // perguntas do modelo da nutricionista
let anamneses = [];
let atual = null;         // anamnese aberta no editor: { id, data, titulo, respostas: [{ id, secao, pergunta, resposta, propria }] }
let sujo = false;
let temporizador;

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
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
const respondidas = (lista) => (lista || []).filter((r) => (r.resposta || '').trim()).length;

// ---------- Início ----------
(async function iniciar() {
  const sessao = await exigirLogin();
  if (!sessao) return;
  $('btn-sair').addEventListener('click', sair);

  const id = new URLSearchParams(location.search).get('paciente');
  if (!id || !/^[0-9a-fA-F-]{36}$/.test(id)) {
    erroPagina('Paciente não informado. Volte à lista e use o botão “Anamnese”.');
    return;
  }
  const { data, error } = await db.from('pacientes').select('*').eq('id', id).maybeSingle();
  if (error || !data) {
    if (error) console.error(error);
    erroPagina('Não foi possível abrir este paciente.');
    return;
  }
  paciente = data;
  $('paciente-info').textContent = paciente.nome;
  $('conteudo').hidden = false;

  const m = await db.from('anamnese_modelo').select('*').maybeSingle();
  if (m.error) {
    console.error(m.error);
    avisar('Não foi possível carregar o modelo (rode o SQL de anamnese e agenda no Supabase). Usando o modelo padrão.');
  }
  modelo = m.data && Array.isArray(m.data.perguntas) && m.data.perguntas.length ? m.data.perguntas : AnamnesePadrao.perguntas();

  $('btn-nova').addEventListener('click', () => abrirEditor(null));
  $('btn-propria').addEventListener('click', adicionarPropria);
  $('btn-salvar').addEventListener('click', salvar);
  $('btn-fechar').addEventListener('click', () => fechar(false));
  ['a-data', 'a-titulo'].forEach((i) => $(i).addEventListener('input', lerCabecalho));
  window.addEventListener('beforeunload', (e) => { if (sujo) { e.preventDefault(); e.returnValue = ''; } });
  await carregar();
})();

// ---------- Lista ----------
async function carregar() {
  const { data, error } = await db.from('anamneses').select('*').eq('paciente_id', paciente.id).order('data_anamnese', { ascending: false });
  if (error) {
    console.error(error);
    avisar('Não foi possível carregar as anamneses (rode o SQL de anamnese e agenda no Supabase).');
    anamneses = [];
  } else {
    anamneses = data;
  }
  desenharLista();
}

function desenharLista() {
  const corpo = $('lista');
  corpo.replaceChildren();
  anamneses.forEach((a) => {
    const tr = el('tr');
    const total = (a.respostas || []).length;
    tr.append(el('td', 'nome', dataBR(a.data_anamnese)), el('td', null, a.titulo || '—'), el('td', null, `${respondidas(a.respostas)} de ${total}`));
    const acoes = el('td', 'acoes');
    const abrir = el('button', 'btn btn-pequeno', 'Abrir');
    abrir.addEventListener('click', () => abrirEditor(a));
    const dup = el('button', 'btn btn-pequeno', 'Usar como base');
    dup.title = 'Cria uma nova anamnese já com estas respostas (útil nos retornos)';
    dup.addEventListener('click', () => abrirEditor(a, true));
    const apagar = el('button', 'btn btn-pequeno btn-perigo', 'Excluir');
    apagar.addEventListener('click', () => excluir(a));
    acoes.append(abrir, dup, apagar);
    tr.append(acoes);
    corpo.append(tr);
  });
  $('vazio').hidden = anamneses.length > 0;
}

async function excluir(a) {
  if (!confirm(`Excluir a anamnese de ${dataBR(a.data_anamnese)}? Essa ação não pode ser desfeita.`)) return;
  const { error } = await db.from('anamneses').delete().eq('id', a.id);
  if (error) { console.error(error); avisar('Não foi possível excluir.'); return; }
  if (atual && atual.id === a.id) fechar(true);
  avisar('Anamnese excluída.');
  await carregar();
}

// ---------- Editor ----------
// base: anamnese existente. comoCopia: abre uma anamnese nova com as respostas da base.
function abrirEditor(base, comoCopia) {
  if (sujo && !confirm('Há alterações não salvas. Descartar e continuar?')) return;
  if (base) {
    atual = {
      id: comoCopia ? null : base.id,
      data: comoCopia ? hojeISO() : base.data_anamnese,
      titulo: comoCopia ? ((base.titulo || 'Anamnese') + ' (nova)').slice(0, 120) : (base.titulo || ''),
      respostas: (base.respostas || []).map((r) => ({ ...r })),
    };
  } else {
    atual = {
      id: null, data: hojeISO(), titulo: '',
      respostas: modelo.map((q) => ({ id: q.id, secao: q.secao || '', pergunta: q.pergunta, resposta: '' })),
    };
  }
  sujo = false;
  $('editor-titulo').textContent = atual.id ? 'Editar anamnese' : 'Nova anamnese';
  $('erro-anam').textContent = '';
  $('a-data').value = atual.data;
  $('a-titulo').value = atual.titulo;
  $('secao-editor').hidden = false;
  desenharPerguntas();
  $('secao-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function fechar(forcar) {
  if (forcar !== true && sujo && !confirm('Há alterações não salvas. Fechar mesmo assim?')) return;
  atual = null;
  sujo = false;
  $('secao-editor').hidden = true;
}

function lerCabecalho() {
  if (!atual) return;
  atual.data = $('a-data').value;
  atual.titulo = $('a-titulo').value;
  sujo = true;
}

function desenharPerguntas() {
  const area = $('perguntas');
  area.replaceChildren();
  let secaoAnterior = null;
  atual.respostas.forEach((r, i) => {
    if ((r.secao || '') !== secaoAnterior) {
      secaoAnterior = r.secao || '';
      area.append(el('h3', 'secao-titulo', secaoAnterior || 'Outras perguntas'));
    }
    const bloco = el('div', 'resposta-bloco');
    const cab = el('div', 'resposta-cab');
    if (r.propria) {
      const q = document.createElement('input');
      q.type = 'text'; q.maxLength = 400; q.value = r.pergunta; q.placeholder = 'Escreva a pergunta'; q.className = 'resposta-pergunta-propria';
      q.setAttribute('aria-label', 'Pergunta ' + (i + 1));
      q.addEventListener('input', () => { r.pergunta = q.value; sujo = true; });
      cab.append(q);
    } else {
      const rot = el('label', 'resposta-pergunta', r.pergunta);
      rot.htmlFor = 'resp-' + i;
      cab.append(rot);
    }
    const x = el('button', 'btn btn-pequeno btn-perigo', '✕');
    x.type = 'button'; x.title = 'Remover esta pergunta só desta anamnese'; x.setAttribute('aria-label', 'Remover a pergunta ' + (i + 1));
    x.addEventListener('click', () => { atual.respostas.splice(i, 1); sujo = true; desenharPerguntas(); });
    cab.append(x);

    const area2 = document.createElement('textarea');
    area2.id = 'resp-' + i; area2.rows = 3; area2.maxLength = 5000; area2.value = r.resposta || '';
    area2.className = 'resposta-texto';
    area2.setAttribute('aria-label', r.pergunta || 'Resposta');
    area2.addEventListener('input', () => { r.resposta = area2.value; sujo = true; });
    bloco.append(cab, area2);
    area.append(bloco);
  });
  if (!atual.respostas.length) area.append(el('p', 'nota', 'Nenhuma pergunta. Use o botão abaixo para adicionar.'));
}

function adicionarPropria() {
  atual.respostas.push({ id: AnamnesePadrao.criarId(), secao: '', pergunta: '', resposta: '', propria: true });
  sujo = true;
  desenharPerguntas();
  const campos = $('perguntas').querySelectorAll('.resposta-pergunta-propria');
  const ultimo = campos[campos.length - 1];
  if (ultimo) ultimo.focus();
}

async function salvar() {
  $('erro-anam').textContent = '';
  lerCabecalho();
  if (!atual.data) { $('erro-anam').textContent = 'Informe a data da anamnese.'; return; }
  const semTexto = atual.respostas.filter((r) => !(r.pergunta || '').trim()).length;
  if (semTexto) { $('erro-anam').textContent = `Há ${semTexto} pergunta(s) sem texto. Escreva a pergunta ou remova.`; return; }

  const dados = {
    paciente_id: paciente.id,
    data_anamnese: atual.data,
    titulo: (atual.titulo || '').trim() || null,
    respostas: atual.respostas.map((r) => ({ id: r.id, secao: r.secao || '', pergunta: r.pergunta.trim(), resposta: (r.resposta || '').trim(), ...(r.propria ? { propria: true } : {}) })),
    atualizado_em: new Date().toISOString(),
  };
  $('btn-salvar').disabled = true;
  let erro;
  if (atual.id) {
    ({ error: erro } = await db.from('anamneses').update(dados).eq('id', atual.id));
  } else {
    const r = await db.from('anamneses').insert(dados).select('id').single();
    erro = r.error;
    if (!erro) atual.id = r.data.id;
  }
  $('btn-salvar').disabled = false;
  if (erro) {
    console.error(erro);
    $('erro-anam').textContent = 'Não foi possível salvar. Tente novamente.';
    return;
  }
  sujo = false;
  $('editor-titulo').textContent = 'Editar anamnese';
  avisar('Anamnese salva.');
  await carregar();
}
