// Carimbo TCE, selo "Emenda Pix", filtro e par portal × TCE vindo do resumo do coletor. Dados inventados.
// Rodar: node --test testes/
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const C = require(path.join(__dirname, '..', 'assets', 'emendas-conferencia.js'));

test('carimbo só quando o valor mostrado está comprovado', () => {
  const tudo = { chegada: { situacao: 'confere' }, empenhado: { confere: 3 }, pagamentos: { confere: 2 }, modulo_emendas: { igual: 2 } };
  assert.deepStrictEqual(C.carimbos(tudo), { chegada: true, empenhado: true, pago: true });
  // um empenho divergente tira o carimbo da etapa inteira
  assert.strictEqual(C.carimbos({ ...tudo, empenhado: { confere: 2, diverge: 1 } }).empenhado, false);
  // pagamentos conferem entre módulo de empenhos e TCE, mas o cartão mostra o módulo de emendas, que difere (retenção)
  assert.strictEqual(C.carimbos({ ...tudo, modulo_emendas: { igual: 1, explicada: 1 } }).pago, false);
  assert.strictEqual(C.carimbos({ ...tudo, pagamentos: { confere: 1, tce_aguardando: 1 } }).pago, false);
  assert.strictEqual(C.carimbos({ ...tudo, chegada: { situacao: 'so_no_tce', motivo: 'portal_sem_valor_repassado' } }).chegada, false);
  // sem nada para conferir, sem carimbo
  assert.deepStrictEqual(C.carimbos({ chegada: null, empenhado: {}, pagamentos: {}, modulo_emendas: {} }), { chegada: false, empenhado: false, pago: false });
  assert.deepStrictEqual(C.carimbos(undefined), { chegada: false, empenhado: false, pago: false });
});

test('resumo só vale se foi calculado sobre os mesmos arquivos da página', () => {
  const R = { emendas: [], fontes: { tce: { coletado_em: '2026-12-23' }, portal: { coletado_em: '2026-12-23' } } };
  assert.strictEqual(C.resumoValido(R, '2026-12-23', '2026-12-23'), true);
  assert.strictEqual(C.resumoValido(R, '2026-12-24', '2026-12-23'), false);
  assert.strictEqual(C.resumoValido(R, '2026-12-23', '2026-12-24'), false);
  assert.strictEqual(C.resumoValido(null, '2026-12-23', '2026-12-23'), false);
});

test('o par vem do resumo: número repetido no portal não recebe o TCE duas vezes', () => {
  const P = [{ id: '253', numero: '202300011111' }, { id: '170', numero: '2023.000.11111' }];
  const T = [{ id: 'e8', numero: '202300011111' }, { id: 'e9', numero: '2023.000.22222' }, { id: 'e10', numero: '36000000000000001' }];
  const R = { emendas: [
    { id: 'p253', tce_id: 'e8', fontes: { portal: true, tce: true } },
    { id: 'p170', tce_id: null, fontes: { portal: true, tce: false } },
    { id: 't-202300022222', tce_id: 'e9', fontes: { portal: false, tce: true } }] };
  const par = C.parear(P, T, R);
  assert.strictEqual(par.porPortal['253'].tce.id, 'e8');
  assert.strictEqual(par.porPortal['170'].tce, null);
  assert.deepStrictEqual(par.soTce.map((x) => x.tce.id), ['e9']);   // e10 é candidata de vínculo ambíguo: não vira emenda só do TCE
});

test('aviso do vínculo ambíguo traz o motivo e as propostas', () => {
  const v = { situacao: 'ambiguo', motivo: 'propostas_iguais_no_tce', candidatas: [{ proposta: '111' }, { proposta: '222' }], emendas_do_portal: ['2026.1', '2026.2'] };
  const t = C.avisoVinculo(v, { propostas_iguais_no_tce: 'o TCE tem mais de uma proposta igual' });
  assert.match(t, /Sem proposta do TCE atribuída: o TCE tem mais de uma proposta igual\./);
  assert.match(t, /Propostas possíveis: 111 e 222\./);
  assert.match(t, /2026\.1 e 2026\.2/);
  assert.strictEqual(C.avisoVinculo({ por: 'numero' }, {}), '');
  assert.strictEqual(C.avisoVinculo(null, {}), '');
});

