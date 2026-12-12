/*
  Lógica da agenda de retornos (funções puras: não mexem na tela nem no banco).
  Um retorno: { id, paciente_id, inicio (ISO), tipo, status: agendado | realizado | faltou | cancelado, observacao }.
*/
(function (raiz) {
  'use strict';

  const inicioDoDia = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const p2 = (n) => String(n).padStart(2, '0');
  const chaveDia = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const ms = (r) => Date.parse(r.inicio);

  // Junta "AAAA-MM-DD" e "HH:MM" (horário local) em um Date. Devolve null se inválido.
  function combinarDataHora(data, hora) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '') || !/^\d{2}:\d{2}$/.test(hora || '')) return null;
    const [a, m, d] = data.split('-').map(Number);
    const [h, mi] = hora.split(':').map(Number);
    const x = new Date(a, m - 1, d, h, mi, 0, 0);
    return Number.isNaN(x.getTime()) || x.getMonth() !== m - 1 ? null : x;
  }

  // Filtros da lista. "proximos" = hoje e dias seguintes ainda agendados; "atrasados" = agendados de dias anteriores sem baixa.
  function filtrar(retornos, filtro, agora = new Date()) {
    const hoje = inicioDoDia(agora).getTime();
    let lista;
    if (filtro === 'proximos') lista = retornos.filter((r) => r.status === 'agendado' && ms(r) >= hoje);
    else if (filtro === 'atrasados') lista = retornos.filter((r) => r.status === 'agendado' && ms(r) < hoje);
    else if (filtro === 'realizados') lista = retornos.filter((r) => r.status === 'realizado');
    else if (filtro === 'faltas') lista = retornos.filter((r) => r.status === 'faltou' || r.status === 'cancelado');
    else lista = retornos.slice();
    const crescente = filtro === 'proximos' || filtro === 'atrasados';
    return lista.sort((a, b) => (crescente ? ms(a) - ms(b) : ms(b) - ms(a)));
  }

  // Agrupa uma lista (já ordenada) por dia local.
  function agruparPorDia(lista) {
    const grupos = [];
    lista.forEach((r) => {
      const d = new Date(r.inicio);
      const chave = chaveDia(d);
      let g = grupos[grupos.length - 1];
      if (!g || g.chave !== chave) { g = { chave, data: inicioDoDia(d), itens: [] }; grupos.push(g); }
      g.itens.push(r);
    });
    return grupos;
  }

  // Pacientes ativos sem nenhum retorno agendado de hoje em diante. "ultimo" = data do último retorno realizado (ou null).
  function semRetorno(pacientes, retornos, agora = new Date()) {
    const hoje = inicioDoDia(agora).getTime();
    const comFuturo = new Set(retornos.filter((r) => r.status === 'agendado' && ms(r) >= hoje).map((r) => r.paciente_id));
    const ultimo = {};
    retornos.filter((r) => r.status === 'realizado').forEach((r) => { if (!ultimo[r.paciente_id] || ms(r) > ultimo[r.paciente_id]) ultimo[r.paciente_id] = ms(r); });
    return pacientes
      .filter((p) => p.ativo && !comFuturo.has(p.id))
      .map((p) => ({ ...p, ultimo: ultimo[p.id] ? new Date(ultimo[p.id]) : null }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  function contadores(retornos, listaSemRetorno, agora = new Date()) {
    const hoje = inicioDoDia(agora).getTime();
    const amanha = hoje + 86400000;
    const em7 = hoje + 8 * 86400000;
    const ag = retornos.filter((r) => r.status === 'agendado');
    return {
      hoje: ag.filter((r) => ms(r) >= hoje && ms(r) < amanha).length,
      proximos7: ag.filter((r) => ms(r) >= hoje && ms(r) < em7).length,
      atrasados: ag.filter((r) => ms(r) < hoje).length,
      semRetorno: listaSemRetorno.length,
    };
  }

  // Outro retorno agendado a menos de 30 minutos do horário escolhido.
  function conflito(retornos, inicio, ignorarId) {
    const t = inicio.getTime();
    return retornos.find((r) => r.id !== ignorarId && r.status === 'agendado' && Math.abs(ms(r) - t) < 30 * 60000) || null;
  }

  // Telefone brasileiro em formato internacional (só dígitos). Devolve null se não parecer um telefone.
  function normalizarTelefone(tel) {
    let d = String(tel || '').replace(/\D/g, '');
    if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
    if (d.length === 10 || d.length === 11) return '55' + d;
    return null;
  }
  function linkWhatsApp(tel, texto) {
    const n = normalizarTelefone(tel);
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : null;
  }
  const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';

  function quando(inicio) {
    const d = new Date(inicio);
    const dia = d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `${dia}, às ${hora}`;
  }
  function mensagemLembrete({ nome, inicio, profissional }) {
    const q = quando(inicio);
    const artigo = /^(sábado|domingo)/.test(q) ? 'no' : 'na';
    return `Olá, ${primeiroNome(nome)}! Passando para lembrar do seu retorno${profissional ? ' com ' + profissional : ''} ${artigo} ${q}. Pode confirmar sua presença?`;
  }
  function mensagemAgendar({ nome, profissional }) {
    return `Olá, ${primeiroNome(nome)}! Aqui é ${profissional || 'da nutrição'}. Vamos agendar o seu retorno? Me diga quais dias e horários ficam melhores para você.`;
  }

  // Semanas (domingo a sábado) que cobrem o mês; mes de 0 a 11. Cada dia é um Date à meia-noite local.
  function gradeDoMes(ano, mes) {
    const primeiro = new Date(ano, mes, 1);
    const inicio = new Date(ano, mes, 1 - primeiro.getDay());
    const semanas = [];
    for (let d = new Date(inicio); d.getMonth() === mes || d <= primeiro || semanas.length === 0 || d.getDay() !== 0; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === 0) semanas.push([]);
      semanas[semanas.length - 1].push(new Date(d));
      if (d.getMonth() !== mes && d > primeiro && d.getDay() === 6) break;
    }
    return semanas;
  }

  // { 'AAAA-MM-DD': [retornos do dia em ordem de horário] }
  function porDia(retornos) {
    const mapa = {};
    retornos.slice().sort((a, b) => ms(a) - ms(b)).forEach((r) => {
      const k = chaveDia(new Date(r.inicio));
      (mapa[k] = mapa[k] || []).push(r);
    });
    return mapa;
  }

  const api = { gradeDoMes, porDia, inicioDoDia, chaveDia, combinarDataHora, filtrar, agruparPorDia, semRetorno, contadores, conflito, normalizarTelefone, linkWhatsApp, mensagemLembrete, mensagemAgendar, primeiroNome, quando };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.AgendaLogica = api;
})(typeof window !== 'undefined' ? window : globalThis);
