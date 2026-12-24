// Página de detalhe da emenda (emenda.html). Dados inventados.
// Rodar: node --test testes/
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'assets', 'emenda.js'));

function emenda() {
  return {
    id: 'p7', numero: '202499990001', proposta_no_tce: null, ano: 2024, esfera: 'federal', fontes: { portal: true, tce: true }, autor: 'Fulano Exemplo',
    classificacao: { pix: true, fontes: { portal: 'Individual (Transferência Especial)', tce: { tipo: 'Individual' } }, conferencia: { situacao: 'confere' } },
    indicacao: { valor: 1000, objeto: 'Compra de <equipamento>', situacao: 'Em Execução', area: 'Saúde', lei: 'Lei 1/2024', prazo: '.', contratos: [] },
    dotacao: [{ ficha: '10', secretaria: '02.09 - SAÚDE', natureza: '3.3.90.30.00 - Material de Consumo' }],
    chegada: { portal: { repassado: 1000 }, tce: { recebido: 1000, primeiro_mes: '2024-07', parcelas: [{ mes: '2024-07', valor: 1000 }] },
      contas: [{ banco: 'Banco Exemplo', descricao: 'Conta da emenda' }], conferencia: { situacao: 'confere' } },
    rendimento: { portal: 0, tce: { total: 9, meses: [] }, conferencia: { situacao: 'so_no_tce', motivo: 'portal_sem_conta_cadastrada' } },
    empenhos: [
      { numero: '100', ano: 2024, data: '2024-09-10', credor: { tipo: 'empresa', nome: 'EMPRESA EXEMPLO LTDA', cnpj: '00.000.000/0001-91' }, historico: 'Serviço de exemplo',
        empenhado: { portal: 600, portal_empenhos: null, tce: 600, conferencia: { situacao: 'confere' } },
        liquidacoes: [{ numero: '5/2024', data: '2024-10-01', valor: 600, vencimento: '2024-10-10', nota_fiscal: { numero: '77', emissao: '2024-09-28', vencimento: '2024-10-10', valor: 600 } }],
        pagamentos: [{ data: '2024-10-15', valor: 570, tipo: 'pagamento', lancamento: '9/2024', portal: true, tce: true }, { data: '2024-10-15', valor: 30, tipo: 'retenção', lancamento: '9/2024', portal: true, tce: true }],
        pago: { portal_emendas: 570, portal_empenhos: 600, tce: 600, ultimo_pagamento: '2024-10-15', conferencia: { situacao: 'confere' }, modulo_emendas: { situacao: 'explicada', motivo: 'retencao' } },
        restos_a_pagar: null, prazos: { dias_empenho_ate_1o_pagamento: 35, dias_empenho_ate_ultimo_pagamento: 35, dias_1o_vencimento_nf_ate_1o_pagamento: 5 },
        processo: { tipo: 'Licitação', numero: '12/2024', modalidade: 'Pregão Eletrônico', numero_modalidade: '3/2024', vinculo: 'edital', credor_consta_entre_vencedores: true } },
      { numero: '200', ano: 2025, data: '2025-02-03', credor: { tipo: 'pessoa física' }, historico: null,
        empenhado: { portal: 100, portal_empenhos: null, tce: 150, conferencia: { situacao: 'diverge', motivo: 'valores_diferentes' } },
        liquidacoes: [], pagamentos: [{ data: '2025-03-01', valor: 100, tipo: 'pagamento', lancamento: '1/2025', portal: true, estornado: true }, { data: '2025-03-02', valor: -100, tipo: 'estorno', lancamento: '2/2025', portal: true }],
        pago: { portal_emendas: 0, portal_empenhos: 0, tce: null, conferencia: null, modulo_emendas: { situacao: 'igual' } }, restos_a_pagar: { inscrito: 100, cancelado: 0, pago: 0 }, prazos: {},
        processo: { tipo: 'Dispensa ou inexigibilidade', numero: '4/2025' } }],
    processos: [{ numero: '12/2024', tipo: 'Licitação', modalidade: 'Pregão - Eletrônico', edital: '3/2024', situacao: 'Homologada', objeto: 'Objeto de exemplo', valor_estimado: 900, valor_homologado: 800,
      homologacao: '2024-06-20', homologada_antes_da_chegada: true, vencedores: [{ tipo: 'empresa', nome: 'EMPRESA EXEMPLO LTDA', cnpj: '00.000.000/0001-91', valor: 800 }],
      documentos: [{ nome: 'Edital', url: 'https://exemplo.invalid/edital.pdf' }, { nome: 'Perigoso', url: 'javascript:alert(1)' }] }],
    empresas: [{ tipo: 'empresa', nome: 'EMPRESA EXEMPLO LTDA', cnpj: '00.000.000/0001-91', empenhos: 1, empenhado: 600, pago: 600 }, { tipo: 'pessoa física', empenhos: 1, empenhado: 100, pago: 0 }],
    totais: { indicado: 1000, recebido: { portal: 1000, tce: 1000 }, empenhado: 700, pago: { portal_emendas: 570, portal_empenhos: 600, tce: 600 }, rendendo: { situacao: 'rendendo', desde: '2024-07' } },
    documentos: [], aviso: null,
    conferencia: { chegada: { situacao: 'confere' }, rendimento: { situacao: 'so_no_tce', motivo: 'portal_sem_conta_cadastrada' }, classificacao: { situacao: 'confere' },
      empenhado: { confere: 1, diverge: 1 }, pagamentos: { confere: 1 }, modulo_emendas: { explicada: 1, igual: 1 }, situacoes: ['confere', 'diverge', 'so_no_tce'], tudo_confere: false },
    origem: { portal_emendas: { id: '7', url: 'https://exemplo.invalid/emendas/7' }, portal_empenhos: { url: 'https://exemplo.invalid', consulta: 'Despesas > Empenhos' },
      tce: { url: 'https://exemplo.invalid/tce', publicado_ate: '2024-12', arquivos: ['https://exemplo.invalid/csv/despesas-2024.zip'] }, transferegov: null },
    vinculo_tce: { por: 'numero', criterio: 'mesmo número, sem pontuação nem zero à esquerda' },
  };
}
const CTX = { motivos: { valores_diferentes: 'valores diferentes nas duas fontes', retencao: 'o módulo de emendas mostra o valor líquido', portal_sem_conta_cadastrada: 'o portal não tem a conta' },
  fontes: { portal: { coletado_em: '2026-12-23' }, tce: { coletado_em: '2026-12-23' } } };

