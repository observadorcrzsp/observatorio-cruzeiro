// A página de emendas lê o rendimento do TCE nos dois formatos: número (antigo) e { total, meses } (novo).
// Carrega assets/emendas.js com um documento de mentira e dados inventados. Rodar: node --test testes/
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

function carregar(rendimentos) {
  const els = {};
  const el = (s) => els[s] || (els[s] = { value: '', innerHTML: '', textContent: '', options: [], hidden: false, addEventListener() {}, setAttribute() {}, getAttribute() { return ''; } });
  const arquivos = {
    'dados/emendas.json': { atualizado: '2026-12-23', empenhos_sem_emenda: [], resumo: {}, emendas: [{
      id: 'e1', esfera: 'federal', tipo: 'Individual', numero: '202499990001', autor: 'Fulano Exemplo', descricao: 'Emenda de exemplo',
      recebido: 100000, primeiro_recebimento: '2024-07', recebimentos: [{ mes: '2024-07', valor: 100000 }], rendimentos: rendimentos, empenhos: [] }] },
    'dados/emendas-portal.json': { emendas: [{ id: '7', esfera: 'federal', ano: 2024, numero: '202499990001', autor: 'FULANO EXEMPLO', situacao: 'Em Execução',
      indicado: 100000, repassado: 100000, rendimento: 0, empenhado: 0, pago: 0, empenhos: [], anexos: [] }] },
  };
  global.document = { querySelector: el, querySelectorAll() { return []; } };
  global.location = { hash: '#federal', search: '' };
  global.history = { replaceState() {} };
  global.fetch = (u) => { const d = arquivos[u.split('?')[0]]; return Promise.resolve({ ok: !!d, json: () => Promise.resolve(d) }); };
  el('#explica-federal').innerHTML = 'x';
  const arq = path.join(__dirname, '..', 'assets', 'emendas.js');
  delete require.cache[require.resolve(arq)];
  require(arq);
  return new Promise((ok) => setTimeout(() => ok({ lista: el('#em-lista').innerHTML, contagem: el('#em-qtd').textContent, resumo: el('#em-resumo').innerHTML }), 50));
}

for (const [nome, valor] of [['número (formato antigo)', 150], ['objeto { total, meses } (formato novo)', { total: 150, meses: [{ mes: '2024-07', valor: 100 }, { mes: '2024-08', valor: 50 }] }]]) {
  test('rendimento do TCE como ' + nome, async () => {
    const r = await carregar(valor);
    assert.match(r.lista, /rendeu \+R\$\s150,00 \(0,15%\)/);
    assert.match(r.contagem, /R\$\s150,00 de rendimento/);
    assert.doesNotMatch(r.lista + r.contagem + r.resumo, /NaN|object Object/);
  });
}

test('rendimento zero no formato novo não mostra linha de rendimento', async () => {
  const r = await carregar({ total: 0, meses: [] });
  assert.doesNotMatch(r.lista, /rendeu \+/);
  assert.doesNotMatch(r.lista + r.contagem, /NaN|object Object/);
});
