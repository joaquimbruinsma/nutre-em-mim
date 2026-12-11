// Histórico de consultas de um paciente, com anexos de exames.
'use strict';

const $ = (id) => document.getElementById(id);
const CAMPOS = { 'c-anotacoes': 'anotacoes', 'c-queixas': 'queixas', 'c-evolucao': 'evolucao', 'c-conduta': 'conduta', 'c-passos': 'proximos_passos' };
const TIPOS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

let usuario = null;
let paciente = null;
let consultas = [];
let anexos = [];
let avaliacoes = [];
let planos = [];
let editandoId = null;
let sujo = false;
let temporizador;

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined && texto !== null) e.textContent = texto;
  return e;
}
function botao(texto, classe, acao) {
  const b = el('button', 'btn btn-pequeno' + (classe ? ' ' + classe : ''), texto);
  b.type = 'button';
  b.addEventListener('click', acao);
  return b;
}
const dataBR = (iso) => String(iso).slice(0, 10).split('-').reverse().join('/');
function hojeISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function avisar(texto) {
  const a = $('aviso');
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => (a.hidden = true), 3500);
}
function erroPagina(texto) { $('erro-pagina').textContent = texto; $('conteudo').hidden = true; }

(async function iniciar() {
  const sessao = await exigirLogin();
  if (!sessao) return;
  usuario = sessao.user.id;
  $('btn-sair').addEventListener('click', sair);

  const id = new URLSearchParams(location.search).get('paciente');
  if (!id) return erroPagina('Paciente não informado. Volte à lista e use o botão “Histórico”.');
  const { data, error } = await db.from('pacientes').select('id, nome').eq('id', id).maybeSingle();
  if (error || !data) return erroPagina('Não foi possível abrir este paciente.');
  paciente = data;
  $('paciente-info').textContent = paciente.nome;

  const [a, p] = await Promise.all([
    db.from('avaliacoes').select('id, data_avaliacao, peso').eq('paciente_id', id).order('data_avaliacao', { ascending: false }),
    db.from('planos').select('id, nome, data_plano').eq('paciente_id', id).order('data_plano', { ascending: false }),
  ]);
  avaliacoes = a.data || [];
  planos = p.data || [];
  if (!(await carregar())) return;

  $('form-consulta').addEventListener('submit', salvar);
  $('form-consulta').addEventListener('input', () => { sujo = true; });
  $('btn-nova').addEventListener('click', () => { if (podeDescartar()) abrir(null); });
  $('c-data').addEventListener('change', () => { if (!editandoId) ligarDoDia(); });
  window.addEventListener('beforeunload', (e) => { if (sujo) { e.preventDefault(); e.returnValue = ''; } });
  $('conteudo').hidden = false;
  abrir(null);
})();

async function carregar() {
  const id = paciente.id;
  const [c, x] = await Promise.all([
    db.from('consultas').select('*').eq('paciente_id', id).order('data_consulta', { ascending: false }),
    db.from('consulta_anexos').select('*').eq('paciente_id', id).order('criado_em'),
  ]);
  if (c.error || x.error) {
    console.error(c.error || x.error);
    erroPagina('Não foi possível carregar o histórico. Confira se o SQL historico-consultas.sql foi executado no Supabase.');
    return false;
  }
  consultas = c.data;
  anexos = x.data;
  desenharLista();
  return true;
}

const rotuloAval = (a) => dataBR(a.data_avaliacao) + (a.peso ? ` · ${String(a.peso).replace('.', ',')} kg` : '');
const rotuloPlano = (p) => `${dataBR(p.data_plano)} · ${p.nome}`;
const podeDescartar = () => !sujo || confirm('Há alterações não salvas. Descartar?');