test('acha o arquivo pelo número exato; números quase iguais não se confundem', () => {
  const R = { emendas: [{ id: 'p253', numero: '202300011111' }, { id: 'p170', numero: '2023.000.11111' }, { id: 't-x', numero: null }, { id: 't-y', numero: null }] };
  assert.strictEqual(D.achar(R, '202300011111').id, 'p253');
  assert.strictEqual(D.achar(R, '2023.000.11111').id, 'p170');
  assert.strictEqual(D.achar(R, '2023000111'), null);
  assert.strictEqual(D.achar(R, null), null);                    // sem número não escolhe uma das duas sem número
  assert.strictEqual(D.achar(R, null, 't-y').id, 't-y');
  assert.strictEqual(D.achar(R, null, '../segredo'), null);
  assert.strictEqual(D.endereco(R.emendas[1]), 'emenda.html?n=2023.000.11111');
  assert.strictEqual(D.endereco(R.emendas[2]), 'emenda.html?id=t-x');
});

test('linha do tempo junta por mês: chegada, homologação, empenhos e pagamentos (sem o estornado)', () => {
  const L = D.linhaDoTempo(emenda());
  assert.deepStrictEqual(L.map((m) => m.mes), ['2024-06', '2024-07', '2024-09', '2024-10', '2025-02']);
  assert.strictEqual(L[0].homologacoes.length, 1);
  assert.strictEqual(L[1].chegou, 1000);
  assert.deepStrictEqual([L[2].empenhos, L[2].empenhado], [1, 600]);
  assert.deepStrictEqual([L[3].pagamentos, L[3].pago], [2, 600]);    // pagamento + retenção
  assert.deepStrictEqual([L[4].empenhos, L[4].pagamentos], [1, 0]);  // o pagamento estornado e o estorno não contam
  assert.deepStrictEqual(D.linhaDoTempo({}), []);
});

