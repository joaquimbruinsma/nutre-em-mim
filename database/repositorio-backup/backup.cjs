'use strict';
/*
  Backup diário do Nutre em Mim.
  1) Entra no Supabase com o usuário de backup (somente leitura).
  2) Lê todas as tabelas, criptografa com a senha de backup e grava saida/backup-AAAA-MM-DD.nembak.
  3) Registra a data do backup na tabela backup_status (o que também conta como atividade no banco).
  Nada sensível é escrito no log: só contagens.
*/
const fs = require('fs');
const path = require('path');
const core = require('./backup-core.js');

const ENV = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'BACKUP_EMAIL', 'BACKUP_SENHA_LOGIN', 'BACKUP_SENHA_CRIPTO'];

function falhar(mensagem) {
  console.error('ERRO: ' + mensagem);
  process.exit(1);
}

async function requisitar(rotulo, url, opcoes) {
  let resposta;
  try {
    resposta = await fetch(url, opcoes);
  } catch (e) {
    throw new Error(`${rotulo}: não foi possível conectar ao Supabase (${e.message}).`);
  }
  const texto = await resposta.text();
  if (!resposta.ok) throw new Error(`${rotulo}: o Supabase respondeu com erro ${resposta.status}. ${texto.slice(0, 160)}`);
  try { return texto ? JSON.parse(texto) : null; } catch { throw new Error(`${rotulo}: resposta inesperada do Supabase.`); }
}

async function principal() {
  const faltando = ENV.filter((n) => !process.env[n]);
  if (faltando.length) falhar('faltam estas configurações (secrets) no GitHub: ' + faltando.join(', '));
  const base = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const chaveAnon = process.env.SUPABASE_ANON_KEY;

  // 1) login do usuário de backup
  const login = await requisitar('Login', `${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: chaveAnon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.BACKUP_EMAIL, password: process.env.BACKUP_SENHA_LOGIN }),
  });
  if (!login || !login.access_token || !login.user) throw new Error('Login: resposta sem token.');
  console.log('::add-mask::' + login.access_token);
  const cabecalhos = { apikey: chaveAnon, Authorization: 'Bearer ' + login.access_token };
  console.log('Login no Supabase: ok.');

  // 2) leitura das tabelas
  const tabelas = await core.lerTudo((tabela, desloc, limite) =>
    requisitar('Leitura de ' + tabela, `${base}/rest/v1/${tabela}?select=*&order=id.asc&limit=${limite}&offset=${desloc}`, { headers: cabecalhos }));
  const conteudo = core.montarConteudo(tabelas, 'github-actions');
  const { porTabela, total } = core.contar(conteudo);
  Object.entries(porTabela).forEach(([t, n]) => console.log(`  ${t}: ${n} registro(s)`));
  if (total === 0) {
    throw new Error('Nenhum registro foi lido. Confira se o SQL do usuário de backup foi executado (regras de leitura) e se o UID está certo.');
  }

  // 3) criptografia e gravação do arquivo
  const arquivoBytes = await core.cifrar(JSON.stringify(conteudo), process.env.BACKUP_SENHA_CRIPTO);
  const data = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const pasta = path.resolve(process.env.SAIDA || 'saida');
  fs.mkdirSync(pasta, { recursive: true });
  const arquivo = path.join(pasta, `backup-${data}.nembak`);
  fs.writeFileSync(arquivo, Buffer.from(arquivoBytes));
  console.log(`Arquivo criado: ${path.basename(arquivo)} (${arquivoBytes.length} bytes, ${total} registros).`);

  // 4) registro da data do backup (também conta como atividade no banco)
  try {
    await requisitar('Registro do backup', `${base}/rest/v1/backup_status?on_conflict=user_id`, {
      method: 'POST',
      headers: { ...cabecalhos, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: login.user.id, ultimo_backup: new Date().toISOString(), registros: total, detalhe: 'ok' }),
    });
    console.log('Data do backup registrada no Supabase.');
  } catch (e) {
    console.warn('AVISO: o backup foi criado, mas não foi possível registrar a data no Supabase. ' + e.message);
  }
}

principal().catch((e) => falhar(e.message));
