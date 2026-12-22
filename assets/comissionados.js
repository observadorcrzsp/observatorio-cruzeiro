(function () {
  function $(s) { return document.querySelector(s); }
  var MES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  function lbl(m) { var p = m.split('-'); return MES[+p[1] - 1] + '/' + p[0].slice(2); }
  fetch('dados/comissionados.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    var M = d.meses, ult = M[M.length - 1], ini = M[0];
    var NOMES = { 'SECRETARIO': ['secretário', 'secretários'], 'PREFEITO': ['prefeito', 'prefeitos'], 'CHEFE GABINETE': ['chefe de gabinete', 'chefes de gabinete'], 'VICE PREFEITO': ['vice-prefeito', 'vice-prefeitos'] };
    function politicos(o) {
      return Object.keys(o || {}).map(function (k) { var n = NOMES[k]; return o[k] + ' ' + (n ? n[o[k] === 1 ? 0 : 1] : k.toLowerCase()); }).join(', ');
    }
    var dez24 = M.filter(function (x) { return x.m === '2024-12'; })[0];
    $('#kpis-com').innerHTML =
      '<div class="kpi kpi-atencao"><b>' + ult.comissionados + '</b><span>comissionados em ' + lbl(ult.m) + '</span><small>eram ' + ini.comissionados + ' em ' + lbl(ini.m) + ' (+' + Math.round((ult.comissionados / ini.comissionados - 1) * 100) + '%)</small></div>' +
      '<div class="kpi"><b>' + ult.servidores.toLocaleString('pt-BR') + '</b><span>servidores ativos no total</span><small>eram ' + ini.servidores.toLocaleString('pt-BR') + ' em ' + lbl(ini.m) + ' (+' + Math.round((ult.servidores / ini.servidores - 1) * 100) + '%)</small></div>' +
      '<div class="kpi"><b>' + (dez24 ? '+' + (ult.comissionados - dez24.comissionados) : '') + '</b><span>desde a nova estrutura</span><small>Lei 5.448, de dezembro de 2024</small></div>' +
      (ult.agentes_politicos != null ? '<div class="kpi"><b>' + ult.agentes_politicos + '</b><span>agentes políticos em ' + lbl(ult.m) + '</span><small>' + politicos(d.atual_agentes_politicos) + '; eram ' + ini.agentes_politicos + ' em ' + lbl(ini.m) + '. Contados à parte dos comissionados</small></div>' : '');
    var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    var pct = function (v) { return v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; };
    if (ult.gasto != null && ult.folha) {
      $('#kpis-com-folha').innerHTML =
        '<div class="kpi kpi-atencao"><b>' + brl.format(ult.gasto) + '</b><span>pagos a comissionados em ' + lbl(ult.m) + '</span><small>valor bruto, antes dos descontos' + (ini.gasto != null ? '; eram ' + brl.format(ini.gasto) + ' em ' + lbl(ini.m) : '') + '</small></div>' +
        '<div class="kpi"><b>' + pct(ult.pct_folha) + '</b><span>da folha de pagamento</span><small>a folha de ' + lbl(ult.m) + ' somou ' + brl.format(ult.folha) + (ini.pct_folha != null ? '; em ' + lbl(ini.m) + ' eram ' + pct(ini.pct_folha) : '') + '</small></div>' +
        '<div class="kpi"><b>' + pct(ult.pct_servidores) + '</b><span>dos servidores ativos</span><small>' + ult.comissionados + ' de ' + ult.servidores.toLocaleString('pt-BR') + (ini.pct_servidores != null ? '; em ' + lbl(ini.m) + ' eram ' + pct(ini.pct_servidores) : '') + '</small></div>' +
        '<div class="kpi"><b>' + brl.format(ult.horas_extras) + '</b><span>em horas extras para comissionados</span><small>no mesmo mês, a Prefeitura toda pagou ' + brl.format(ult.horas_extras_folha) + ' em horas extras e jornada adicional</small></div>' +
        (ult.gasto_agentes_politicos != null ? '<div class="kpi"><b>' + brl.format(ult.gasto_agentes_politicos) + '</b><span>pagos a agentes políticos em ' + lbl(ult.m) + '</span><small>' + ult.agentes_politicos + ' pessoas, fora da conta dos comissionados; ' + pct(100 * ult.gasto_agentes_politicos / ult.folha) + ' da folha</small></div>' : '');
    } else { $('#bloco-com-folha').hidden = true; }
    var W = 480, H = 230, pl = 30, pb = 26, pt = 10, max = 200;
    var x = function (i) { return pl + i * (W - pl - 8) / (M.length - 1); };
    var y = function (v) { return pt + (H - pt - pb) * (1 - v / max); };
    var path = M.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.comissionados).toFixed(1); }).join('');
    var g = '';
    [0, 50, 100, 150, 200].forEach(function (v) { g += '<line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E2DED9"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="13" fill="#6B6660">' + v + '</text>'; });
    M.forEach(function (p, i) { if (p.m.slice(5) === '01') g += '<text x="' + x(i) + '" y="' + (H - 6) + '" font-size="13" fill="#6B6660" text-anchor="middle">' + p.m.slice(0, 4) + '</text>'; });
    var pts = M.map(function (p, i) { return '<circle cx="' + x(i) + '" cy="' + y(p.comissionados) + '" r="7" fill="transparent"><title>' + lbl(p.m) + ': ' + p.comissionados + ' comissionados</title></circle>'; }).join('');
    $('#graf-com').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Comissionados por mês, de ' + ini.comissionados + ' a ' + ult.comissionados + '">' + g +
      (ult.agentes_politicos != null ? '<path d="' + M.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.agentes_politicos || 0).toFixed(1); }).join('') + '" fill="none" stroke="#6B6660" stroke-width="2" stroke-dasharray="5 4"/>' +
        '<text x="' + (x(M.length - 1) - 4) + '" y="' + (y(ult.agentes_politicos) - 8) + '" text-anchor="end" font-size="12" font-weight="700" fill="#6B6660">' + ult.agentes_politicos + ' agentes políticos</text>' : '') +
      '<path d="' + path + '" fill="none" stroke="#C2560C" stroke-width="2.5"/>' + pts +
      '<text x="' + (x(M.length - 1) - 4) + '" y="' + (y(ult.comissionados) - 8) + '" text-anchor="end" font-size="12" font-weight="700" fill="#1A1A1A">' + ult.comissionados + (ult.agentes_politicos != null ? ' comissionados' : '') + '</text></svg>';

    if (d.fg) {
      var nf = function (v) { return 'R$ ' + (v / 1e6 >= 1 ? (v / 1e6).toFixed(2).replace('.', ',') + ' mi' : Math.round(v / 1e3) + ' mil'); };
      var tv = 0, tq = 0;
      $('#tab-fg').innerHTML = d.fg.lei.map(function (l) { tv += l.vagas * l.valor; tq += l.vagas; return '<tr><td>' + l.funcao + '</td><td class="r">' + l.vagas + '</td><td class="r">R$ ' + l.valor.toLocaleString('pt-BR') + '</td></tr>'; }).join('') +
        '<tr><td><b>Total</b></td><td class="r"><b>' + tq + '</b></td><td class="r"><b>R$ ' + tv.toLocaleString('pt-BR') + '</b></td></tr>';
      var mx = Math.max.apply(null, d.fg.anos.map(function (a) { return a.pago; }));
      $('#barras-fg').innerHTML = d.fg.anos.map(function (a) {
        return '<div class="barra-linha"><span class="bl-rot">' + a.ano + (a.meses < 12 ? '*' : '') + '</span><span class="bl-trilho"><span class="bl-barra' + (a.ano >= 2025 ? ' bl-destaque' : '') + '" style="width:' + (a.pago / mx * 100).toFixed(1) + '%"></span></span><span class="bl-val">' + nf(a.pago) + '</span></div>';
      }).join('');
      $('#nota-fg').innerHTML = 'Com a nova estrutura, o gasto com gratificação por função <b>mais que dobrou</b>: cerca de R$ 0,5 milhão por ano até 2024 e R$ 1,06 milhão em 2025. * 2026: janeiro a outubro. Observação: a própria lei traz valores diferentes para as funções gratificadas. A tabela do Anexo VII (acima) fixa R$ 1.500, R$ 1.000 e R$ 500; o estudo de impacto financeiro (Anexo VIII) calculou o custo com R$ 500, R$ 300 e R$ 150. Fonte dos pagamentos: dados que a Prefeitura entrega ao TCE-SP.';
    }
    var tabCom = function (sal) {
      $('#tab-com').innerHTML = d.lei.map(function (l) {
        var acima = l.vagas != null && l.portal > l.vagas;
        return '<tr><td>' + l.cargo + '</td><td class="r">' + (l.vagas == null ? '—' : l.vagas) + '</td><td class="r' + (l.vagas != null && l.sistema > l.vagas ? ' cel-atencao' : '') + '">' + l.sistema + '</td><td class="r' + (acima ? ' cel-alerta' : '') + '">' + l.portal + (acima ? ' (+' + (l.portal - l.vagas) + ')' : '') + '</td><td class="r">' + l.concursados + '</td><td class="r">' + (sal[l.cargo] || '—') + '</td></tr>';
      }).join('');
    };
    tabCom({});
    var MAPA = { 'Assessor de Secretário': 'Assessor de Secretário', 'Diretor de Departamento': 'Diretor', 'Subsecretário': 'Subsecretário', 'Secretário': 'Secretário' };
    fetch('dados/remuneracoes.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (R) {
      var L = R.orgaos.prefeitura.comissionados.linhas, sal = {};
      Object.keys(MAPA).forEach(function (c) {
        var l = L.filter(function (x) { return x.funcao === MAPA[c]; })[0];
        if (l) sal[c] = 'R$ ' + l.min.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) + (l.max !== l.min ? ' a ' + l.max.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
      });
      tabCom(sal);
    }).catch(function () {});
  });
})();