test('a página mostra cabeçalho, conferência por fonte, sinais e explicações', () => {
  const h = D.render(emenda(), CTX);
  assert.match(h, /<h1[^>]*>Fulano Exemplo <small>· nº 202499990001 · 2024<\/small><\/h1>/);
  assert.match(h, /selo-pix">Emenda Pix</);
  assert.match(h, /Compra de &lt;equipamento&gt;/);                       // texto da fonte nunca vira HTML
  assert.match(h, /Chegou à Prefeitura <span class="carimbo" title/);      // confere
  assert.match(h, /Empenhado <span class="carimbo car-div"/);              // um empenho diverge
  assert.match(h, /Pago <span class="carimbo car-exp"/);                   // módulo de emendas sem a retenção
  assert.match(h, /<th scope="row">Rendimento<\/th>.*?car-so.*?o portal não tem a conta/);
  assert.match(h, /1 confere, 1 divergência \(de 2 empenhos\)/);
  assert.match(h, /pelo número da emenda \(mesmo número, sem pontuação nem zero à esquerda\)/);
  assert.match(h, /rendendo, desde jul\/2024/);
});

test('empenho: âncora, valores por fonte, nota fiscal, pagamentos em cada fonte e processo de compra', () => {
  const h = D.render(emenda(), CTX);
  assert.match(h, /<details class="ed-emp" id="empenho-100-2024">/);
  assert.match(h, /Nota fiscal 77, emitida em 28\/09\/2024, R\$\s600,00/);
  assert.match(h, /<td>15\/10\/2024<\/td><td>retenção[^<]*<small>· lançamento 9\/2024<\/small><\/td><td class="r">R\$\s30,00<\/td><td>sim<\/td><td>sim<\/td>/);
  assert.match(h, /class="ed-estorno"><td>02\/03\/2025<\/td><td>estorno/);
  assert.match(h, /35 dias do empenho ao 1º pagamento/);
  assert.match(h, /Licitação <a href="#processo-12-2024">12\/2024<\/a> · Pregão Eletrônico 3\/2024 <small>· ligado à licitação pelo número do edital<\/small> <small>· o credor consta entre os vencedores/);
  assert.match(h, /Dispensa ou inexigibilidade 4\/2025<\/p>/);            // dispensa não liga a licitação: sem link
  assert.match(h, /valores diferentes nas duas fontes/);
  assert.match(h, /entre os dois módulos do portal: o módulo de emendas mostra o valor líquido/);
  assert.match(h, /Restos a pagar \(TCE\): inscrito R\$\s100,00/);
});

test('processo de compra: homologação antes da chegada, vencedores e documentos só com link https', () => {
  const h = D.render(emenda(), CTX);
  assert.match(h, /id="processo-12-2024"/);
  assert.match(h, /Homologada em 20\/06\/2024, antes da chegada do dinheiro da emenda/);
  assert.match(h, /<a href="https:\/\/exemplo\.invalid\/edital\.pdf" rel="noopener" target="_blank">Edital<\/a>/);
  assert.doesNotMatch(h, /javascript:/);
  assert.match(h, /<li>Perigoso<\/li>/);
  assert.match(h, /Licitação homologada<\/b> em 20\/06\/2024: <a href="#processo-12-2024">[^<]*<\/a> <small>· antes da chegada do dinheiro/);
});

test('pessoa física aparece sem nome; empresas com total; cadastro e fontes oficiais', () => {
  const h = D.render(emenda(), CTX);
  assert.strictEqual((h.match(/Pessoa física \(nome não publicado\)/g) || []).length, 2);   // no empenho e na tabela de empresas
  assert.match(h, /EMPRESA EXEMPLO LTDA <small>· CNPJ 00\.000\.000\/0001-91<\/small><\/td><td class="r">1<\/td><td class="r">R\$\s600,00/);
  assert.match(h, /<dt>Conta da emenda<\/dt><dd>Banco Exemplo · Conta da emenda<\/dd>/);
  assert.doesNotMatch(h, /<dt>Prazo<\/dt>/);                               // o portal grava "." quando não há prazo
  assert.match(h, /href="https:\/\/exemplo\.invalid\/emendas\/7"[^>]*>Esta emenda no Portal da Transparência/);
  assert.match(h, /publicado até dez\/2024/);
  assert.match(h, /despesas-2024\.zip/);
  assert.match(h, /portal coletado em 23\/12\/2026 · TCE coletado em 23\/12\/2026/);
  assert.doesNotMatch(h, /undefined|NaN|\[object/);
});

test('emenda sem empenho, sem TCE e com vínculo ambíguo', () => {
  const o = emenda();
  o.empenhos = []; o.processos = []; o.empresas = []; o.chegada = null; o.rendimento = null; o.fontes = { portal: true, tce: false }; o.vinculo_tce = null;
  o.conferencia = { empenhado: {}, pagamentos: {}, modulo_emendas: {}, situacoes: [], tudo_confere: false }; o.totais.rendendo = null;
  let h = D.render(o, CTX);
  assert.match(h, /Nenhum empenho ligado a esta emenda/);
  assert.match(h, /não tem registro nos arquivos do TCE/);
  assert.match(h, /Nenhuma data registrada/);
  assert.doesNotMatch(h, /id="empresas"|id="processos"|undefined|NaN/);
  o.vinculo_tce = { por: null, situacao: 'ambiguo', motivo: 'propostas_iguais', candidatas: [{ proposta: '111' }, { proposta: '222' }], emendas_do_portal: ['a', 'b'] };
  h = D.render(o, { motivos: { propostas_iguais: 'há duas propostas iguais' } });
  assert.match(h, /Sem proposta do TCE atribuída: há duas propostas iguais\. Propostas possíveis: 111 e 222\./);
});
