// Link do plano para o paciente (usa as variáveis do plano.js: plano, paciente, perfil, subst, sujo).
'use strict';

(function () {
  const janela = $('janela-link');
  let linkAtual = null;   // registro em plano_links do plano aberto

  const enderecoDe = (token) => new URL('ver.html', location.href).href.split('#')[0] + '#' + token;

  function gerarToken() {
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_');
  }

  // Cópia do plano com apenas o que o paciente pode ver.
  function montarConteudo() {
    const mostrarNutri = $('chk-nutri').checked;
    const mostrarGramas = $('chk-gramas').checked;
    const r = Nutricao.totais(plano.refeicoes, resolver);
    const pf = perfil || {};
    return {
      paciente: paciente.nome,
      plano: plano.nome.trim(),
      data: plano.data_plano,
      orientacoes: plano.observacoes.trim(),
      resumo: mostrarNutri ? { kcal: r.total.kcal, prot: r.total.prot, carb: r.total.carb, lip: r.total.lip } : null,
      refeicoes: plano.refeicoes.map((ref, i) => ({
        nome: ref.nome || 'Refeição',
        horario: ref.horario || '',
        obs: ref.obs || '',
        kcal: mostrarNutri ? r.porRefeicao[i].kcal : null,
        itens: ref.itens.map((it) => ({ nome: it.nome, quantidade: textoQuantidade(it, mostrarGramas), trocas: (it.trocas || '').trim() })),
      })),
      listas: subst
        ? subst.grupos.filter((g) => plano.gruposTrocas.includes(g.id))
          .map((g) => ({ titulo: g.titulo, regra: g.regra || '', texto: g.texto || '', linhas: g.linhas }))
        : [],
      profissional: {
        nome: pf.nome || '', especialidade: pf.especialidade || '', crn: pf.crn || '',
        telefone: pf.telefone || '', email: pf.email || '', logo: pf.logo || '',
      },
    };
  }

  function mostrarLink() {
    const valido = linkAtual && new Date(linkAtual.expira_em) > new Date();
    $('link-pronto').hidden = !valido;
    $('btn-link-cancelar-link').hidden = !linkAtual;
    $('btn-link-gerar').textContent = valido ? 'Atualizar plano e validade' : 'Gerar link';
    if (!linkAtual) { $('link-situacao').textContent = 'Este plano ainda não tem link.'; return; }
    const ate = new Date(linkAtual.expira_em).toLocaleDateString('pt-BR');
    $('link-situacao').textContent = valido ? `Link válido até ${ate}.` : `O link venceu em ${ate}. Gere novamente para reativar.`;
    if (!valido) return;
    const url = enderecoDe(linkAtual.token);
    $('link-url').value = url;
    const nome = paciente.nome.trim().split(/\s+/)[0];
    const texto = `Olá, ${nome}! Seu plano alimentar está disponível neste link (válido até ${ate}):\n${url}`;
    const wa = AgendaLogica.linkWhatsApp(paciente.telefone, texto);
    $('link-whats').hidden = !wa;
    if (wa) $('link-whats').href = wa;
    $('link-sem-tel').hidden = !!wa;
    $('link-local').hidden = !['127.0.0.1', 'localhost'].includes(location.hostname);
  }

  async function abrir() {
    $('erro-plano').textContent = '';
    if (!plano.id || sujo) {
      $('erro-plano').textContent = 'Salve o plano antes de enviar o link ao paciente.';
      avisar('Salve o plano antes de enviar o link.');
      return;
    }
    const { data, error } = await db.from('plano_links').select('id, token, expira_em').eq('plano_id', plano.id).maybeSingle();
    if (error) {
      console.error(error);
      avisar('Não foi possível consultar o link (rode o SQL link-paciente.sql no Supabase).');
      return;
    }
    linkAtual = data;
    $('erro-link').textContent = '';
    $('link-dias').value = 90;
    mostrarLink();
    janela.showModal();
  }

  async function gerar() {
    $('erro-link').textContent = '';
    const dias = Number($('link-dias').value);
    if (!Number.isInteger(dias) || dias < 1 || dias > 365) {
      $('erro-link').textContent = 'Informe a validade em dias, de 1 a 365.';
      return;
    }
    const dados = {
      plano_id: plano.id,
      token: linkAtual ? linkAtual.token : gerarToken(),
      conteudo: montarConteudo(),
      expira_em: new Date(Date.now() + dias * 86400000).toISOString(),
    };
    $('btn-link-gerar').disabled = true;
    const { data, error } = await db.from('plano_links').upsert(dados, { onConflict: 'plano_id' }).select('id, token, expira_em').single();
    $('btn-link-gerar').disabled = false;
    if (error) { console.error(error); $('erro-link').textContent = 'Não foi possível gerar o link.'; return; }
    linkAtual = data;
    mostrarLink();
  }

  async function cancelar() {
    if (!confirm('Cancelar o link? O paciente não conseguirá mais abrir o plano por ele.')) return;
    const { error } = await db.from('plano_links').delete().eq('id', linkAtual.id);
    if (error) { console.error(error); $('erro-link').textContent = 'Não foi possível cancelar o link.'; return; }
    linkAtual = null;
    mostrarLink();
  }

  async function copiar() {
    try { await navigator.clipboard.writeText($('link-url').value); avisar('Link copiado.'); }
    catch { $('link-url').select(); }
  }

  $('btn-link').addEventListener('click', abrir);
  $('btn-link-gerar').addEventListener('click', gerar);
  $('btn-link-cancelar-link').addEventListener('click', cancelar);
  $('btn-link-copiar').addEventListener('click', copiar);
  $('btn-link-fechar').addEventListener('click', () => janela.close());
})();