// Em consulta nova, já seleciona a avaliação e o plano com a mesma data.
function ligarDoDia() {
  const dia = $('c-data').value;
  const a = avaliacoes.find((x) => x.data_avaliacao === dia);
  const p = planos.find((x) => x.data_plano === dia);
  $('c-aval').value = a ? a.id : '';
  $('c-plano').value = p ? p.id : '';
}

function abrir(c) {
  editandoId = c ? c.id : null;
  $('form-titulo').textContent = c ? 'Editar consulta de ' + dataBR(c.data_consulta) : 'Nova consulta';
  $('erro').textContent = '';
  $('c-aval').replaceChildren(new Option('Nenhuma', ''), ...avaliacoes.map((a) => new Option(rotuloAval(a), a.id)));
  $('c-plano').replaceChildren(new Option('Nenhum', ''), ...planos.map((p) => new Option(rotuloPlano(p), p.id)));
  $('c-data').value = c ? c.data_consulta : hojeISO();
  Object.entries(CAMPOS).forEach(([campo, coluna]) => { $(campo).value = (c && c[coluna]) || ''; });
  $('c-arquivos').value = '';
  if (c) {
    $('c-aval').value = c.avaliacao_id || '';
    $('c-plano').value = c.plano_id || '';
  } else {
    ligarDoDia();
  }
  desenharAnexos();
  sujo = false;
}

function desenharAnexos() {
  const area = $('anexos-atuais');
  area.replaceChildren();
  anexos.filter((a) => a.consulta_id === editandoId).forEach((a) => {
    const linha = el('p', 'linha-botoes');
    linha.append(el('span', null, a.nome), botao('Abrir', '', () => abrirAnexo(a)), botao('Remover', 'btn-perigo', () => removerAnexo(a)));
    area.append(linha);
  });
}

async function abrirAnexo(a) {
  const aba = window.open('', '_blank');   // abre antes de esperar, para o navegador não bloquear
  const { data, error } = await db.storage.from('exames').createSignedUrl(a.caminho, 120);
  if (error) { console.error(error); if (aba) aba.close(); avisar('Não foi possível abrir o arquivo.'); return; }
  if (aba) { aba.opener = null; aba.location = data.signedUrl; } else location.href = data.signedUrl;
}

async function removerAnexo(a) {
  if (!confirm(`Remover o arquivo "${a.nome}"?`)) return;
  const arquivo = await db.storage.from('exames').remove([a.caminho]);
  if (arquivo.error) { console.error(arquivo.error); avisar('Não foi possível remover o arquivo.'); return; }
  const { error } = await db.from('consulta_anexos').delete().eq('id', a.id);
  if (error) { console.error(error); avisar('Não foi possível remover o anexo.'); return; }
  anexos = anexos.filter((x) => x.id !== a.id);
  desenharAnexos();
  desenharLista();
}

// Envia os arquivos e devolve os nomes dos que falharam.
async function enviarArquivos(consultaId, arquivos) {
  const falhas = [];
  for (const f of arquivos) {
    const caminho = `${usuario}/${paciente.id}/${consultaId}/${crypto.randomUUID()}.${TIPOS[f.type]}`;
    const envio = await db.storage.from('exames').upload(caminho, f, { contentType: f.type });
    if (envio.error) { console.error(envio.error); falhas.push(f.name); continue; }
    const { error } = await db.from('consulta_anexos').insert({ consulta_id: consultaId, paciente_id: paciente.id, nome: f.name, caminho, tamanho: f.size });
    if (error) { console.error(error); falhas.push(f.name); await db.storage.from('exames').remove([caminho]); }
  }
  return falhas;
}

