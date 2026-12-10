// Gráfico de distribuição energética por refeição (barras de proteínas, carboidratos e lipídios em kcal).
'use strict';

(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const SERIES = [
    ['prot', 'Proteínas', 4],
    ['carb', 'Carboidratos', 4],
    ['lip', 'Lipídios', 9],
  ];

  function svgEl(nome, atributos, texto) {
    const e = document.createElementNS(NS, nome);
    Object.entries(atributos || {}).forEach(([k, v]) => e.setAttribute(k, v));
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  const inteiro = (v) => Math.round(v).toLocaleString('pt-BR');
  const cortar = (t, max) => (t.length > max ? t.slice(0, max - 1) + '…' : t);

  // Maior valor do eixo: arredonda para cima em um número "redondo".
  function topoEixo(maximo) {
    const passos = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
    const passo = passos.find((p) => p * 5 >= maximo) || Math.ceil(maximo / 5);
    return { passo, topo: passo * Math.max(1, Math.ceil(maximo / passo)) };
  }

  // area: elemento da tela; refeicoes: do plano; porRefeicao e total: vindos de Nutricao.totais.
  function desenhar(area, refeicoes, porRefeicao, total) {
    area.replaceChildren();
    const grupos = refeicoes.map((ref, i) => ({
      nome: ref.nome || 'Refeição',
      horario: ref.horario || '',
      kcal: porRefeicao[i] ? porRefeicao[i].kcal : 0,
      barras: SERIES.map(([k, rotulo, fator]) => ({ k, rotulo, valor: porRefeicao[i] ? porRefeicao[i][k] * fator : 0 })),
    }));
    const maximo = Math.max(0, ...grupos.flatMap((g) => g.barras.map((b) => b.valor)));
    if (!(maximo > 0)) {
      const p = document.createElement('p');
      p.className = 'nota';
      p.textContent = 'Adicione alimentos às refeições para ver o gráfico.';
      area.append(p);
      return;
    }

    const legenda = document.createElement('div');
    legenda.className = 'grafico-legenda';
    SERIES.forEach(([k, rotulo]) => {
      const item = document.createElement('span');
      const cor = document.createElement('i');
      cor.className = 'cor-' + k;
      item.append(cor, rotulo);
      legenda.append(item);
    });

    const esq = 56, dir = 10, cima = 24, alturaBarras = 240, baixo = 52;
    const larguraGrupo = 170;
    const largura = esq + dir + larguraGrupo * Math.max(grupos.length, 4);
    const altura = cima + alturaBarras + baixo;
    const base = cima + alturaBarras;
    const { passo, topo } = topoEixo(maximo * 1.05);
    const y = (v) => base - (v / topo) * alturaBarras;

    const svg = svgEl('svg', { viewBox: `0 0 ${largura} ${altura}`, class: 'grafico-refeicoes', role: 'img' });
    svg.style.minWidth = Math.round(largura * 0.7) + 'px';
    svg.setAttribute('aria-label', 'Energia por refeição. ' + grupos.map((g) =>
      `${g.nome}: ${inteiro(g.kcal)} kcal (${g.barras.map((b) => `${b.rotulo} ${inteiro(b.valor)}`).join(', ')})`).join('; '));

    for (let v = 0; v <= topo; v += passo) {
      svg.append(svgEl('line', { x1: esq, x2: largura - dir, y1: y(v), y2: y(v), class: 'grade' }));
      svg.append(svgEl('text', { x: esq - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'eixo' }, inteiro(v)));
    }
    svg.append(svgEl('text', { x: esq - 8, y: 12, 'text-anchor': 'end', class: 'eixo' }, 'kcal'));

    const larguraBarra = 38, folga = 6;
    grupos.forEach((g, i) => {
      const inicio = esq + i * larguraGrupo;
      const centro = inicio + larguraGrupo / 2;
      const x0 = centro - (larguraBarra * 3 + folga * 2) / 2;
      g.barras.forEach((b, j) => {
        if (!(b.valor > 0)) return;
        const x = x0 + j * (larguraBarra + folga);
        const barra = svgEl('rect', { x, y: y(b.valor), width: larguraBarra, height: base - y(b.valor), rx: 3, class: 'barra-' + b.k });
        barra.append(svgEl('title', {}, `${g.nome} · ${b.rotulo}: ${inteiro(b.valor)} kcal`));
        svg.append(barra);
        svg.append(svgEl('text', { x: x + larguraBarra / 2, y: y(b.valor) - 5, 'text-anchor': 'middle', class: 'valor' }, inteiro(b.valor)));
      });
      const titulo = (g.horario ? g.horario + ' · ' : '') + g.nome;
      svg.append(svgEl('text', { x: centro, y: base + 20, 'text-anchor': 'middle', class: 'refeicao-rotulo' }, cortar(titulo, 25)));
      const pct = total.kcal > 0 ? (g.kcal / total.kcal) * 100 : 0;
      svg.append(svgEl('text', { x: centro, y: base + 40, 'text-anchor': 'middle', class: 'eixo' }, `${inteiro(g.kcal)} kcal (${inteiro(pct)}%)`));
    });

    const caixa = document.createElement('div');
    caixa.className = 'grafico-caixa';
    caixa.append(svg);
    area.append(legenda, caixa);
  }

  window.GraficoRefeicoes = { desenhar };
})();
