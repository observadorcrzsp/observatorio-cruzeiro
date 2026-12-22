(function () {
  'use strict';
  var PORTAL = 'https://pmcruzeiro.geosiap.net.br/portal-transparencia';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var num = new Intl.NumberFormat('pt-BR');
  function curto(v) {
    var a = Math.abs(v);
    if (a >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' bi';
    if (a >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (a >= 1e4) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil';
    return brl.format(v);
  }
  function data(s) { if (!s) return '—'; var p = s.slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  // Tooltip compartilhado
  var tip = $('#tip');
  function mostrarTip(ev, html) {
    tip.innerHTML = html; tip.hidden = false;
    var r = tip.getBoundingClientRect();
    var x = Math.min(ev.clientX + 14, window.innerWidth - r.width - 8);
    var y = ev.clientY - r.height - 12; if (y < 8) y = ev.clientY + 18;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function esconderTip() { tip.hidden = true; }
  function ligarTip(el, html) {
    el.addEventListener('mousemove', function (ev) { mostrarTip(ev, html); });
    el.addEventListener('mouseleave', esconderTip);
    el.addEventListener('focus', function () { var r = el.getBoundingClientRect(); mostrarTip({ clientX: r.left + r.width / 2, clientY: r.top }, html); });
    el.addEventListener('blur', esconderTip);
  }

  var params = new URLSearchParams(location.search);
  var anoPedido = /^\d{4}$/.test(params.get('ano') || '') ? params.get('ano') : null;
  function json(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  Promise.all([
    json(anoPedido ? 'dados/prefeitura-' + anoPedido + '.json' : 'dados/prefeitura.json'),
    json('dados/notas.json').catch(function () { return {}; }),
    json('dados/prefeitura-anos.json').catch(function () { return null; }),
    json('dados/divida-prefeitura.json').catch(function () { return null; })
  ]).then(function (res) { montar(res[0], res[1] || {}); montarAnos(res[2], res[0].ano, res[3]); })
    .catch(function () { $('#atualizado').textContent = 'Não foi possível carregar os dados desse ano. Tente de novo em instantes.'; });

  function multiplos(ix, anoAtual) {
    var box = $('#rec-anos'); if (!box) return;
    var anos = ix.anos.filter(function (a) { return a.receitas; }).sort(function (a, b) { return a.ano - b.ano; });
    if (!anos.length) { box.hidden = true; return; }
    var series = [
      { k: 'iptu', n: 'IPTU' }, { k: 'iss', n: 'ISS' }, { k: 'itbi', n: 'ITBI' }, { k: 'propria', n: 'Arrecadação própria (total)' },
      { k: 'fpm', n: 'FPM' }, { k: 'icms', n: 'ICMS' }
    ];
    box.innerHTML = '';
    series.forEach(function (sr) {
      var max = Math.max.apply(null, anos.map(function (a) { return a.receitas[sr.k] || 0; }));
      var ult = anos[anos.length - 1];
      var card = document.createElement('div'); card.className = 'mult';
      card.innerHTML = '<div class="mult-h"><strong>' + esc(sr.n) + '</strong><span>' + curto(anos.filter(function (a) { return a.ano === anoAtual; })[0] ? anos.filter(function (a) { return a.ano === anoAtual; })[0].receitas[sr.k] : ult.receitas[sr.k]) + ' em ' + anoAtual + '</span></div><div class="mult-cols"></div><div class="mult-eixo"><span>' + anos[0].ano + '</span><span>' + ult.ano + '</span></div>';
      var cols = card.querySelector('.mult-cols');
      anos.forEach(function (a) {
        var v = a.receitas[sr.k] || 0;
        var c = document.createElement('a'); c.href = '?ano=' + a.ano; c.className = 'mc' + (a.ano === anoAtual ? ' atual' : '');
        c.setAttribute('aria-label', sr.n + ' ' + a.ano + ': ' + brl.format(v));
        c.innerHTML = '<i style="height:' + (max ? 100 * v / max : 0) + '%"></i>';
        ligarTip(c, '<strong>' + esc(sr.n) + ' · ' + a.ano + '</strong><br>' + brl.format(v));
        cols.appendChild(c);
      });
      box.appendChild(card);
    });
  }

  function montarAnos(ix, anoAtual, div) {
    var sel = $('#sel-ano');
    if (!ix || !ix.anos.length) { $('#anos').hidden = true; sel.parentNode.hidden = true; return; }
    multiplos(ix, anoAtual);
    var anos = ix.anos.slice().sort(function (a, b) { return a.ano - b.ano; });
    sel.innerHTML = anos.slice().reverse().map(function (a) {
      return '<option value="' + a.ano + '"' + (a.ano === anoAtual ? ' selected' : '') + '>' + a.ano + '</option>';
    }).join('');
    sel.addEventListener('change', function () { location.search = '?ano=' + sel.value; });
    var dv = {};
    ((div && div.anos) || []).forEach(function (d) { if (d.dc != null) dv[d.ano] = d; });
    var max = Math.max.apply(null, anos.map(function (a) { return Math.max(a.empenhado, dv[a.ano] ? dv[a.ano].dc : 0); }));
    var box = $('#serie'); box.innerHTML = '';
    var pontos = [];
    anos.forEach(function (a) {
      var col = document.createElement('a'); col.className = 'col' + (a.ano === anoAtual ? ' atual' : '');
      col.href = '?ano=' + a.ano;
      col.setAttribute('aria-label', a.ano + ': ' + brl.format(a.empenhado) + ' empenhados');
      col.innerHTML = '<div class="col-area"><div class="col-barra" style="height:' + (100 * a.empenhado / max) + '%"></div></div><span>' + String(a.ano).slice(2) + '</span>';
      ligarTip(col, '<strong>' + a.ano + '</strong><br>Empenhado: ' + brl.format(a.empenhado) + '<br>Pago: ' + brl.format(a.pago) +
        '<br>Folha: ' + brl.format(a.folha) + '<br>' + a.contratos + ' contratos assinados (' + a.contratos_sem_licitacao + ' sem licitação)' + textoDivida(dv[a.ano]));
      box.appendChild(col);
      pontos.push(dv[a.ano] ? 100 * dv[a.ano].dc / max : null);
    });
    linhaDivida(box, pontos);
  }

  function textoDivida(d) {
    if (!d) return '';
    var quando = d.q === 3 ? 'no fim do ano' : 'até o ' + d.q + 'º quadrimestre';
    return '<br><span class="tip-div">Dívida ' + quando + ': <strong>' + brl.format(d.dc) + '</strong></span>' +
      (d.prev ? '<br>· parcelamento previdenciário: ' + brl.format(d.prev) : '') +
      (d.fgts ? '<br>· parcelamento do FGTS: ' + brl.format(d.fgts) : '') +
      (d.prec ? '<br>· precatórios: ' + brl.format(d.prec) : '') +
      (d.fin ? '<br>· financiamentos: ' + brl.format(d.fin) : '') +
      (d.rpp ? '<br>Contas a pagar de serviço já entregue: ' + brl.format(d.rpp) : '');
  }

  // Linha laranja da dívida, desenhada sobre as barras na mesma escala (um único eixo, em reais).
  function linhaDivida(box, pontos) {
    if (!pontos.some(function (p) { return p != null; })) return;
    var n = pontos.length, ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'linha-divida'); svg.setAttribute('viewBox', '0 0 ' + n + ' 100');
    svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
    var d = '', aberto = false;
    pontos.forEach(function (p, i) {
      if (p == null) { aberto = false; return; }
      d += (aberto ? ' L' : ' M') + (i + 0.5) + ' ' + (100 - p); aberto = true;
    });
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d); path.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(path); box.appendChild(svg);
    var cols = box.querySelectorAll('.col');
    pontos.forEach(function (p, i) {
      if (p == null) return;
      var m = document.createElement('i'); m.className = 'ponto-divida'; m.style.bottom = p + '%';
      cols[i].querySelector('.col-area').appendChild(m);
    });
  }

  // Cores categóricas em ordem fixa (paleta validada para daltonismo); "Outras" sempre cinza.
  var CORES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2', '#008a17', '#ec4647'];
  var CINZA = '#B8B3AE';
  function pizza(sel, itens, titulo, maxFatias, opt) {
    opt = opt || {};
    var box = $(sel); box.innerHTML = '';
    var lista = itens.filter(function (i) { return i.empenhado > 0; }).sort(function (a, b) { return (a.fim ? 1 : 0) - (b.fim ? 1 : 0) || b.empenhado - a.empenhado; });
    var total = lista.reduce(function (a, i) { return a + i.empenhado; }, 0);
    if (!total) return;
    var fatias = lista.slice(0, maxFatias);
    var resto = lista.slice(maxFatias);
    if (resto.length === 1) { fatias.push(resto[0]); resto = []; }
    var usadas = fatias.map(function (i) { return i.cor; }).filter(Boolean);
    var livres = CORES.filter(function (c) { return usadas.indexOf(c) < 0; }), li = 0;
    var dados = fatias.map(function (i) { return { nome: i.nome, valor: i.empenhado, pago: i.pago, desc: i.desc, cor: i.cor || livres[li++ % livres.length], itens: null }; });
    if (resto.length) dados.push({ nome: 'Outras (' + resto.length + ')', valor: resto.reduce(function (a, i) { return a + i.empenhado; }, 0),
      pago: resto.reduce(function (a, i) { return a + i.pago; }, 0), cor: CINZA, itens: resto.map(function (i) { return i.nome; }) });
    var R = 110, r = 68, cx = 120, cy = 120, ang = -Math.PI / 2;
    var svg = '<svg viewBox="0 0 240 240" class="pizza-svg" role="img" aria-label="' + esc(titulo + ': ' + dados.map(function (x) { return x.nome + ' ' + pct(x.valor) ; }).join(', ')) + '">';
    function pct(v) { var p = 100 * v / total; return (p < 1 ? p.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : Math.round(p)) + '%'; }
    dados.forEach(function (x, k) {
      var a0 = ang, a1 = ang + 2 * Math.PI * x.valor / total; ang = a1;
      var large = a1 - a0 > Math.PI ? 1 : 0;
      var p = function (rad, a) { return (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy + rad * Math.sin(a)).toFixed(2); };
      var d = (a1 - a0 >= 2 * Math.PI - 1e-6)
        ? 'M ' + p(R, 0) + ' A ' + R + ' ' + R + ' 0 1 1 ' + p(R, Math.PI) + ' A ' + R + ' ' + R + ' 0 1 1 ' + p(R, 0) + ' M ' + p(r, 0) + ' A ' + r + ' ' + r + ' 0 1 0 ' + p(r, Math.PI) + ' A ' + r + ' ' + r + ' 0 1 0 ' + p(r, 0) + ' Z'
        : 'M ' + p(R, a0) + ' A ' + R + ' ' + R + ' 0 ' + large + ' 1 ' + p(R, a1) + ' L ' + p(r, a1) + ' A ' + r + ' ' + r + ' 0 ' + large + ' 0 ' + p(r, a0) + ' Z';
      svg += '<path d="' + d + '" fill="' + x.cor + '" stroke="#fff" stroke-width="2" data-k="' + k + '" tabindex="0"></path>';
    });
    svg += '<text x="120" y="114" text-anchor="middle" class="pz-total">' + esc(curto(total)) + '</text><text x="120" y="136" text-anchor="middle" class="pz-rot">' + esc(opt.rotulo || 'empenhados') + '</text></svg>';
    var leg = '<ul class="pizza-leg">' + dados.map(function (x, k) {
      return '<li data-k="' + k + '"><i style="background:' + x.cor + '"></i><span class="pl-nome">' + esc(x.nome) + '</span><b>' + pct(x.valor) + '</b><small>' + curto(x.valor) + '</small></li>';
    }).join('') + '</ul>';
    box.innerHTML = '<div class="pizza-wrap">' + svg + leg + '</div>';
    dados.forEach(function (x, k) {
      var html = '<strong>' + esc(x.nome) + '</strong><br>' + pct(x.valor) + ' do total<br>' + (opt.rotulo ? 'Valor: ' + brl.format(x.valor) : 'Empenhado: ' + brl.format(x.valor) + '<br>Pago: ' + brl.format(x.pago)) +
        (x.desc ? '<br>' + esc(x.desc) : '') +
        (x.itens ? '<br><span style="opacity:.8">' + x.itens.map(esc).join('<br>') + '</span>' : '');
      box.querySelectorAll('[data-k="' + k + '"]').forEach(function (el) {
        ligarTip(el, html);
        el.addEventListener('mouseenter', function () { box.classList.add('foco'); box.querySelectorAll('[data-k="' + k + '"]').forEach(function (e) { e.classList.add('ativo'); }); });
        el.addEventListener('mouseleave', function () { box.classList.remove('foco'); box.querySelectorAll('.ativo').forEach(function (e) { e.classList.remove('ativo'); }); });
      });
    });
  }

  function barrasOrc(sel, itens, total, comDesc) {
    var cont = $(sel); cont.innerHTML = '';
    var lista = itens.filter(function (i) { return i.empenhado > 0 || i.pago > 0; });
    var max = Math.max.apply(null, lista.map(function (i) { return Math.max(i.empenhado, i.pago); }).concat([1]));
    var semPago = cont.closest('.painel-box').querySelector('.lg-pago');
    lista.forEach(function (i) {
      var row = document.createElement('div'); row.className = 'barra'; row.tabIndex = 0;
      var sub = comDesc ? i.descricao : '';
      row.innerHTML = '<div class="barra-rot"><strong>' + esc(i.nome) + '</strong>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
        '<div class="barra-trilho"><div class="b-emp" style="width:' + (100 * i.empenhado / max) + '%"></div><div class="b-pago" style="width:' + (100 * i.pago / max) + '%"></div></div>' +
        '<div class="barra-val"><b>' + curto(i.empenhado) + '</b><small>' + (total ? Math.round(1000 * i.empenhado / total) / 10 : 0).toLocaleString('pt-BR') + '% do total</small></div>';
      ligarTip(row, '<strong>' + esc(i.nome) + '</strong><br>Previsto no orçamento: ' + brl.format(i.previsto) + '<br>Empenhado: ' + brl.format(i.empenhado) +
        '<br>Liquidado: ' + brl.format(i.liquidado) + '<br>Pago: ' + brl.format(i.pago) +
        (i.codigos ? '<br><span style="opacity:.8">' + i.codigos.map(esc).join('<br>') + '</span>' : ''));
      cont.appendChild(row);
    });
  }

  function montar(d, notas) {
    var g = d.gastos, t = g.total;
    var qual = g.qualidade || { pagamentos_completos: true, modalidade_confiavel: true };
    var avisos = [];
    if (!qual.pagamentos_completos) avisos.push('O portal não tem os pagamentos deste ano completos, só os empenhos. Por isso o painel mostra apenas o valor empenhado.');
    if (!qual.modalidade_confiavel) avisos.push('Neste ano o portal marcou quase tudo, até a folha, como "dispensa de licitação". Por isso não mostramos a porcentagem sem licitação por empresa.');
    if (avisos.length) { $('#aviso').innerHTML = '<b>Atenção aos dados de ' + d.ano + ':</b> ' + avisos.map(esc).join(' '); $('#aviso').hidden = false; }
    if (!qual.pagamentos_completos) document.querySelectorAll('.lg-pago').forEach(function (el) { el.parentNode.hidden = true; });
    document.querySelectorAll('[data-ano]').forEach(function (el) { el.textContent = d.ano; });
    var at = new Date(d.atualizado_em);
    $('#atualizado').textContent = 'Atualizado em ' + at.toLocaleDateString('pt-BR') + ' às ' +
      at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) + '.';
    $('#link-empenhos').href = PORTAL + '/execucao/empenhos';
    document.title = 'Prefeitura ' + d.ano + ' · Observatório Cidadão de Cruzeiro';
    if (d.ano < new Date().getFullYear()) $('#atualizado').textContent += ' Ano encerrado: estes números não mudam mais.';

    // KPIs
    var contr = d.contratos, somaContr = contr.reduce(function (a, c) { return a + c.valor_total; }, 0);
    var semLic = contr.filter(function (c) { return c.sem_licitacao === true; }).length;
    var comMod = contr.filter(function (c) { return c.sem_licitacao !== null && c.sem_licitacao !== undefined; }).length;
    var ncK = (notas && notas.contratos) || {};
    var estimado = contr.filter(function (c) { return ncK[c.id]; }).reduce(function (a, c) { return a + c.valor_total; }, 0);
    var arr = d.receitas ? d.receitas.total : null, sal = arr != null ? arr - t.empenhado : null;
    var ateP = d.ano >= new Date().getFullYear() ? ' (até agora)' : '';
    $('#kpis-padrao').innerHTML =
      '<div class="kpi"><b>' + (arr != null ? curto(arr) : '—') + '</b><span>arrecadado' + ateP + '</span><small>impostos da cidade e repasses da União e do Estado</small></div>' +
      '<div class="kpi"><b>' + curto(t.empenhado) + '</b><span>gasto' + ateP + '</span><small>valor empenhado (reservado no orçamento) em ' + d.ano + '</small></div>' +
      '<div class="kpi ' + (sal == null ? '' : sal < 0 ? 'kpi-saldo-neg' : 'kpi-saldo-pos') + '"><b>' + (sal == null ? '—' : (sal < 0 ? '−' : '+') + curto(Math.abs(sal))) + '</b><span>saldo</span><small>' + (sal == null ? 'sem dados de arrecadação neste ano' : sal < 0 ? 'gastou mais do que arrecadou' : 'arrecadou mais do que gastou') + '</small></div>';
    var kpis = [
      qual.pagamentos_completos ? { v: curto(t.pago), l: 'pagos', s: Math.round(100 * t.pago / t.empenhado) + '% do empenhado já saiu da conta' }
        : { v: '—', l: 'pagos', s: 'o portal não traz os pagamentos deste ano' },
      { v: num.format(contr.length), l: 'contratos assinados', s: 'somando ' + curto(somaContr) + (estimado ? ', dos quais ' + curto(estimado) + ' são valores estimados' : ' em valor registrado') },
      comMod ? { v: semLic + ' de ' + comMod, l: 'contratos sem licitação', s: 'por dispensa ou inexigibilidade' + (comMod < contr.length ? ' (' + (contr.length - comMod) + ' sem modalidade informada)' : '') }
        : { v: '—', l: 'contratos sem licitação', s: 'o portal não informa a modalidade neste ano' }
    ];
    $('#kpis').innerHTML = kpis.map(function (k) {
      return '<div class="kpi"><b>' + esc(k.v) + '</b><span>' + esc(k.l) + '</span><small>' + esc(k.s) + '</small></div>';
    }).join('');

    // Receitas
    var rec = d.receitas;
    if (!rec) { $('#sec-rec').hidden = true; } else {
      var it = {}; rec.itens.forEach(function (i) { it[i.chave] = i.valor; });
      var cem = Math.round(100 * rec.propria / rec.total);
      $('#rec-destaque').innerHTML = '<p>De cada <b>R$ 100</b> que entraram em ' + d.ano + ', <b>R$ ' + cem + '</b> foram arrecadados pela própria cidade. O resto veio da União e do Estado.</p>' +
        '<div class="dest-num"><b>' + curto(rec.total) + '</b><span>arrecadados em ' + d.ano + (d.ano >= new Date().getFullYear() ? ' até agora' : '') + '</span></div>';
      var transfListadas = ['fpm', 'icms', 'ipva', 'fundeb', 'sus', 'royalties'].reduce(function (a, k) { return a + (it[k] || 0); }, 0);
      var fat = [
        { nome: 'Impostos e taxas da cidade', empenhado: rec.propria, desc: 'IPTU, ISS, ITBI, Imposto de Renda retido, taxas e outras receitas próprias', cor: '#257de0' },
        { nome: 'FPM', empenhado: it.fpm, desc: 'Fundo de Participação dos Municípios, repasse da União', cor: '#f47230' },
        { nome: 'ICMS', empenhado: it.icms, desc: 'parte do ICMS que o Estado repassa ao município', cor: '#00b894' },
        { nome: 'SUS', empenhado: it.sus, desc: 'repasses da União e do Estado para a saúde', cor: '#f2a600' },
        { nome: 'FUNDEB', empenhado: it.fundeb, desc: 'fundo da educação básica', cor: '#ee7fac' },
        { nome: 'IPVA', empenhado: it.ipva, desc: 'metade do IPVA dos carros emplacados na cidade', cor: '#008a17' },
        { nome: 'Royalties de petróleo', empenhado: it.royalties, desc: 'compensação pela exploração de petróleo e gás', cor: '#6a4ce2' },
        { nome: 'Outros repasses', empenhado: Math.max(0, rec.transferencias - transfListadas), desc: 'convênios, FNDE, assistência social e outras transferências', cor: CINZA, fim: true }
      ].filter(function (f) { return f.empenhado > 0; });
      pizza('#pizza-rec', fat, 'Arrecadação', 99, { rotulo: 'arrecadados' });
      var props = [
        { k: 'iptu', n: 'IPTU', s: 'imposto sobre casas e terrenos' },
        { k: 'iss', n: 'ISS', s: 'imposto sobre serviços' },
        { k: 'ir', n: 'Imposto de Renda retido', s: 'IR descontado de servidores e fornecedores, que fica com o município' },
        { k: 'iluminacao', n: 'Contribuição de iluminação pública', s: 'cobrada na conta de luz' },
        { k: 'itbi', n: 'ITBI', s: 'imposto na compra e venda de imóveis' },
        { k: 'taxas', n: 'Taxas', s: 'alvarás, licenças, fiscalização e serviços' },
        { k: '_outras', n: 'Outras receitas próprias', s: 'rendimentos de aplicações, multas, aluguéis e serviços' }
      ];
      it._outras = rec.outras_proprias;
      var maxP = Math.max.apply(null, props.map(function (p) { return it[p.k] || 0; }));
      var cp = $('#rec-proprias'); cp.innerHTML = '';
      props.forEach(function (p) {
        var v = it[p.k] || 0; if (v <= 0) return;
        var row = document.createElement('div'); row.className = 'barra'; row.tabIndex = 0;
        row.innerHTML = '<div class="barra-rot"><strong>' + esc(p.n) + '</strong><small>' + esc(p.s) + '</small></div>' +
          '<div class="barra-trilho"><div class="b-pago" style="top:6px;height:16px;width:' + (100 * v / maxP) + '%"></div></div>' +
          '<div class="barra-val"><b>' + curto(v) + '</b><small>' + (Math.round(1000 * v / rec.propria) / 10).toLocaleString('pt-BR') + '% do que a cidade arrecada</small></div>';
        ligarTip(row, '<strong>' + esc(p.n) + '</strong><br>' + brl.format(v));
        cp.appendChild(row);
      });
      $('#nota-rec').textContent = 'Fonte: relatório de receitas do Portal da Transparência. Até 2017 o portal mostrava à parte o dinheiro que sai do FPM, do ICMS e do IPVA para o FUNDEB; aqui ele já está descontado em todos os anos, para dar para comparar.';
    }

    // Orçamento: fonte e destino
    var orc = d.orcamento;
    if (!orc) {
      $('#sec-fonte').hidden = true; $('#sec-area').hidden = true;
      $('#sem-orc-box').hidden = false;
      $('#sem-orc').textContent = 'De onde veio e onde foi aplicado o dinheiro: o portal só traz esse detalhamento a partir de 2018.';
    } else {
      pizza('#pizza-fonte', orc.por_fonte, 'Origem do dinheiro', 6);
      barrasOrc('#fontes', orc.por_fonte, orc.total.empenhado, true);
      var modo = 'por_area';
      function desenharAreas() { pizza('#pizza-area', orc[modo], 'Onde foi aplicado', 6); barrasOrc('#areas', orc[modo], orc.total.empenhado, false); }
      document.querySelectorAll('.abas button').forEach(function (b) {
        b.addEventListener('click', function () {
          modo = b.getAttribute('data-modo');
          document.querySelectorAll('.abas button').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
          desenharAreas();
        });
      });
      desenharAreas();
      var dif = Math.abs(orc.total.empenhado - t.empenhado) > 1000;
      $('#nota-orc').textContent = 'Fonte: relatório "Despesas por fonte, função e unidade" do Portal da Transparência.' +
        (dif ? ' Em anos já encerrados, esse relatório e a lista de empenhos usam bases diferentes, por isso o total aqui (' + curto(orc.total.empenhado) + ') não é igual ao do resumo (' + curto(t.empenhado) + ').' : '');
    }

    // Grupos
    var gr = g.grupos;
    var grupos = [
      { k: 'empresas', n: 'Empresas e entidades', s: 'fornecedores, obras, serviços e convênios' },
      { k: 'folha', n: 'Folha de pagamento', s: 'salários e benefícios dos servidores' },
      { k: 'orgaos', n: 'Órgãos públicos e encargos', s: 'INSS, Receita Federal, Justiça, Estado' },
      { k: 'pessoas', n: 'Pessoas físicas', s: (gr.pessoas.quantidade ? num.format(gr.pessoas.quantidade) + ' pessoas: ' : '') + 'serviços, indenizações e ações judiciais' }
    ];
    var maxG = Math.max.apply(null, grupos.map(function (x) { return gr[x.k].empenhado; }));
    var cont = $('#grupos'); cont.innerHTML = '';
    grupos.forEach(function (x) {
      var v = gr[x.k], pe = 100 * v.empenhado / maxG, pp = 100 * v.pago / maxG;
      var row = document.createElement('div'); row.className = 'barra'; row.tabIndex = 0;
      row.innerHTML = '<div class="barra-rot"><strong>' + esc(x.n) + '</strong><small>' + esc(x.s) + '</small></div>' +
        '<div class="barra-trilho"><div class="b-emp" style="width:' + pe + '%"></div>' + (qual.pagamentos_completos ? '<div class="b-pago" style="width:' + pp + '%"></div>' : '') + '</div>' +
        '<div class="barra-val"><b>' + curto(v.empenhado) + '</b><small>' + Math.round(100 * v.empenhado / t.empenhado) + '% do total</small></div>';
      ligarTip(row, '<strong>' + esc(x.n) + '</strong><br>Empenhado: ' + brl.format(v.empenhado) + '<br>Liquidado: ' + brl.format(v.liquidado) + '<br>Pago: ' + brl.format(v.pago) + '<br>' + num.format(v.empenhos) + ' empenhos');
      cont.appendChild(row);
    });

    // Meses
    var ms = g.por_mes, maxM = Math.max.apply(null, ms.map(function (m) { return m.empenhado; }));
    var mc = $('#meses'); mc.innerHTML = '';
    mc.setAttribute('aria-label', 'Empenhado por mês: ' + ms.map(function (m) { return MESES[+m.mes.slice(5) - 1] + ' ' + curto(m.empenhado); }).join(', '));
    ms.forEach(function (m) {
      var col = document.createElement('div'); col.className = 'col'; col.tabIndex = 0;
      var nome = MESES[+m.mes.slice(5) - 1];
      col.innerHTML = '<div class="col-area"><div class="col-barra" style="height:' + (100 * m.empenhado / maxM) + '%"></div></div><span>' + nome + '</span>';
      ligarTip(col, '<strong>' + nome + '/' + m.mes.slice(0, 4) + '</strong><br>' + brl.format(m.empenhado) + ' empenhados');
      mc.appendChild(col);
    });

    // Fornecedores
    var forn = g.fornecedores, mostrando = 15;
    var maxF = forn.length ? forn[0].empenhado : 1;
    function desenharForn() {
      var q = semAcento($('#busca-forn').value).trim(), qd = q.replace(/\D/g, '');
      var lista = forn.filter(function (f) {
        if (!q) return true;
        return semAcento(f.nome).indexOf(q) >= 0 || (qd.length >= 4 && (f.cnpj || '').replace(/\D/g, '').indexOf(qd) >= 0);
      });
      var vis = lista.slice(0, q ? 50 : mostrando);
      $('#tab-forn tbody').innerHTML = vis.length ? vis.map(function (f) {
        var pct = f.empenhado > 0 ? Math.round(100 * f.sem_licitacao / f.empenhado) : 0;
        return '<tr><td><div class="f-nome">' + esc(f.nome) + '</div><div class="f-meta">' + (f.cnpj ? 'CNPJ ' + esc(f.cnpj) : 'sem CNPJ no portal') + ' · ' + esc(f.principal) + '</div>' +
          '<div class="mini-trilho" aria-hidden="true"><div style="width:' + (100 * f.empenhado / maxF) + '%"></div></div></td>' +
          '<td class="r">' + curto(f.empenhado) + '</td><td class="r">' + (qual.pagamentos_completos ? curto(f.pago) : '—') + '</td><td class="r">' + (!qual.modalidade_confiavel ? '—' : f.sem_licitacao > 0 ? (pct < 1 ? 'menos de 1%' : pct + '%') : '—') + '</td></tr>';
      }).join('') : '<tr><td colspan="4">Nenhuma empresa encontrada com esse nome.</td></tr>';
      var btn = $('#mais-forn');
      btn.hidden = !!q || mostrando >= lista.length;
      btn.textContent = 'Ver mais (' + (lista.length - mostrando) + ' restantes)';
    }
    $('#busca-forn').addEventListener('input', desenharForn);
    $('#mais-forn').addEventListener('click', function () { mostrando += 25; desenharForn(); });
    desenharForn();

    // Contratos
    var nc = (notas && notas.contratos) || {};
    var secs = Array.from(new Set(contr.map(function (c) { return c.secretaria; }))).filter(Boolean).sort();
    $('#filtro-sec').innerHTML += secs.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('');
    topContratos(contr, $('#top-contr'), nc);
    var mostrandoC = 12;
    function desenharContr() {
      var q = semAcento($('#busca-contr').value).trim(), mod = $('#filtro-mod').value, sec = $('#filtro-sec').value;
      var lista = contr.filter(function (c) {
        if (mod === 'sem' && c.sem_licitacao !== true) return false;
        if (mod === 'com' && c.sem_licitacao !== false) return false;
        if (sec && c.secretaria !== sec) return false;
        if (q && semAcento([c.contratado, c.objeto, c.numero, c.cnpj].join(' ')).indexOf(q) < 0) return false;
        return true;
      });
      var soma = lista.reduce(function (a, c) { return a + c.valor_total; }, 0);
      $('#contagem-contr').textContent = lista.length + (lista.length === 1 ? ' contrato' : ' contratos') + ' · ' + brl.format(soma);
      var btnC = $('#mais-contr');
      btnC.hidden = mostrandoC >= lista.length;
      btnC.textContent = 'Ver mais contratos (' + (lista.length - mostrandoC) + ' restantes)';
      $('#lista-contr').innerHTML = lista.slice(0, mostrandoC).map(function (c) {
        var aditivos = c.ajustes.length;
        var mudou = Math.abs(c.valor_total - c.valor_inicial) > 0.5;
        var selos = (c.sem_licitacao === true ? '<span class="selo selo-sem">Sem licitação</span>' : c.sem_licitacao === false ? '<span class="selo">Com licitação</span>' : '<span class="selo selo-neutro">Modalidade não informada</span>') +
          (aditivos ? '<span class="selo selo-neutro">' + aditivos + (aditivos === 1 ? ' aditivo' : ' aditivos') + '</span>' : '') +
          (c.situacao && c.situacao !== 'Em andamento' ? '<span class="selo selo-neutro">' + esc(c.situacao) + '</span>' : '') +
          (nc[c.id] ? '<span class="selo selo-nota">Valor estimado</span>' : '');
        var aj = aditivos ? '<h4>Aditivos e ajustes</h4><ul class="ajustes">' + c.ajustes.map(function (a) {
          return '<li><b>' + esc(a.tipo || 'Ajuste') + (a.numero ? ' nº ' + esc(a.numero) : '') + '</b> · ' + data(a.data) +
            (a.valor ? ' · ' + brl2.format(a.valor) : '') + (a.movimento ? ' · ' + esc(a.movimento) : '') +
            (a.objeto ? '<br><span>' + esc(a.objeto) + '</span>' : '') + '</li>';
        }).join('') + '</ul>' : '';
        return '<details class="contrato"><summary>' +
          '<div class="c-topo"><span class="c-num">Contrato ' + esc(c.numero) + '</span>' + selos + '</div>' +
          '<div class="c-linha"><div class="c-quem"><strong>' + esc(c.contratado) + '</strong><span>' + esc(c.objeto.length > 150 ? c.objeto.slice(0, 150) + '…' : c.objeto) + '</span></div>' +
          '<div class="c-valor"><b>' + brl.format(c.valor_total) + '</b>' + (mudou ? '<small>inicial ' + brl.format(c.valor_inicial) + '</small>' : '') + '</div></div>' +
          '</summary><div class="c-corpo">' +
          (nc[c.id] ? '<p class="c-nota"><b>Nota do Observatório:</b> ' + esc(nc[c.id]) + '</p>' : '') +
          '<p>' + esc(c.objeto) + '</p>' +
          '<dl><dt>Contratado</dt><dd>' + esc(c.contratado) + (c.cnpj ? ' · CNPJ ' + esc(c.cnpj) : ' · pessoa física') + '</dd>' +
          '<dt>Secretaria</dt><dd>' + esc(c.secretaria || '—') + '</dd>' +
          '<dt>Modalidade</dt><dd>' + esc(c.modalidade || '—') + '</dd>' +
          '<dt>Processo</dt><dd>' + esc(c.processo || '—') + '</dd>' +
          '<dt>Assinatura</dt><dd>' + data(c.assinatura) + '</dd>' +
          '<dt>Vigência</dt><dd>' + data(c.inicio) + ' a ' + data(c.fim) + '</dd>' +
          '<dt>Situação</dt><dd>' + esc(c.situacao || '—') + '</dd>' +
          '<dt>Valor</dt><dd>inicial ' + brl2.format(c.valor_inicial) + ' · atual ' + brl2.format(c.valor_total) + '</dd></dl>' +
          aj +
          '<p class="c-links">' + (c.pdf ? '<a href="' + esc(c.pdf) + '" rel="noopener">Abrir o contrato assinado (PDF) →</a>' : '') +
          '<a href="' + PORTAL + '/licitacoes/contratos" rel="noopener">Ver no Portal da Transparência →</a></p>' +
          '</div></details>';
      }).join('') || '<p>Nenhum contrato com esses filtros.</p>';
    }
    ['#busca-contr', '#filtro-mod', '#filtro-sec'].forEach(function (s) { $(s).addEventListener('input', function () { mostrandoC = 12; desenharContr(); }); });
    $('#mais-contr').addEventListener('click', function () { mostrandoC += 20; desenharContr(); });
    desenharContr();
  }
})();
