/*
  Lógica do plano alimentar (funções puras: não mexem na tela nem no banco).
  Todos os valores de alimentos são por 100 g. Quantidades em gramas.
  Fonte dos dados da TACO: NEPA-UNICAMP (2011), 4. ed. rev. e ampl.
*/
(function (raiz) {
  'use strict';

  const NUTRIENTES = [
    { k: 'kcal', rotulo: 'Energia', un: 'kcal', casas: 0, grupo: 'Macronutrientes' },
    { k: 'prot', rotulo: 'Proteínas', un: 'g', casas: 1, grupo: 'Macronutrientes' },
    { k: 'lip', rotulo: 'Lipídios', un: 'g', casas: 1, grupo: 'Macronutrientes' },
    { k: 'carb', rotulo: 'Carboidratos', un: 'g', casas: 1, grupo: 'Macronutrientes' },
    { k: 'fibra', rotulo: 'Fibra alimentar', un: 'g', casas: 1, grupo: 'Macronutrientes' },
    { k: 'sat', rotulo: 'Gorduras saturadas', un: 'g', casas: 1, grupo: 'Lipídios' },
    { k: 'mono', rotulo: 'Gorduras monoinsaturadas', un: 'g', casas: 1, grupo: 'Lipídios' },
    { k: 'poli', rotulo: 'Gorduras poli-insaturadas', un: 'g', casas: 1, grupo: 'Lipídios' },
    { k: 'col', rotulo: 'Colesterol', un: 'mg', casas: 0, grupo: 'Lipídios' },
    { k: 'ca', rotulo: 'Cálcio', un: 'mg', casas: 0, grupo: 'Minerais' },
    { k: 'mg', rotulo: 'Magnésio', un: 'mg', casas: 0, grupo: 'Minerais' },
    { k: 'p', rotulo: 'Fósforo', un: 'mg', casas: 0, grupo: 'Minerais' },
    { k: 'fe', rotulo: 'Ferro', un: 'mg', casas: 1, grupo: 'Minerais' },
    { k: 'na', rotulo: 'Sódio', un: 'mg', casas: 0, grupo: 'Minerais' },
    { k: 'k', rotulo: 'Potássio', un: 'mg', casas: 0, grupo: 'Minerais' },
    { k: 'zn', rotulo: 'Zinco', un: 'mg', casas: 1, grupo: 'Minerais' },
    { k: 'cu', rotulo: 'Cobre', un: 'mg', casas: 2, grupo: 'Minerais' },
    { k: 'mn', rotulo: 'Manganês', un: 'mg', casas: 2, grupo: 'Minerais' },
    { k: 'rae', rotulo: 'Vitamina A (RAE)', un: 'mcg', casas: 0, grupo: 'Vitaminas' },
    { k: 'tiamina', rotulo: 'Tiamina (B1)', un: 'mg', casas: 2, grupo: 'Vitaminas' },
    { k: 'riboflavina', rotulo: 'Riboflavina (B2)', un: 'mg', casas: 2, grupo: 'Vitaminas' },
    { k: 'piridoxina', rotulo: 'Piridoxina (B6)', un: 'mg', casas: 2, grupo: 'Vitaminas' },
    { k: 'niacina', rotulo: 'Niacina', un: 'mg', casas: 1, grupo: 'Vitaminas' },
    { k: 'vitc', rotulo: 'Vitamina C', un: 'mg', casas: 1, grupo: 'Vitaminas' },
  ];
  const CHAVES = NUTRIENTES.map((n) => n.k);

  // Minúsculas, sem acentos, espaços simples.
  function normalizar(texto) {
    return String(texto ?? '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  // Cada alimento ganha "_b" (texto de busca) e "ref" (identificador: taco:12 ou proprio:<uuid>).
  function prepararTaco(lista) {
    return lista.map((a) => ({ ...a, ref: 'taco:' + a.id, origem: 'taco', _b: normalizar(a.n) }));
  }
  // Alimento próprio: { id, nome, categoria, nutrientes: { kcal, prot, ... }, fonte }
  function prepararProprio(reg) {
    const n = reg.nutrientes || {};
    const a = { id: reg.id, n: reg.nome, ref: 'proprio:' + reg.id, origem: 'proprio', categoria: reg.categoria || '', fonte: reg.fonte || '' };
    CHAVES.forEach((k) => { a[k] = typeof n[k] === 'number' ? n[k] : null; });
    a._b = normalizar(reg.nome);
    return a;
  }

  // Alimentos da tabela de composição do IBGE (POF 2008-2009): { id, n, cod, pr: [preparos], kcal, prot, ... }
  function prepararIbge(lista) {
    return lista.map((a) => ({ ...a, ref: 'ibge:' + a.id, origem: 'ibge', _b: normalizar(a.n) }));
  }

  // Todas as palavras digitadas precisam aparecer no nome. Quem começa com a 1ª palavra vem antes.
  function buscar(indice, termo, limite = 12) {
    const palavras = normalizar(termo).split(' ').filter(Boolean);
    if (!palavras.length) return [];
    const achados = [];
    for (const a of indice) {
      if (!palavras.every((p) => a._b.includes(p))) continue;
      let pontos = 2;
      if (a._b.startsWith(palavras[0])) pontos = 0;
      else if (a._b.includes(' ' + palavras[0]) || a._b.includes(', ' + palavras[0])) pontos = 1;
      achados.push({ a, pontos });
    }
    achados.sort((x, y) => x.pontos - y.pontos || (x.a.origem === 'ibge' ? 1 : 0) - (y.a.origem === 'ibge' ? 1 : 0) || x.a.n.length - y.a.n.length || x.a.n.localeCompare(y.a.n, 'pt-BR'));
    return achados.slice(0, limite).map((x) => x.a);
  }

  const zerar = () => Object.fromEntries(CHAVES.map((k) => [k, 0]));

  // Nutrientes de uma porção. Valor ausente conta como 0, e "semEnergia" avisa quando o alimento não tem energia.
  function nutrientesDoItem(alimento, gramas) {
    const f = (Number(gramas) > 0 ? Number(gramas) : 0) / 100;
    const valores = zerar();
    CHAVES.forEach((k) => { if (typeof alimento[k] === 'number') valores[k] = alimento[k] * f; });
    return { valores, semEnergia: typeof alimento.kcal !== 'number' };
  }

  // refeicoes: [{ itens: [{ ref, nome, g }] }]. resolver(ref) devolve o alimento ou null.
  function totais(refeicoes, resolver) {
    const total = zerar();
    const porRefeicao = [];
    const semDados = new Set();
    const naoEncontrados = new Set();
    refeicoes.forEach((ref) => {
      const sub = zerar();
      (ref.itens || []).forEach((it) => {
        const alimento = resolver(it.ref);
        if (!alimento) { naoEncontrados.add(it.nome); return; }
        const r = nutrientesDoItem(alimento, it.g);
        if (r.semEnergia) semDados.add(alimento.n);
        CHAVES.forEach((k) => { sub[k] += r.valores[k]; total[k] += r.valores[k]; });
      });
      porRefeicao.push(sub);
    });
    return { total, porRefeicao, semDados: [...semDados], naoEncontrados: [...naoEncontrados] };
  }

  // Distribuição de macronutrientes pelas calorias dos próprios macros (4 × P + 9 × L + 4 × C).
  function distribuicao(total) {
    const kp = 4 * total.prot, kl = 9 * total.lip, kc = 4 * total.carb;
    const soma = kp + kl + kc;
    if (!(soma > 0)) return { prot: null, lip: null, carb: null };
    return { prot: (kp / soma) * 100, lip: (kl / soma) * 100, carb: (kc / soma) * 100 };
  }



  // ---------- Medidas caseiras (IBGE, POF 2008-2009) ----------
  const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'em', 'e', 'a', 'o', 'as', 'os', 'para', 'tipo', 'ou']);
  const PREPARO_PALAVRA = {
    cru: 1, crua: 1, crus: 1, cruas: 1, cozido: 2, cozida: 2, cozidos: 2, cozidas: 2,
    grelhado: 3, grelhada: 3, grelhados: 3, grelhadas: 3, assado: 4, assada: 4, assados: 4, assadas: 4,
    frito: 5, frita: 5, fritos: 5, fritas: 5, empanado: 6, empanada: 6, refogado: 7, refogada: 7,
  };
  // Radical simples, só para casar singular/plural e masculino/feminino (banana/bananas, cozido/cozida).
  function radical(p) {
    let t = p;
    if (t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
    if (t.length > 3 && /[ao]$/.test(t)) t = t.slice(0, -1);
    return t;
  }
  // Palavras que qualificam o produto sem mudar o alimento (não contam como diferença).
  const NEUTRAS = new Set(['organico', 'nao', 'especificado', 'industrializado', 'qualquer', 'marca', 'tipo', 'light', 'diet', 'comum', 'todos', 'etc', 'natural'].map(radical));
  // Nomes diferentes para o mesmo alimento (pão francês = pão de sal; frango = galinha), já em radical.
  const SINONIMOS = { frances: 'sal', frango: 'galinh', galinha: 'frang' };

  function tokensDe(nome) {
    const norm = normalizar(nome).replace(/[´'"\-]/g, ' ');
    const fora = norm.replace(/\([^)]*\)/g, ' ');   // nome sem o que está entre parênteses
    const quebrar = (t) => t.replace(/[(),.\/]/g, ' ').split(' ').filter((w) => w.length >= 2 && !STOP.has(w));
    const base = new Set();
    const principal = new Set();
    let primeiro = null;
    let preparo = 0;
    quebrar(norm).forEach((w) => {
      if (PREPARO_PALAVRA[w]) { preparo = preparo || PREPARO_PALAVRA[w]; return; }
      const r = radical(w);
      if (primeiro === null) primeiro = r;
      base.add(r);
      if (SINONIMOS[w]) base.add(SINONIMOS[w]);
    });
    quebrar(fora).forEach((w) => { if (!PREPARO_PALAVRA[w]) principal.add(radical(w)); });
    return { base, principal, primeiro, preparo };
  }

  const LIMITE_MEDIDA = { 'Colher de café': 12, 'Colher de chá': 25, 'Colher de sobremesa': 40, 'Colher de sopa': 90 };

  function prepararMedidas(dados) {
    return {
      fonte: dados.fonte,
      preparos: dados.preparos,
      tipos: dados.tipos,
      entradas: dados.entradas.map((e) => {
        const t = tokensDe(e.n);
        // Descarta pesos claramente implausíveis para a medida (erros pontuais da tabela de origem).
        const m = e.m.filter(([ti, g]) => {
          const max = LIMITE_MEDIDA[dados.tipos[ti]];
          return !(max && g > max);
        });
        return { c: e.c || null, po: e.p, n: e.n, p: e.p === 99 ? t.preparo : e.p, base: t.base, principal: t.principal, primeiro: t.primeiro, m };
      }).filter((e) => e.m.length),
    };
  }

  function pontuar(a, e) {
    if (!a.primeiro || !e.base.has(a.primeiro)) return -1;
    let comuns = 0;
    a.base.forEach((t) => { if (e.base.has(t)) comuns++; });
    const uniao = a.base.size + e.base.size - comuns;
    let s = comuns / uniao;
    if (e.primeiro && !a.base.has(e.primeiro)) s -= 0.3;
    e.principal.forEach((t) => { if (!a.base.has(t) && !NEUTRAS.has(t)) s -= 0.15; });
    if (comuns === a.base.size || comuns === e.base.size) s += 0.25;
    if (a.preparo && e.p) s += a.preparo === e.p ? 0.3 : -0.25;
    else if (!a.preparo && !e.p) s += 0.1;
    else if (!a.preparo && e.p) s -= 0.05;
    return s;
  }

  // Ordem em que as medidas aparecem na lista (as mais usadas primeiro).
  const ORDEM_MEDIDAS = ['Unidade', 'Unidade pequena', 'Fatia', 'Colher de sopa', 'Colher de sobremesa', 'Colher de chá', 'Colher de café',
    'Colher de arroz/servir', 'Concha', 'Escumadeira', 'Pegador', 'Xícara de chá', 'Xícara de café', 'Copo americano', 'Copo médio', 'Copo grande',
    'Pedaço', 'Porção', 'Prato raso', 'Prato fundo', 'Prato de sobremesa', 'Metade'];

  function ordenarMedidas(lista) {
    return lista.sort((m1, m2) => {
      const i1 = ORDEM_MEDIDAS.indexOf(m1.tipo), i2 = ORDEM_MEDIDAS.indexOf(m2.tipo);
      return (i1 < 0 ? 99 : i1) - (i2 < 0 ? 99 : i2) || m1.tipo.localeCompare(m2.tipo, 'pt-BR');
    });
  }

  // Medidas sugeridas para um alimento. Para alimentos do IBGE a ligação é exata, pelo código; para os demais, pelo nome.
  function medidasPara(med, nomeAlimento, minimo = 0.3, alimento = null) {
    if (alimento && alimento.origem === 'ibge' && alimento.cod) {
      const doCodigo = med.entradas.filter((e) => e.c === alimento.cod);
      const dosPreparos = doCodigo.filter((e) => alimento.pr.includes(e.po));
      const usar = dosPreparos.length ? dosPreparos : doCodigo;
      if (usar.length) {
        const vistos = new Map();
        usar.forEach((e) => e.m.forEach(([t, g]) => { if (!vistos.has(t)) vistos.set(t, g); }));
        return { referencia: alimento.n, pontuacao: 1, aproximada: false, exata: true,
          medidas: ordenarMedidas([...vistos].map(([t, g]) => ({ tipo: med.tipos[t], g }))), alternativas: [] };
      }
    }
    const a = tokensDe(nomeAlimento);
    const pontuadas = [];
    med.entradas.forEach((e) => {
      const s = pontuar(a, e);
      if (s >= minimo) pontuadas.push({ e, s });
    });
    if (!pontuadas.length) return null;
    pontuadas.sort((x, y) => y.s - x.s || x.e.n.length - y.e.n.length);
    const montar = (x) => {
      const lista = ordenarMedidas(x.e.m.map(([t, g]) => ({ tipo: med.tipos[t], g })));
      const prep = x.e.p && med.preparos ? med.preparos[String(x.e.p)] : '';
      return { referencia: x.e.n + (prep ? ` (${prep})` : ''), pontuacao: x.s, medidas: lista };
    };
    const melhor = montar(pontuadas[0]);
    melhor.aproximada = pontuadas[0].s < 0.6;
    melhor.alternativas = pontuadas.slice(1, 4).map(montar);
    return melhor;
  }

  // ---------- Rótulos de quantidade ("4 colheres de sopa") ----------
  const PLURAL_MEDIDA = {
    'colher de arroz/servir': 'colheres de arroz/servir', 'colher de café': 'colheres de café', 'colher de chá': 'colheres de chá',
    'colher de sobremesa': 'colheres de sobremesa', 'colher de sopa': 'colheres de sopa', 'copo americano': 'copos americanos',
    'copo de cafezinho': 'copos de cafezinho', 'copo de requeijão': 'copos de requeijão', 'copo grande': 'copos grandes', 'copo médio': 'copos médios',
    'copo tulipa': 'copos tulipa', 'prato de sobremesa': 'pratos de sobremesa', 'prato fundo': 'pratos fundos', 'prato raso': 'pratos rasos',
    'ponta de faca': 'pontas de faca', 'unidade pequena': 'unidades pequenas', 'xícara de café': 'xícaras de café', 'xícara de chá': 'xícaras de chá',
  };
  function pluralizar(nome) {
    const baixo = nome.toLowerCase().trim();
    if (PLURAL_MEDIDA[baixo]) return PLURAL_MEDIDA[baixo];
    const [primeira, ...resto] = baixo.split(' ');
    let p = primeira;
    if (p.endsWith('ão')) p = p.slice(0, -2) + 'ões';
    else if (p.endsWith('r') || p.endsWith('z')) p += 'es';
    else if (p.endsWith('s')) p = p;
    else if (p.endsWith('m')) p = p.slice(0, -1) + 'ns';
    else p += 's';
    return [p, ...resto].join(' ');
  }
  function numeroBR(v, casas = 2) {
    return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas });
  }
  // "4 colheres de sopa", "1 unidade", "100 g". Até 1 usa o singular.
  function rotuloQuantidade(qtd, un) {
    if (!(qtd > 0)) return '';
    if (!un || un === 'g') return `${numeroBR(qtd)} g`;
    const nome = qtd <= 1 ? un.toLowerCase().trim() : pluralizar(un);
    return `${numeroBR(qtd)} ${nome}`;
  }
  // Gramas de um item: quantidade × gramas por unidade (itens antigos só têm "g").
  function gramasDoItem(it) {
    if (!it) return 0;
    if (it.un) {
      if (it.un === 'g') return it.qtd > 0 ? it.qtd : 0;
      return it.qtd > 0 && it.gu > 0 ? Math.round(it.qtd * it.gu * 10) / 10 : 0;
    }
    return it.g > 0 ? it.g : 0;   // itens antigos: só "g"
  }

  // Tolerância para considerar o valor do plano "dentro da meta" (10%).
  const TOLERANCIA = 0.10;
  const KCAL_POR_G = { prot: 4, carb: 4, lip: 9 };

  // Metas de referência: { peso, kcal, modo: 'pct' | 'gkg', prot, carb, lip }.
  // modo 'pct': prot/carb/lip são % das calorias (precisa da energia).
  // modo 'gkg': são g por kg de peso (precisa do peso). Planos antigos, sem "modo", valem como 'pct'.
  function alvos(m) {
    const saida = { kcal: null, kcalDerivada: false, prot: null, carb: null, lip: null };
    if (!m) return saida;
    const kcal = m.kcal > 0 ? m.kcal : null;
    const peso = m.peso > 0 ? m.peso : null;
    saida.kcal = kcal;
    const ks = ['prot', 'carb', 'lip'];
    if (!ks.every((k) => typeof m[k] === 'number' && m[k] >= 0)) return saida;
    if (m.modo === 'gkg') {
      if (!peso) return saida;
      const gramas = {};
      let soma = 0;
      ks.forEach((k) => { gramas[k] = m[k] * peso; soma += gramas[k] * KCAL_POR_G[k]; });
      const base = kcal || soma;
      if (!kcal) { saida.kcal = soma; saida.kcalDerivada = true; }
      ks.forEach((k) => { saida[k] = { g: gramas[k], pct: base > 0 ? (gramas[k] * KCAL_POR_G[k] / base) * 100 : null }; });
    } else {
      if (!kcal) return saida;
      ks.forEach((k) => { saida[k] = { g: ((m[k] / 100) * kcal) / KCAL_POR_G[k], pct: m[k] }; });
    }
    return saida;
  }

  // Compara o valor do plano com a meta. direcao: 'abaixo' (falta), 'acima' (passou) ou 'igual'.
  function compararMeta(atual, alvo) {
    if (!(alvo > 0)) return null;
    const rel = Math.abs(atual - alvo) / alvo;
    return { rel, dentro: rel <= TOLERANCIA, direcao: rel <= 0.005 ? 'igual' : (atual < alvo ? 'abaixo' : 'acima') };
  }

  const api = { NUTRIENTES, CHAVES, normalizar, prepararTaco, prepararProprio, buscar, nutrientesDoItem, totais, distribuicao, TOLERANCIA, KCAL_POR_G, alvos, compararMeta, prepararMedidas, medidasPara, prepararIbge, pluralizar, rotuloQuantidade, gramasDoItem };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.Nutricao = api;
})(typeof window !== 'undefined' ? window : globalThis);
