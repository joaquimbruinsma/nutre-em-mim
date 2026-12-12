/*
  Núcleo do backup: criptografia (AES-256-GCM com chave derivada da senha), leitura paginada das tabelas e restauração.
  Funciona no navegador e no Node 20+ (usa a Web Crypto API nos dois).
  Formato do arquivo .nembak: "NEMB3" + salt (16) + iv (12) + dados criptografados (com a etiqueta de autenticação no fim).
*/
(function (raiz) {
  'use strict';

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const MAGIC = enc.encode('NEMB3');
  const ITERACOES = 200000;
  // Ordem de restauração: quem é referenciado vem antes (avaliações e planos dependem dos pacientes).
  const TABELAS = ['pacientes', 'alimentos_proprios', 'perfil_profissional', 'anamnese_modelo', 'avaliacoes', 'planos', 'consultas', 'consulta_anexos', 'cobrancas', 'pagamentos', 'anamneses', 'retornos'];
  // Tabelas em que há uma única linha por usuário: o conflito é resolvido por user_id.
  const UNICAS_POR_USUARIO = ['perfil_profissional', 'anamnese_modelo'];

  const cripto = () => raiz.crypto.subtle;

  async function chaveDaSenha(senha, salt, uso) {
    const base = await cripto().importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveKey']);
    return cripto().deriveKey({ name: 'PBKDF2', salt, iterations: ITERACOES, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, [uso]);
  }

  async function cifrar(texto, senha) {
    const salt = raiz.crypto.getRandomValues(new Uint8Array(16));
    const iv = raiz.crypto.getRandomValues(new Uint8Array(12));
    const chave = await chaveDaSenha(senha, salt, 'encrypt');
    const dados = new Uint8Array(await cripto().encrypt({ name: 'AES-GCM', iv }, chave, enc.encode(texto)));
    const saida = new Uint8Array(MAGIC.length + 28 + dados.length);
    saida.set(MAGIC, 0);
    saida.set(salt, MAGIC.length);
    saida.set(iv, MAGIC.length + 16);
    saida.set(dados, MAGIC.length + 28);
    return saida;
  }

  // Lança 'FORMATO' (não é um backup deste sistema) ou 'SENHA' (senha errada ou arquivo alterado).
  async function decifrar(bytes, senha) {
    const m = MAGIC.length;
    if (!bytes || bytes.length < m + 28 + 16 || dec.decode(bytes.slice(0, m)) !== 'NEMB3') throw new Error('FORMATO');
    const salt = bytes.slice(m, m + 16);
    const iv = bytes.slice(m + 16, m + 28);
    const dados = bytes.slice(m + 28);
    const chave = await chaveDaSenha(senha, salt, 'decrypt');
    try {
      return dec.decode(await cripto().decrypt({ name: 'AES-GCM', iv }, chave, dados));
    } catch {
      throw new Error('SENHA');
    }
  }

  // buscar(tabela, deslocamento, limite) devolve um lote de linhas. Lê tudo, página por página.
  async function lerTudo(buscar, limite = 1000) {
    const saida = {};
    for (const t of TABELAS) {
      const todas = [];
      for (let desloc = 0; ; desloc += limite) {
        const lote = await buscar(t, desloc, limite);
        if (!Array.isArray(lote)) throw new Error(`Resposta inválida ao ler a tabela ${t}.`);
        for (const l of lote) todas.push(l);
        if (lote.length < limite) break;
      }
      saida[t] = todas;
    }
    return saida;
  }

  function montarConteudo(tabelas, origem) {
    return { versao: 2, criadoEm: new Date().toISOString(), origem, tabelas };
  }

  function contar(conteudo) {
    const porTabela = {};
    let total = 0;
    TABELAS.forEach((t) => { const n = ((conteudo.tabelas || {})[t] || []).length; porTabela[t] = n; total += n; });
    return { porTabela, total };
  }

  // Devolve uma mensagem de erro ou null se o conteúdo parece um backup válido.
  function validar(c) {
    if (!c || typeof c !== 'object' || c.versao !== 2 || !c.tabelas || typeof c.tabelas !== 'object') return 'O arquivo não tem o formato de um backup deste sistema.';
    for (const t of TABELAS) {
      if (c.tabelas[t] !== undefined && !Array.isArray(c.tabelas[t])) return `A tabela ${t} do backup está inválida.`;
    }
    return null;
  }

  // Grava os dados do backup no Supabase como o usuário logado (idempotente: pode rodar mais de uma vez).
  // db: cliente do supabase-js. userId: id do usuário logado (os registros passam a pertencer a ele).
  async function restaurar(db, conteudo, userId, progresso, tamanhoLote = 200) {
    for (const t of TABELAS) {
      const linhas = (conteudo.tabelas || {})[t] || [];
      const conflito = UNICAS_POR_USUARIO.includes(t) ? 'user_id' : 'id';
      for (let i = 0; i < linhas.length; i += tamanhoLote) {
        const lote = linhas.slice(i, i + tamanhoLote).map((l) => ({ ...l, user_id: userId }));
        const { error } = await db.from(t).upsert(lote, { onConflict: conflito });
        if (error) throw new Error(`${t}: ${error.message}`);
        if (progresso) progresso(t, Math.min(i + tamanhoLote, linhas.length), linhas.length);
      }
    }
  }

  const api = { TABELAS, cifrar, decifrar, lerTudo, montarConteudo, contar, validar, restaurar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.BackupCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
