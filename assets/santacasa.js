/* Desempenho ano a ano: gráficos de linha da aba Santa Casa. */
(function () {
  var caixa = document.getElementById('graficos-sc'); if (!caixa) return;
  var VERDE = '#237A16', LAR = '#3B6FD4', ROSA = '#B0337A', OURO = '#C98500', SC = '2024691', VIZ = ['2087111', '2081512', '2083051'];
  var INTERV = 2015.75; // 1/10/2015
  // Pagos pela Prefeitura (TCE-SP), corrigidos pelo IPCA para preços de 2025. R$ milhões.
  var PAGO = { 2014: 27.76, 2015: 23.88, 2016: 23.89, 2017: 27.40, 2018: 29.87, 2019: 31.57, 2020: 44.15, 2021: 59.46, 2022: 56.72, 2023: 52.50, 2024: 57.07, 2025: 65.04 };
  // Balanços da Santa Casa. R$ milhões, sem correção.
  var DIVIDA = { 2017: 34.56, 2018: 40.12, 2019: 53.14, 2020: 60.09, 2021: 52.94, 2022: 61.82, 2023: 79.84, 2024: 104.55 };
  var TERC = { 2017: 11.77, 2018: 11.77, 2019: 14.06, 2020: 16.63, 2021: 21.78, 2022: 27.88, 2023: 33.44, 2024: 39.82, 2025: 45.63 };
  function br(v, d) { return v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function pts(o) { return Object.keys(o).map(function (a) { return [+a, o[a]]; }); }
  function teto(v) { var p = Math.pow(10, Math.floor(Math.log10(v))); return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(function (k) { return k * p; }).filter(function (k) { return k >= v; })[0]; }

  function grafico(c) {
    var W = Math.max(290, Math.min(c.largo ? 1060 : 520, caixa.clientWidth - 50)), H = c.largo ? 380 : 250, L = 50, R = c.largo ? 56 : 18, T = 26, A0 = 2012, A1 = c.fim, EMPE = (W - L - R) / (A1 - A0) < 35, B = EMPE ? 46 : 30; H += B - 30;
    var max = teto(Math.max.apply(null, c.series.map(function (s) { return Math.max.apply(null, s.p.map(function (q) { return q[1]; })); })));
    var x = function (a) { return L + (a - A0) / (A1 - A0) * (W - L - R); }, y = function (v) { return H - B - v / max * (H - T - B); };
    var s = '';
    [0, .5, 1].forEach(function (k) {
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(max * k) + '" y2="' + y(max * k) + '" stroke="#E4E1DE"/>' +
        '<text x="' + (L - 7) + '" y="' + (y(max * k) + 5) + '" text-anchor="end" font-size="14" fill="#4A4A4A">' + br(max * k, max * k % 1 ? 1 : 0) + '</text>';
    });
    for (var a = A0; a <= A1; a++) s += EMPE ? '<text transform="translate(' + (x(a) + 5) + ' ' + (H - B + 8) + ') rotate(-90)" text-anchor="end" font-size="13" fill="#4A4A4A">' + a + '</text>' :
      '<text x="' + x(a) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="13" fill="#4A4A4A">' + a + '</text>';
    s += '<line x1="' + x(INTERV) + '" x2="' + x(INTERV) + '" y1="' + (T - 8) + '" y2="' + (H - B) + '" stroke="#151515" stroke-width="1.5" stroke-dasharray="4 4"/>' +
      '<text x="' + (x(INTERV) + 6) + '" y="' + (T - 10) + '" font-size="13" fill="#151515">início da intervenção</text>';
    c.series.forEach(function (r) {
      s += '<path d="' + r.p.map(function (q, i) { return (i ? 'L' : 'M') + x(q[0]).toFixed(1) + ' ' + y(q[1]).toFixed(1); }).join('') + '" fill="none" stroke="' + r.cor + '" stroke-width="2.5" stroke-linejoin="round"' + (r.cor === LAR ? ' stroke-dasharray="7 4"' : '') + '/>';
      var u = r.p[r.p.length - 1]; s += '<circle cx="' + x(u[0]) + '" cy="' + y(u[1]) + '" r="5" fill="' + r.cor + '" stroke="#fff" stroke-width="2"/>';
      if (c.largo) s += '<text x="' + (x(u[0]) + 9) + '" y="' + (y(u[1]) + (r.dy || 5)) + '" font-size="15" font-weight="600" fill="#151515">' + c.fmt(u[1]) + '</text>';
    });
    s += '<g class="mira" visibility="hidden"><line y1="' + T + '" y2="' + (H - B) + '" stroke="#4A4A4A"/></g><rect x="' + L + '" y="0" width="' + (W - L - R) + '" height="' + H + '" fill="transparent"/>';
    var el = document.createElement('div'); el.className = 'painel-box sc-graf' + (c.largo ? ' sc-largo' : '');
    var anos = {}; c.series.forEach(function (r) { r.p.forEach(function (q) { anos[q[0]] = 1; }); }); anos = Object.keys(anos).map(Number);
    var val = function (r, a) { var q = r.p.filter(function (z) { return z[0] === a; })[0]; return q ? c.fmt(q[1]) : '—'; };
    el.innerHTML = '<h3>' + c.t + '</h3><p class="sc-sub">' + c.sub + '</p>' +
      (c.series.length > 1 ? '<p class="sc-leg">' + c.series.map(function (r) { return '<span><i style="background:' + r.cor + '"></i>' + r.n + '</span>'; }).join('') + '</p>' : '') +
      (c.geral ? '<p class="sc-geral"><b></b><span></span></p>' : '') + '<p class="sc-dica" aria-live="polite"></p><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + c.t + '. Valores na tabela abaixo.">' + s + '</svg>' +
      (c.nota ? '<p class="nota-fonte">' + c.nota + '</p>' : '') +
      '<details><summary>Ver os números</summary><table class="sc-tab"><tr><th>Ano</th>' + (c.geral ? '<th>' + c.geral.n + '</th>' : '') + c.series.map(function (r) { return '<th>' + r.n + '</th>'; }).join('') + '</tr>' +
      anos.map(function (a) { return '<tr><td>' + a + '</td>' + (c.geral ? '<td>' + val(c.geral, a) + '</td>' : '') + c.series.map(function (r) { return '<td>' + val(r, a) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></details>';
    var svg = el.querySelector('svg'), mira = el.querySelector('.mira'), dica = el.querySelector('.sc-dica');
    function mostra(a) {
      if (c.geral) { el.querySelector('.sc-geral b').textContent = val(c.geral, a); el.querySelector('.sc-geral span').textContent = 'internados em ' + a; }
      dica.innerHTML = '<b>' + a + ':</b> ' + c.series.map(function (r) { return (c.series.length > 1 ? r.n + ' ' : '') + '<b>' + val(r, a) + '</b>'; }).join(' · ');
    }
    function mover(e) {
      var b = svg.getBoundingClientRect(), a = Math.round(A0 + ((e.clientX - b.left) / b.width * W - L) / (W - L - R) * (A1 - A0));
      a = anos.reduce(function (m, z) { return Math.abs(z - a) < Math.abs(m - a) ? z : m; });
      mira.setAttribute('visibility', 'visible'); mira.firstChild.setAttribute('x1', x(a)); mira.firstChild.setAttribute('x2', x(a)); mostra(a);
    }
    svg.addEventListener('pointermove', mover); svg.addEventListener('pointerdown', mover);
    svg.addEventListener('pointerleave', function () { mira.setAttribute('visibility', 'hidden'); mostra(anos[anos.length - 1]); });
    mostra(anos[anos.length - 1]); caixa.appendChild(el);
  }

  fetch('dados/internacoes.json?v=' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    var anos = Object.keys(d.anos).map(Number).filter(function (a) { return d.anos[a].meses === 12; });
    var fim = Math.max.apply(null, anos), h = function (a, c) { return d.anos[a].hospitais[c] || {}; };
    var serie = function (f) { return anos.map(function (a) { return [a, f(a)]; }); };
    var mi = function (v) { return 'R$ ' + br(v, 1) + ' mi'; }, pc = function (v) { return br(v, 1) + '%'; }, n = function (v) { return br(v, 0); };
    var F = Math.max(fim, 2025);
    var tot = function (k) { return serie(function (a) { return h(a, SC)[k]; }); };
    grafico({ largo: 1, fim: F, t: 'Partos, transferidos e mortes', sub: 'Internações pelo SUS na Santa Casa, por ano.', fmt: n, geral: { n: 'Internados', p: tot('n') }, series: [
      { n: 'Partos', cor: OURO, p: tot('partos'), dy: -2 }, { n: 'Transferidos', cor: LAR, p: tot('transf'), dy: 0 }, { n: 'Mortes', cor: ROSA, p: tot('mortes'), dy: 17 }],
      nota: 'Partos, transferidos e mortes fazem parte do total de internados. 2021 foi o pior ano da pandemia. O número de mortes depende da idade e da gravidade de quem é internado: levando isso em conta, as mortes de 2025 ficaram dentro do esperado para o estado de São Paulo (cálculo do Observatório).' });
    grafico({ fim: F, t: 'Quanto a Prefeitura pagou', sub: 'Em R$ milhões, com a inflação já descontada (preços de 2025).', fmt: mi, series: [{ n: 'Pago', cor: VERDE, p: pts(PAGO) }], nota: 'Inclui verba da União e do Estado. Dados do TCE-SP começam em 2014.' });
    grafico({ fim: F, t: 'Pacientes transferidos para outro hospital', sub: 'De cada 100 internados, quantos saíram por transferência.', fmt: pc, series: [
      { n: 'Santa Casa de Cruzeiro', cor: VERDE, p: serie(function (a) { return 100 * h(a, SC).transf / h(a, SC).n; }) },
      { n: 'Lorena, Guaratinguetá e Aparecida', cor: LAR, p: serie(function (a) { var t = 0, m = 0; VIZ.forEach(function (c) { t += h(a, c).transf || 0; m += h(a, c).n || 0; }); return 100 * t / m; }) }],
      nota: 'Transferir pode ser o certo, quando falta especialista ou equipamento. O dado não traz o motivo.' });
    grafico({ fim: F, t: 'Moradores internados em outra cidade', sub: 'De cada 100 moradores de Cruzeiro internados pelo SUS em São Paulo, quantos foram para fora.', fmt: pc, series: [{ n: 'Fora de Cruzeiro', cor: VERDE, p: serie(function (a) { var m = d.anos[a].moradores_cruzeiro; return 100 - 100 * m.em_cruzeiro / m.internacoes; }) }] });
    grafico({ fim: F, t: 'Internações que passaram pela UTI', sub: 'De cada 100 internados na Santa Casa.', fmt: pc, series: [{ n: 'Com UTI', cor: VERDE, p: serie(function (a) { return 100 * h(a, SC).uti / h(a, SC).n; }) }] });
    grafico({ fim: F, t: 'Dívidas e obrigações', sub: 'Em R$ milhões, no fim de cada ano, sem descontar a inflação.', fmt: mi, series: [{ n: 'Total', cor: VERDE, p: pts(DIVIDA) }], nota: 'Inclui valores reservados para possíveis perdas em processos: R$ 25,8 milhões em 2024. Os balanços publicados começam em 2017.' });
    grafico({ fim: F, t: 'Gasto com serviços de terceiros', sub: 'Em R$ milhões por ano, sem descontar a inflação. Inclui os médicos.', fmt: mi, series: [{ n: 'Serviços de terceiros', cor: VERDE, p: pts(TERC) }], nota: 'Os balanços publicados começam em 2017 e não dizem quem recebeu.' });
  }).catch(function () { caixa.innerHTML = '<p class="sub">Não foi possível carregar os gráficos agora.</p>'; });
})();