// ---------------------------------------------------------------- a página inteira, com um documento de mentira

function pagina({ resumoDe = '2026-12-23', tipo = '', sit = '' } = {}) {
  const els = {};
  const el = (s) => els[s] || (els[s] = { value: '', innerHTML: '', textContent: '', options: [], hidden: false, parentNode: { hidden: false }, addEventListener() {}, setAttribute() {}, getAttribute() { return ''; } });
  const conf = { chegada: { situacao: 'confere' }, rendimento: null, classificacao: null, empenhado: { confere: 1 }, pagamentos: { confere: 1 }, modulo_emendas: { igual: 1 }, situacoes: ['confere'], tudo_confere: true };
  const arquivos = {
    'dados/emendas.json': { atualizado: '2026-12-23', empenhos_sem_emenda: [], resumo: {}, emendas: [
      { id: 'e1', esfera: 'federal', tipo: 'Individual', numero: '202499990001', autor: 'Fulano Exemplo', descricao: 'Emenda 1', recebido: 1000, primeiro_recebimento: '2024-07', recebimentos: [{ mes: '2024-07', valor: 1000 }], rendimentos: { total: 0, meses: [] }, empenhos: [] },
      { id: 'e2', esfera: 'federal', tipo: 'Bancada', numero: '36000000000000001', autor: 'Bancada (emenda coletiva)', descricao: 'Proposta 1', recebido: 500, primeiro_recebimento: '2026-06', recebimentos: [{ mes: '2026-06', valor: 500 }], rendimentos: { total: 9, meses: [] }, empenhos: [] }] },
    'dados/emendas-portal.json': { atualizado: '2026-12-23', emendas: [
      { id: '7', esfera: 'federal', ano: 2024, numero: '202499990001', autor: 'FULANO EXEMPLO', tipo: 'Individual (Transferência Especial)', situacao: 'Finalizada', indicado: 1000, repassado: 1000, rendimento: 0, empenhado: 1000, pago: 1000,
        empenhos: [{ empenho: '100', data: '10/09/2024', credor: 'EMPRESA EXEMPLO LTDA - 00.000.000/0001-91', historico: 'Serviço', empenhado: 1000, pago: 1000 }], anexos: [] },
      { id: '8', esfera: 'federal', ano: 2024, numero: '2024.999.90001', autor: 'FULANO EXEMPLO', tipo: 'Individual (Finalidade Definida)', situacao: 'Em Formalização', indicado: 0, repassado: 0, rendimento: 0, empenhado: 0, pago: 0, empenhos: [], anexos: [] },
      { id: '9', esfera: 'federal', ano: 2026, numero: '2026.000.50001', autor: 'BANCADA', tipo: 'Bancada/Bloco', situacao: 'Em Execução', indicado: 500, repassado: 500, rendimento: 3, empenhado: 0, pago: 0, empenhos: [], anexos: [] }] },
    'dados/emendas-resumo.json': { fontes: { tce: { coletado_em: resumoDe }, portal: { coletado_em: resumoDe } }, motivos: { mes_nao_publicado: 'o TCE ainda não publicou o mês', valores_diferentes: 'os valores são diferentes', propostas_iguais_no_tce: 'o TCE tem mais de uma proposta igual' }, emendas: [
      { id: 'p7', numero: '202499990001', tce_id: 'e1', fontes: { portal: true, tce: true }, pix: true, proposta_no_tce: null, vinculo_tce: { por: 'numero' }, conferencia: conf, excecoes: [] },
      { id: 'p8', numero: '2024.999.90001', tce_id: null, fontes: { portal: true, tce: false }, pix: false, proposta_no_tce: null, vinculo_tce: null, conferencia: { empenhado: {}, pagamentos: {}, modulo_emendas: {}, situacoes: [], tudo_confere: false }, excecoes: [] },
      { id: 'p9', numero: '2026.000.50001', tce_id: null, fontes: { portal: true, tce: true }, pix: false, proposta_no_tce: null, primeiro_recebimento: '2026-06',
        vinculo_tce: { por: null, situacao: 'ambiguo', motivo: 'propostas_iguais_no_tce', candidatas: [{ proposta: '36000000000000001' }, { proposta: '36000000000000002' }], emendas_do_portal: ['2026.000.50001', '2026.00050001'] },
        conferencia: { chegada: { situacao: 'diverge', motivo: 'valores_diferentes' }, rendimento: { situacao: 'tce_aguardando', motivo: 'mes_nao_publicado' }, empenhado: {}, pagamentos: {}, modulo_emendas: {}, situacoes: ['diverge', 'tce_aguardando'], tudo_confere: false },
        excecoes: [{ dado: 'chegada', situacao: 'diverge', motivo: 'valores_diferentes', portal: 500, tce: 450 }, { dado: 'rendimento', situacao: 'tce_aguardando', motivo: 'mes_nao_publicado', portal: 3, tce: 2 }] }] },
  };
  global.document = { querySelector: el, querySelectorAll() { return []; } };
  global.location = { hash: '#federal', search: '' };
  global.history = { replaceState() {} };
  global.fetch = (u) => { const d = arquivos[u.split('?')[0]]; return Promise.resolve({ ok: !!d, json: () => Promise.resolve(d) }); };
  el('#explica-federal').innerHTML = 'x';
  el('#em-tipo').value = tipo;
  el('#em-sit').value = sit;
  el('#em-sit option[value="diverge"]').remove = function () { this.removida = true; };
  const arq = path.join(__dirname, '..', 'assets', 'emendas.js');
  delete require.cache[require.resolve(arq)];
  require(arq);
  return new Promise((ok) => setTimeout(() => {
    const html = el('#em-lista').innerHTML;
    ok({ html, cartoes: html.split('<article').slice(1), contagem: el('#em-qtd').textContent, filtroTipoOculto: el('#em-tipo').parentNode.hidden, opcaoDivergeRemovida: !!el('#em-sit option[value="diverge"]').removida });
  }, 50));
}
const do_numero = (r, n) => r.cartoes.find((c) => c.includes('nº ' + n) || c.includes('">' + n + '</a>'));

