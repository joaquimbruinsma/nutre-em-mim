// Restaura os arquivos de exames a partir do backup semanal (.nemex). Usa $ e sessao do backup.js.
'use strict';

(function () {
  const TIPOS = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  const semDona = (caminho) => caminho.split('/').slice(1).join('/');

  async function restaurarExames() {
    const saida = $('ex-progresso');
    const arquivo = $('ex-arquivo').files[0];
    const senha = $('ex-senha').value;
    if (!arquivo || !senha) { saida.textContent = 'Escolha o arquivo e digite a senha.'; return; }
    let conteudo;
    try {
      conteudo = JSON.parse(await BackupCore.decifrar(new Uint8Array(await arquivo.arrayBuffer()), senha));
      if (conteudo.tipo !== 'exames' || !Array.isArray(conteudo.arquivos)) throw new Error('FORMATO');
    } catch (e) {
      saida.textContent = e.message === 'SENHA' ? 'Senha incorreta ou arquivo danificado.' : 'Este arquivo não é um backup de exames.';
      return;
    }
    if (!confirm(`Restaurar ${conteudo.arquivos.length} arquivo(s) de exames?`)) return;

    $('btn-exames').disabled = true;
    try {
      const anexos = await lerAnexos();
      let feitos = 0, ignorados = 0;
      for (const a of conteudo.arquivos) {
        const linha = anexos.find((x) => semDona(x.caminho) === semDona(a.caminho));
        if (!linha) { ignorados++; continue; }
        const caminho = `${sessao.user.id}/${semDona(a.caminho)}`;
        const bytes = Uint8Array.from(atob(a.base64), (c) => c.charCodeAt(0));
        const tipo = TIPOS[caminho.split('.').pop()];
        const envio = await db.storage.from('exames').upload(caminho, new Blob([bytes], { type: tipo }), { contentType: tipo, upsert: true });
        if (envio.error) throw new Error(`${a.nome}: ${envio.error.message}`);
        if (linha.caminho !== caminho) {
          const { error } = await db.from('consulta_anexos').update({ caminho }).eq('id', linha.id);
          if (error) throw new Error(`${a.nome}: ${error.message}`);
        }
        feitos++;
        saida.textContent = `Restaurando: ${feitos} de ${conteudo.arquivos.length}...`;
      }
      saida.textContent = `${feitos} arquivo(s) restaurado(s).` + (ignorados ? ` ${ignorados} sem consulta no sistema foram ignorados.` : '');
    } catch (e) {
      console.error(e);
      saida.textContent = 'A restauração parou: ' + e.message;
    }
    $('btn-exames').disabled = false;
  }

  async function lerAnexos() {
    const todos = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await db.from('consulta_anexos').select('id, caminho').order('id').range(i, i + 999);
      if (error) throw new Error(error.message);
      todos.push(...data);
      if (data.length < 1000) return todos;
    }
  }

  $('btn-exames').addEventListener('click', restaurarExames);
})();