async function salvar(e) {
  e.preventDefault();
  $('erro').textContent = '';
  const arquivos = [...$('c-arquivos').files];
  if (!$('c-data').value) { $('erro').textContent = 'Informe a data da consulta.'; return; }
  const ruim = arquivos.find((f) => !TIPOS[f.type] || f.size > 10 * 1024 * 1024);
  if (ruim) { $('erro').textContent = `"${ruim.name}": envie apenas PDF ou foto (JPG, PNG, WebP) de até 10 MB.`; return; }

  const dados = {
    paciente_id: paciente.id,
    data_consulta: $('c-data').value,
    avaliacao_id: $('c-aval').value || null,
    plano_id: $('c-plano').value || null,
    atualizado_em: new Date().toISOString(),
  };
  Object.entries(CAMPOS).forEach(([campo, coluna]) => { dados[coluna] = $(campo).value.trim() || null; });

  $('btn-salvar').disabled = true;
  const r = editandoId
    ? await db.from('consultas').update(dados).eq('id', editandoId).select('id').single()
    : await db.from('consultas').insert(dados).select('id').single();
  if (r.error) {
    console.error(r.error);
    $('btn-salvar').disabled = false;
    $('erro').textContent = 'Não foi possível salvar a consulta.';
    return;
  }
  const falhas = await enviarArquivos(r.data.id, arquivos);
  $('btn-salvar').disabled = false;
  sujo = false;
  if (!(await carregar())) return;
  if (falhas.length) {
    abrir(consultas.find((c) => c.id === r.data.id));
    $('erro').textContent = 'A consulta foi salva, mas estes arquivos não foram enviados: ' + falhas.join(', ') + '.';
  } else {
    abrir(null);
    avisar('Consulta salva.');
  }
}

async function excluir(c) {
  if (!confirm(`Excluir a consulta de ${dataBR(c.data_consulta)} e os anexos dela? Essa ação não pode ser desfeita.`)) return;
  const caminhos = anexos.filter((a) => a.consulta_id === c.id).map((a) => a.caminho);
  if (caminhos.length) {
    const r = await db.storage.from('exames').remove(caminhos);
    if (r.error) { console.error(r.error); avisar('Não foi possível apagar os anexos.'); return; }
  }
  const { error } = await db.from('consultas').delete().eq('id', c.id);
  if (error) { console.error(error); avisar('Não foi possível excluir a consulta.'); return; }
  if (editandoId === c.id) abrir(null);
  await carregar();
  avisar('Consulta excluída.');
}

function desenharLista() {
  const area = $('lista');
  area.replaceChildren();
  if (!consultas.length) { area.append(el('p', 'vazio', 'Nenhuma consulta registrada.')); return; }
  consultas.forEach((c) => {
    const cartao = el('article', 'cartao');
    cartao.append(el('h2', null, dataBR(c.data_consulta)));
    [['Anotações', c.anotacoes], ['Queixas', c.queixas], ['Evolução', c.evolucao], ['Conduta', c.conduta], ['Próximos passos', c.proximos_passos]]
      .filter(([, v]) => v).forEach(([rotulo, v]) => {
        const p = el('p');
        p.style.whiteSpace = 'pre-wrap';
        p.append(el('strong', null, rotulo + ': '), v);
        cartao.append(p);
      });
    const a = avaliacoes.find((x) => x.id === c.avaliacao_id);
    const pl = planos.find((x) => x.id === c.plano_id);
    if (a) cartao.append(el('p', 'nota', 'Avaliação: ' + rotuloAval(a)));
    if (pl) cartao.append(el('p', 'nota', 'Plano: ' + rotuloPlano(pl)));
    const dela = anexos.filter((x) => x.consulta_id === c.id);
    if (dela.length) {
      const linha = el('div', 'linha-botoes');
      dela.forEach((x) => linha.append(botao('📎 ' + x.nome, '', () => abrirAnexo(x))));
      cartao.append(linha);
    }
    const acoes = el('p', 'linha-botoes');
    acoes.append(
      botao('Editar', '', () => { if (podeDescartar()) { abrir(c); $('form-titulo').scrollIntoView({ behavior: 'smooth' }); } }),
      botao('Excluir', 'btn-perigo', () => excluir(c)),
    );
    cartao.append(acoes);
    area.append(cartao);
  });
}