test('cartão da lista segue o padrão antigo: selo Emenda Pix, sem sinais de conferência', async () => {
  const r = await pagina();
  const c = do_numero(r, '202499990001');
  assert.doesNotMatch(r.html, /class="carimbo|em-conf|em-legenda/);   // a conferência fica na página de detalhe
  assert.match(c, /2\. Chegou à Prefeitura<\/span>/);
  assert.match(c, /selo-pix[^>]*>Emenda Pix</);
  assert.strictEqual(r.filtroTipoOculto, false);
});

test('registro repetido no portal não recebe o dinheiro do TCE', async () => {
  const r = await pagina();
  const c = do_numero(r, '2024.999.90001');
  assert.doesNotMatch(c, /selo-pix/);
  assert.match(c, /2\. Chegou à Prefeitura<\/span><b>ainda não/);
});

test('vínculo ambíguo mostra o motivo, sem proposta e sem virar emenda só do TCE', async () => {
  const r = await pagina();
  assert.strictEqual(r.cartoes.length, 3);                       // a proposta do TCE não vira um quarto cartão
  const c = do_numero(r, '2026.000.50001');
  assert.match(c, /Sem proposta do TCE atribuída: o TCE tem mais de uma proposta igual\./);
  assert.doesNotMatch(c, /\(proposta /);
  assert.match(c, /em jun\/2026/);                              // a chegada, igual nas propostas, é mostrada
  assert.match(c, /rendeu \+R\$\s3,00/);                        // o rendimento é o do portal, não o de uma das propostas
});

test('filtro por Emenda Pix', async () => {
  const r = await pagina({ tipo: 'pix' });
  assert.strictEqual(r.cartoes.length, 1);
  assert.match(r.cartoes[0], /202499990001/);
  assert.match(r.contagem, /^1 emenda/);
});

test('resumo de outra coleta é ignorado: a página junta pelo número sem selo Emenda Pix', async () => {
  const r = await pagina({ resumoDe: '2026-12-22' });
  assert.doesNotMatch(r.html, /selo-pix/);
  assert.match(do_numero(r, '202499990001'), /em jul\/2024/);    // continua mostrando o dado do TCE, pelo número
  assert.strictEqual(r.filtroTipoOculto, true);
});

test('divergência de valor: só dinheiro, sem explicada, sem aguardando, sem classificação', () => {
  assert.deepStrictEqual(C.divergencias({ chegada: { situacao: 'diverge', motivo: 'valores_diferentes' }, rendimento: { situacao: 'diverge', motivo: 'm' },
    empenhado: { confere: 2, diverge: 1 }, pagamentos: { diverge: 2 } }),
  [{ etapa: 'chegada', motivo: 'valores_diferentes' }, { etapa: 'rendimento', motivo: 'm' }, { etapa: 'empenhado', empenhos: 1, de: 3 }, { etapa: 'pago', empenhos: 2, de: 2 }]);
  assert.deepStrictEqual(C.divergencias({ chegada: { situacao: 'so_no_tce' }, rendimento: { situacao: 'tce_aguardando' }, classificacao: { situacao: 'diverge' },
    vinculo_tce: { situacao: 'diverge' }, empenhado: { confere: 1, explicada: 1, tce_aguardando: 1 }, pagamentos: { confere: 1 }, modulo_emendas: { diverge: 1 } }), []);
  assert.deepStrictEqual(C.divergencias(undefined), []);
});

test('filtro de situação por valores divergentes entre portal e TCE', async () => {
  const r = await pagina({ sit: 'diverge' });
  assert.strictEqual(r.cartoes.length, 1);
  assert.match(r.cartoes[0], /2026\.000\.50001/);
  assert.match(r.cartoes[0], /href="emenda\.html\?n=2026\.000\.50001">Ver a emenda completa e a conferência com o TCE</);
  assert.strictEqual(r.opcaoDivergeRemovida, false);
});

test('sem resumo da mesma coleta a opção de valores divergentes sai do filtro', async () => {
  const r = await pagina({ resumoDe: '2026-12-22' });
  assert.strictEqual(r.opcaoDivergeRemovida, true);
});

// ---------------------------------------------------------------- passo 4: sinais de exceção

test('sinal da etapa é a pior situação entre os dados dela', () => {
  const s = C.sinais({ chegada: { situacao: 'so_no_tce' }, rendimento: { situacao: 'portal_parcial' },
    empenhado: { confere: 5, explicada: 1, tce_aguardando: 2 }, pagamentos: { confere: 3 }, modulo_emendas: { igual: 2, explicada: 1 } });
  assert.deepStrictEqual(s, { chegada: 'so_no_tce', rendimento: 'so_no_tce', empenhado: 'tce_aguardando', pago: 'explicada' });
  assert.strictEqual(C.sinais({ empenhado: { confere: 9, diverge: 1, tce_aguardando: 3 } }).empenhado, 'diverge');
  // o rendimento nunca leva "confere"; etapa sem dado não leva sinal
  assert.deepStrictEqual(C.sinais({ rendimento: { situacao: 'igual' }, empenhado: {}, pagamentos: {}, modulo_emendas: { igual: 1 } }), { chegada: null, rendimento: null, empenhado: null, pago: null });
  // sem pagamento conferido com o TCE, a diferença explicada do módulo de emendas não vira "TCE ✓ ⓘ"
  assert.strictEqual(C.sinais({ pagamentos: {}, modulo_emendas: { explicada: 1 } }).pago, null);
  assert.strictEqual(C.sinais({ pagamentos: {}, modulo_emendas: { diverge: 1 } }).pago, 'diverge');
});

test('cada sinal tem símbolo e texto próprios, não só cor', () => {
  const textos = Object.keys(C.SINAL).map((k) => C.SINAL[k].texto);
  assert.strictEqual(new Set(textos).size, 5);
  assert.match(C.selo('diverge'), /class="carimbo car-div" title="[^"]+">⚠ diverge</);
  assert.match(C.selo('tce_aguardando'), /car-ag[^>]*>TCE …</);
  assert.match(C.selo('so_no_tce'), /car-so[^>]*>TCE ●</);
  assert.match(C.selo('explicada'), /car-exp[^>]*>TCE ✓ ⓘ</);
  assert.match(C.selo('confere'), /class="carimbo" [^>]*>TCE ✓</);
  assert.strictEqual(C.selo('outra'), '');
});

test('explicações: uma linha por situação e motivo, com os números de cada fonte', () => {
  const ex = C.explicacoes([
    { dado: 'empenhado', situacao: 'tce_aguardando', motivo: 'mes_nao_publicado', empenho: '10/2026', portal: 100, portal_empenhos: null, tce: null },
    { dado: 'pago', situacao: 'tce_aguardando', motivo: 'mes_nao_publicado', empenho: '10/2026', portal: 100, tce: null },
    { dado: 'empenhado', situacao: 'diverge', motivo: 'valores_diferentes', empenho: '7/2025', portal: 50, portal_empenhos: null, tce: 80 },
    { dado: 'modulo_emendas', situacao: 'explicada', motivo: 'retencao', empenho: '7/2025', portal_emendas: 45, portal_empenhos: 50 },
    { dado: 'chegada', situacao: 'so_no_tce', motivo: 'portal_sem_valor_repassado', portal: 0, tce: 1000 },
    { dado: 'rendimento', situacao: 'portal_parcial', motivo: null, portal: 5, tce: 9 }],
  { mes_nao_publicado: 'o TCE ainda não publicou o mês', valores_diferentes: 'valores diferentes', retencao: 'o módulo mostra o líquido', portal_sem_valor_repassado: 'o portal não mostra o repassado' });
  assert.deepStrictEqual(ex.map((x) => x.situacao), ['diverge', 'so_no_tce', 'so_no_tce', 'tce_aguardando', 'explicada']);
  assert.match(ex[0].texto, /^Valor empenhado \(1 empenho\): valores diferentes; não há explicação nos dados\. Empenho 7\/2025: portal R\$\s50,00, TCE R\$\s80,00\.$/);
  assert.match(ex[1].texto, /^Valor que chegou: o portal não mostra o repassado\. Portal R\$\s0,00, TCE R\$\s1\.000,00\.$/);
  assert.match(ex[2].texto, /^Rendimento: o portal mostra só parte do rendimento; o total está no TCE\./);
  // mês não publicado: junta empenhado e pago numa linha e não lista números de empenho
  assert.strictEqual(ex[3].texto, 'Valor empenhado (1 empenho), valor pago (1 empenho): o TCE ainda não publicou o mês.');
  assert.match(ex[4].texto, /módulo de emendas R\$\s45,00, módulo de empenhos R\$\s50,00/);
  // muitos empenhos: mostra os primeiros e diz quantos faltam
  const muitos = C.explicacoes([1, 2, 3, 4, 5].map((n) => ({ dado: 'empenhado', situacao: 'diverge', motivo: 'valores_diferentes', empenho: n + '/2025', portal: 1, tce: 2 })), {});
  assert.match(muitos[0].texto, /\(5 empenhos\).*Empenho 3\/2025[^;]*; e mais 2\.$/);
  assert.deepStrictEqual(C.explicacoes(undefined, {}), []);
});

test('filtro de conferência: qualquer dado na situação; tudo confere exige tudo; contagem por opção', () => {
  const a = { situacoes: ['confere', 'diverge'], tudo_confere: false }, b = { situacoes: ['confere'], tudo_confere: true },
    c = { situacoes: ['portal_parcial', 'tce_aguardando'], tudo_confere: false }, d = { situacoes: [], tudo_confere: false };
  assert.strictEqual(C.naConferencia(a, 'diverge'), true);
  assert.strictEqual(C.naConferencia(a, 'confere'), false);
  assert.strictEqual(C.naConferencia(b, 'confere'), true);
  assert.strictEqual(C.naConferencia(c, 'so_no_tce'), true);     // o portal mostra só parte: conta como "só no TCE"
  assert.strictEqual(C.naConferencia(d, 'sem'), true);
  assert.deepStrictEqual(C.contarConferencia([a, b, c, d]), { diverge: 1, so_no_tce: 1, tce_aguardando: 1, explicada: 0, confere: 1, sem: 1 });
});

test('o número da emenda no cartão leva à página de detalhe', async () => {
  const r = await pagina();
  assert.match(do_numero(r, '202499990001'), /nº <a href="emenda\.html\?n=202499990001">202499990001<\/a>/);
  assert.match(do_numero(r, '2024.999.90001'), /href="emenda\.html\?n=2024\.999\.90001"/);
  const semResumo = await pagina({ resumoDe: '2026-12-22' });
  assert.doesNotMatch(semResumo.html, /emenda\.html/);          // sem o resumo da mesma coleta não há para onde apontar
});
