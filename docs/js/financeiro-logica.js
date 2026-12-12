// Regras do financeiro (sem tela): valores em centavos, situação de cada cobrança e totais.
(function (raiz) {
  'use strict';

  const centavos = (v) => Math.round(Number(v) * 100);

  // Aceita "150", "150,5", "1.234,56" e "150.50". Devolve centavos ou null se não for um valor válido.
  function lerValor(texto) {
    let t = String(texto || '').replace(/R\$|\s/g, '');
    if (!t) return null;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
    return Math.round(parseFloat(t) * 100);
  }
  const formatar = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const paraCampo = (c) => (c / 100).toFixed(2).replace('.', ',');

  // cobranca: linha do banco; pagamentos: lista de pagamentos dela; hoje: 'AAAA-MM-DD'.
  function situacao(cobranca, pagamentos, hoje) {
    const valor = centavos(cobranca.valor);
    const pago = pagamentos.reduce((s, p) => s + centavos(p.valor), 0);
    const saldo = Math.max(0, valor - pago);
    let status = 'pendente';
    if (saldo === 0) status = 'pago';
    else if (cobranca.vencimento && cobranca.vencimento < hoje) status = 'vencida';
    else if (pago > 0) status = 'parcial';
    return { valor, pago, saldo, status };
  }

  // linhas: [{ cobranca, ...situacao, pagamentos }]; mes: 'AAAA-MM'.
  function totais(linhas, mes) {
    let recebidoNoMes = 0, aReceber = 0, vencido = 0, qtdVencidas = 0;
    linhas.forEach((l) => {
      l.pagamentos.forEach((p) => { if (String(p.data_pagamento).startsWith(mes)) recebidoNoMes += centavos(p.valor); });
      if (l.status !== 'pago') aReceber += l.saldo;
      if (l.status === 'vencida') { vencido += l.saldo; qtdVencidas++; }
    });
    return { recebidoNoMes, aReceber, vencido, qtdVencidas };
  }

  const ABERTAS = ['pendente', 'parcial', 'vencida'];
  function filtrar(linhas, { paciente, situacao: filtro }) {
    return linhas.filter((l) => {
      if (paciente && l.cobranca.paciente_id !== paciente) return false;
      if (filtro === 'abertas') return ABERTAS.includes(l.status);
      if (filtro === 'vencidas') return l.status === 'vencida';
      if (filtro === 'pagas') return l.status === 'pago';
      return true;
    });
  }

  function mensagemCobranca({ nome, descricao, saldo, vencimento, profissional }) {
    const venc = vencimento ? ` (vencimento em ${vencimento.split('-').reverse().join('/')})` : '';
    return `Olá, ${nome}! Tudo bem? Passando para lembrar do pagamento de ${descricao}${venc}. Valor em aberto: ${formatar(saldo)}. Se você já pagou, é só desconsiderar esta mensagem. Obrigada!` + (profissional ? `\n${profissional}` : '');
  }

  const api = { centavos, lerValor, formatar, paraCampo, situacao, totais, filtrar, mensagemCobranca };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.FinanceiroLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
