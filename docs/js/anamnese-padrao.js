/*
  Perguntas iniciais do modelo de anamnese. São apenas um ponto de partida:
  a nutricionista pode editar, acrescentar e remover tudo em "Modelo de anamnese".
*/
(function (raiz) {
  'use strict';
  const LISTA = [
    ['Objetivo e rotina', 'Qual é o principal motivo da consulta e o que você espera alcançar?'],
    ['Objetivo e rotina', 'Já fez acompanhamento nutricional antes? Como foi a experiência?'],
    ['Objetivo e rotina', 'Qual é a sua ocupação e como é a sua rotina de trabalho ou estudo (horários)?'],

    ['História clínica', 'Possui alguma doença diagnosticada (por exemplo, diabetes, hipertensão, alterações de tireoide ou de colesterol)?'],
    ['História clínica', 'Faz uso de medicamentos? Quais, em que doses e horários?'],
    ['História clínica', 'Usa suplementos ou fitoterápicos? Quais?'],
    ['História clínica', 'Tem alergias ou intolerâncias alimentares?'],
    ['História clínica', 'Fez exames recentemente? Algum resultado alterado?'],
    ['História clínica', 'Já passou por cirurgias ou internações?'],
    ['História clínica', 'Há histórico de doenças na família?'],

    ['Hábitos de vida', 'Como é o seu sono (horário de dormir e acordar, qualidade)?'],
    ['Hábitos de vida', 'Pratica atividade física? Qual, com que frequência e duração?'],
    ['Hábitos de vida', 'Fuma ou consome bebida alcoólica? Com que frequência?'],
    ['Hábitos de vida', 'Quanto de água bebe por dia?'],
    ['Hábitos de vida', 'Como é o funcionamento do intestino (frequência e aspecto)?'],
    ['Hábitos de vida', 'Como está o seu nível de estresse e ansiedade no dia a dia?'],

    ['Histórico alimentar', 'Quem prepara as suas refeições e onde costuma fazê-las?'],
    ['Histórico alimentar', 'Quantas refeições faz por dia e em que horários?'],
    ['Histórico alimentar', 'Quais alimentos você gosta e quais não gosta?'],
    ['Histórico alimentar', 'Evita algum alimento por motivo de saúde, crença ou religião?'],
    ['Histórico alimentar', 'Com que frequência come fora de casa?'],
    ['Histórico alimentar', 'Tem episódios de compulsão, beliscos ou vontade de doce em algum horário do dia?'],
    ['Histórico alimentar', 'Recordatório de 24 horas: descreva o que comeu ontem, refeição por refeição.'],

    ['Observações', 'Outras informações que considera importantes.'],
  ];
  function criarId() { return 'q' + Math.random().toString(36).slice(2, 9); }
  // Devolve uma cópia nova, já com identificadores.
  function perguntas() { return LISTA.map(([secao, pergunta]) => ({ id: criarId(), secao, pergunta })); }
  const api = { perguntas, criarId };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  raiz.AnamnesePadrao = api;
})(typeof window !== 'undefined' ? window : globalThis);
