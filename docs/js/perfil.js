// Perfil profissional: nome, contato e logotipo usados na impressão do plano alimentar.
'use strict';

const $ = (id) => document.getElementById(id);
let sessao = null;
let logo = '';   // imagem em formato data URL (já reduzida)

(async function iniciar() {
  sessao = await exigirLogin();
  if (!sessao) return;
  $('btn-sair').addEventListener('click', sair);
  $('form-perfil').addEventListener('submit', salvar);
  $('p-logo').addEventListener('change', escolherLogo);
  $('btn-remover-logo').addEventListener('click', () => { logo = ''; $('p-logo').value = ''; mostrarLogo(); });

  const { data, error } = await db.from('perfil_profissional').select('*').maybeSingle();
  if (error) {
    console.error(error);
    $('erro').textContent = 'Não foi possível carregar o perfil. Confira se o SQL de atualização foi executado no Supabase.';
    return;
  }
  if (data) {
    $('p-nome').value = data.nome || '';
    $('p-esp').value = data.especialidade || '';
    $('p-crn').value = data.crn || '';
    $('p-tel').value = data.telefone || '';
    $('p-email').value = data.email || '';
    logo = data.logo || '';
  }
  mostrarLogo();
})();

function mostrarLogo() {
  const img = $('logo-img');
  img.hidden = !logo;
  if (logo) img.src = logo;
  $('btn-remover-logo').hidden = !logo;
}

// Reduz a imagem (lado maior de 320 px) para não pesar no banco.
function reduzir(arquivo) {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 320 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * escala));
      c.height = Math.max(1, Math.round(img.height * escala));
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let saida = c.toDataURL('image/png');
      if (saida.length > 300000) {   // PNG grande: tenta JPEG com fundo branco
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = '#ffffff';
        g.fillRect(0, 0, c.width, c.height);
        saida = c.toDataURL('image/jpeg', 0.85);
      }
      saida.length > 400000 ? falha(new Error('grande')) : ok(saida);
    };
    img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('invalida')); };
    img.src = url;
  });
}

async function escolherLogo() {
  $('erro').textContent = '';
  const arquivo = $('p-logo').files[0];
  if (!arquivo) return;
  if (!arquivo.type.startsWith('image/') || arquivo.size > 8 * 1024 * 1024) {
    $('erro').textContent = 'Escolha uma imagem (PNG, JPG ou WebP) de até 8 MB.';
    return;
  }
  try {
    logo = await reduzir(arquivo);
    mostrarLogo();
  } catch (e) {
    $('erro').textContent = e.message === 'grande' ? 'A imagem ficou grande demais mesmo reduzida. Use uma versão mais simples.' : 'Não foi possível ler essa imagem.';
  }
}

async function salvar(e) {
  e.preventDefault();
  $('erro').textContent = '';
  $('ok').textContent = '';
  const dados = {
    user_id: sessao.user.id,
    nome: $('p-nome').value.trim() || null,
    especialidade: $('p-esp').value.trim() || null,
    crn: $('p-crn').value.trim() || null,
    telefone: $('p-tel').value.trim() || null,
    email: $('p-email').value.trim() || null,
    logo: logo || null,
    atualizado_em: new Date().toISOString(),
  };
  $('btn-salvar').disabled = true;
  const { error } = await db.from('perfil_profissional').upsert(dados, { onConflict: 'user_id' });
  $('btn-salvar').disabled = false;
  if (error) {
    console.error(error);
    $('erro').textContent = 'Não foi possível salvar o perfil.';
    return;
  }
  $('ok').textContent = 'Perfil salvo.';
}
