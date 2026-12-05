// Página de backup: situação do backup automático, download de um backup e restauração.
'use strict';

const $ = (id) => document.getElementById(id);
let sessao = null;

(async function iniciar() {
  sessao = await exigirLogin();
  if (!sessao) return;
  $('btn-sair').addEventListener('click', sair);
  $('btn-baixar').addEventListener('click', baixar);
  $('btn-restaurar').addEventListener('click', restaurar);
  await carregarStatus();
})();

function mensagem(ok, erro) {
  $('msg-ok').textContent = ok || '';
  $('msg-erro').textContent = erro || '';
}
function dataHoraBR(iso) {
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

async function contagensAtuais() {
  const atuais = {};
  for (const t of BackupCore.TABELAS) {
    const { count, error } = await db.from(t).select('id', { count: 'exact', head: true });
    atuais[t] = error ? null : count;
  }
  return atuais;
}

async function carregarStatus() {
  const { data, error } = await db.from('backup_status').select('*').order('ultimo_backup', { ascending: false }).limit(1);
  const aviso = $('status-aviso');
  aviso.hidden = true;
  if (error) {
    console.error(error);
    $('status-texto').textContent = 'Não foi possível consultar o status. Confira se o SQL do backup foi executado no Supabase.';
    return;
  }
  if (!data.length) {
    $('status-texto').textContent = 'Nenhum backup automático registrado ainda.';
    aviso.textContent = 'Configure o repositório de backup no GitHub (passo a passo no arquivo LEIA-ME) para ter um backup diário.';
    aviso.hidden = false;
    return;
  }
  const b = data[0];
  const horas = (Date.now() - Date.parse(b.ultimo_backup)) / 3600000;
  $('status-texto').textContent = `Último backup automático: ${dataHoraBR(b.ultimo_backup)}` + (b.registros !== null && b.registros !== undefined ? ` (${b.registros} registros).` : '.');

  const avisos = [];
  if (horas > 48) avisos.push(`O último backup foi há ${Math.floor(horas / 24)} dias. Confira a aba Actions do repositório de backup no GitHub: a execução diária pode estar falhando.`);

  // Confere se o backup automático está lendo todas as tabelas (regras do usuário de backup e versão do script).
  let lidas = null;
  try { lidas = JSON.parse(b.detalhe); } catch (e) { lidas = null; }
  if (lidas && typeof lidas === 'object') {
    const atuais = await contagensAtuais();
    const faltam = BackupCore.TABELAS.filter((t) => lidas[t] === undefined);
    if (faltam.length) avisos.push(`O backup automático ainda não inclui: ${faltam.join(', ')}. Atualize o arquivo backup-core.js do repositório de backup e rode o SQL de permissões (atualizacao_4_backup.sql).`);
    const vazias = BackupCore.TABELAS.filter((t) => lidas[t] === 0 && atuais[t] > 0);
    if (vazias.length) avisos.push(`O backup automático leu 0 registros de ${vazias.join(', ')}, mas existem dados no sistema. Confira as regras de leitura do usuário de backup (SQL).`);
  }
  aviso.textContent = avisos.join(' ');
  aviso.hidden = avisos.length === 0;
}

function lerSenhaNova() {
  const s = $('bk-senha').value;
  if (s.length < 8) { mensagem('', 'A senha do backup precisa ter pelo menos 8 caracteres.'); return null; }
  if (s !== $('bk-senha2').value) { mensagem('', 'As senhas não são iguais.'); return null; }
  return s;
}

async function buscarPagina(tabela, desloc, limite) {
  const { data, error } = await db.from(tabela).select('*').order('id', { ascending: true }).range(desloc, desloc + limite - 1);
  if (error) throw new Error(`${tabela}: ${error.message}`);
  return data;
}

async function baixar() {
  mensagem('', '');
  const senha = lerSenhaNova();
  if (!senha) return;
  $('btn-baixar').disabled = true;
  try {
    const tabelas = await BackupCore.lerTudo(buscarPagina);
    const conteudo = BackupCore.montarConteudo(tabelas, 'navegador');
    const bytes = await BackupCore.cifrar(JSON.stringify(conteudo), senha);
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const nome = `backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}.nembak`;
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    mensagem(`Backup baixado: ${nome} (${BackupCore.contar(conteudo).total} registros). Guarde o arquivo e a senha em lugar seguro.`, '');
  } catch (e) {
    console.error(e);
    mensagem('', 'Não foi possível criar o backup: ' + e.message);
  }
  $('btn-baixar').disabled = false;
}

async function restaurar() {
  mensagem('', '');
  $('progresso').textContent = '';
  const arquivo = $('bk-arquivo').files[0];
  const senha = $('bk-senha-rest').value;
  if (!arquivo) { mensagem('', 'Escolha o arquivo de backup.'); return; }
  if (!senha) { mensagem('', 'Digite a senha do arquivo.'); return; }

  let conteudo;
  try {
    const texto = await BackupCore.decifrar(new Uint8Array(await arquivo.arrayBuffer()), senha);
    conteudo = JSON.parse(texto);
  } catch (e) {
    mensagem('', e.message === 'SENHA' ? 'Senha incorreta ou arquivo danificado.' : 'Este arquivo não é um backup válido do Nutre em Mim.');
    return;
  }
  const problema = BackupCore.validar(conteudo);
  if (problema) { mensagem('', problema); return; }

  const { porTabela, total } = BackupCore.contar(conteudo);
  const resumo = `${porTabela.pacientes} pacientes, ${porTabela.avaliacoes} avaliações, ${porTabela.planos} planos, ${porTabela.alimentos_proprios} alimentos próprios`;
  const quando = conteudo.criadoEm ? ' de ' + dataHoraBR(conteudo.criadoEm) : '';
  if (!confirm(`Restaurar o backup${quando}?\n\n${resumo} (${total} registros no total).\n\nRegistros com o mesmo identificador serão atualizados com os dados do backup. Nada será apagado.`)) return;

  $('btn-restaurar').disabled = true;
  try {
    await BackupCore.restaurar(db, conteudo, sessao.user.id, (t, feito, tot) => { $('progresso').textContent = `Restaurando ${t}: ${feito} de ${tot}...`; });
    $('progresso').textContent = '';
    mensagem(`Backup restaurado: ${total} registros. Abra as outras abas para conferir.`, '');
  } catch (e) {
    console.error(e);
    mensagem('', 'A restauração parou: ' + e.message + '. Nada foi apagado; você pode tentar de novo.');
  }
  $('btn-restaurar').disabled = false;
}
