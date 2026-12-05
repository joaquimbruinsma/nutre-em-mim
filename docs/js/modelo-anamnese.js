// Modelo de anamnese: lista de perguntas (com seção) que vira o ponto de partida de cada anamnese.
'use strict';

const $ = (id) => document.getElementById(id);
let sessao = null;
let perguntas = [];
let sujo = false;

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}
function mensagem(ok, erro) {
  $('msg-ok').textContent = ok || '';
  $('msg-erro').textContent = erro || '';
}

(async function iniciar() {
  sessao = await exigirLogin();
  if (!sessao) return;
  $('btn-sair').addEventListener('click', sair);
  $('btn-adicionar').addEventListener('click', adicionar);
  $('btn-padrao').addEventListener('click', restaurarPadrao);
  $('btn-salvar').addEventListener('click', salvar);
  window.addEventListener('beforeunload', (e) => { if (sujo) { e.preventDefault(); e.returnValue = ''; } });

  const { data, error } = await db.from('anamnese_modelo').select('*').maybeSingle();
  if (error) {
    console.error(error);
    mensagem('', 'Não foi possível carregar o modelo. Confira se o SQL de anamnese e agenda foi executado no Supabase.');
    return;
  }
  perguntas = data && Array.isArray(data.perguntas) && data.perguntas.length ? data.perguntas : AnamnesePadrao.perguntas();
  sujo = !(data && data.perguntas && data.perguntas.length);   // modelo padrão ainda não salvo
  desenhar();
})();

function secoesExistentes() {
  return [...new Set(perguntas.map((p) => (p.secao || '').trim()).filter(Boolean))];
}

function desenhar() {
  const area = $('lista-perguntas');
  area.replaceChildren();
  let secaoAnterior = null;
  perguntas.forEach((q, i) => {
    if ((q.secao || '') !== secaoAnterior) {
      secaoAnterior = q.secao || '';
      area.append(el('h3', 'secao-titulo', secaoAnterior || 'Sem seção'));
    }
    const linha = el('div', 'pergunta-linha');

    const campoSecao = document.createElement('input');
    campoSecao.type = 'text'; campoSecao.maxLength = 80; campoSecao.value = q.secao || ''; campoSecao.className = 'pergunta-secao';
    campoSecao.setAttribute('list', 'secoes'); campoSecao.placeholder = 'Seção';
    campoSecao.setAttribute('aria-label', 'Seção da pergunta ' + (i + 1));
    campoSecao.addEventListener('input', () => { q.secao = campoSecao.value; sujo = true; });
    campoSecao.addEventListener('change', desenhar);   // reagrupa quando a seção é alterada

    const campoPergunta = document.createElement('textarea');
    campoPergunta.maxLength = 400; campoPergunta.rows = 2; campoPergunta.value = q.pergunta || ''; campoPergunta.className = 'pergunta-texto';
    campoPergunta.placeholder = 'Escreva a pergunta';
    campoPergunta.setAttribute('aria-label', 'Pergunta ' + (i + 1));
    campoPergunta.addEventListener('input', () => { q.pergunta = campoPergunta.value; sujo = true; });

    const sobe = el('button', 'btn btn-pequeno', '↑');
    sobe.type = 'button'; sobe.title = 'Subir'; sobe.disabled = i === 0;
    sobe.addEventListener('click', () => mover(i, -1));
    const desce = el('button', 'btn btn-pequeno', '↓');
    desce.type = 'button'; desce.title = 'Descer'; desce.disabled = i === perguntas.length - 1;
    desce.addEventListener('click', () => mover(i, 1));
    const remover = el('button', 'btn btn-pequeno btn-perigo', 'Remover');
    remover.type = 'button';
    remover.addEventListener('click', () => { perguntas.splice(i, 1); sujo = true; desenhar(); });

    const acoes = el('div', 'pergunta-acoes');
    acoes.append(sobe, desce, remover);
    linha.append(campoSecao, campoPergunta, acoes);
    area.append(linha);
  });
  const lista = $('secoes');
  lista.replaceChildren();
  secoesExistentes().forEach((s) => lista.append(new Option(s, s)));
  $('contagem').textContent = perguntas.length === 1 ? '1 pergunta no modelo.' : `${perguntas.length} perguntas no modelo.`;
}

function mover(i, delta) {
  const j = i + delta;
  if (j < 0 || j >= perguntas.length) return;
  [perguntas[i], perguntas[j]] = [perguntas[j], perguntas[i]];
  sujo = true;
  desenhar();
}

function adicionar() {
  const ultima = perguntas[perguntas.length - 1];
  perguntas.push({ id: AnamnesePadrao.criarId(), secao: ultima ? ultima.secao : '', pergunta: '' });
  sujo = true;
  desenhar();
  const campos = $('lista-perguntas').querySelectorAll('.pergunta-texto');
  const novo = campos[campos.length - 1];
  if (novo) { novo.focus(); novo.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
}

function restaurarPadrao() {
  if (!confirm('Voltar ao modelo padrão? As perguntas atuais serão substituídas (as anamneses já feitas não mudam). Você ainda precisa clicar em “Salvar modelo”.')) return;
  perguntas = AnamnesePadrao.perguntas();
  sujo = true;
  desenhar();
}

async function salvar() {
  mensagem('', '');
  const vazias = perguntas.filter((q) => !(q.pergunta || '').trim()).length;
  if (vazias) { mensagem('', `Há ${vazias} pergunta(s) em branco. Preencha ou remova antes de salvar.`); return; }
  if (!perguntas.length) { mensagem('', 'O modelo precisa ter pelo menos uma pergunta.'); return; }

  const limpo = perguntas.map((q) => ({ id: q.id || AnamnesePadrao.criarId(), secao: (q.secao || '').trim().slice(0, 80), pergunta: q.pergunta.trim().slice(0, 400) }));
  $('btn-salvar').disabled = true;
  const { error } = await db.from('anamnese_modelo').upsert(
    { user_id: sessao.user.id, perguntas: limpo, atualizado_em: new Date().toISOString() }, { onConflict: 'user_id' });
  $('btn-salvar').disabled = false;
  if (error) {
    console.error(error);
    mensagem('', 'Não foi possível salvar o modelo. Tente novamente.');
    return;
  }
  perguntas = limpo;
  sujo = false;
  desenhar();
  mensagem('Modelo salvo. As próximas anamneses já usam estas perguntas.', '');
}
