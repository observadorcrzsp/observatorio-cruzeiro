(function () {
  function $(s) { return document.querySelector(s); }
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var COR = { lei: '#D4A72C', aut: '#3E7CC4', gasto: '#237A16' };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  function mi(v) { return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi'; }
  function pct(v) { var s = Math.round(v * 100); return (s > 0 ? '+' : '') + s + '%'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ate(a) { return a.ano_fechado ? '' : ' até ' + MESES[a.bimestre * 2 - 1]; }

  var tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; document.body.appendChild(tip);
  function mostrarTip(ev, html) {
    tip.innerHTML = html; tip.hidden = false;
    var r = tip.getBoundingClientRect();
    var x = Math.min(ev.clientX + 14, window.innerWidth - r.width - 8);
    var y = ev.clientY - r.height - 12; if (y < 8) y = ev.clientY + 18;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function ligarTip(el, html) {
    el.addEventListener('mousemove', function (ev) { mostrarTip(ev, html); });
    el.addEventListener('mouseleave', function () { tip.hidden = true; });
    el.addEventListener('focus', function () { var r = el.getBoundingClientRect(); mostrarTip({ clientX: r.left + r.width / 2, clientY: r.top }, html); });
    el.addEventListener('blur', function () { tip.hidden = true; });
  }
  function nivelAlt(r) { return r > 0.2 ? 'cel-alerta' : r > 0.1 ? 'cel-atencao' : ''; }

  Promise.all([fetch('dados/orcamento.json?' + Date.now()).then(function (r) { return r.json(); }), fetch('dados/orcamento-fontes.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })]).then(function (res) {
    var d = res[0], FT = res[1];
    function chave(t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
    var A = d.anos, fech = A.filter(function (a) { return a.ano_fechado; }), F = fech[fech.length - 1];
    var cur = A[A.length - 1].ano_fechado ? null : A[A.length - 1];
    var P = (d.projetos || [])[0];

    // Resumo
    var resF = F.receita.arrecadada - F.despesa.empenhado;
    $('#res-ano').textContent = F.ano + (cur ? ' e ' + cur.ano : '');
    var k = '<div class="kpi"><b>' + mi(F.despesa.inicial) + '</b><span>previsto na lei para ' + F.ano + '</span><small>aprovado pela Câmara no fim de ' + (F.ano - 1) + '</small></div>' +
      '<div class="kpi' + (F.despesa.empenhado > F.despesa.inicial * 1.05 ? ' kpi-atencao' : '') + '"><b>' + mi(F.despesa.empenhado) + '</b><span>gasto em ' + F.ano + '</span><small>' + pct(F.despesa.empenhado / F.despesa.inicial - 1) + ' em relação à lei</small></div>' +
      '<div class="kpi' + (resF < 0 ? ' kpi-alerta' : '') + '"><b>' + (resF < 0 ? '−' : '+') + mi(Math.abs(resF)).replace('R$ ', 'R$ ') + '</b><span>' + (resF < 0 ? 'gasto acima do arrecadado' : 'arrecadado acima do gasto') + ' em ' + F.ano + '</span><small>arrecadou ' + mi(F.receita.arrecadada) + '</small></div>';
    if (cur) {
      var alt = cur.despesa.atualizada / cur.despesa.inicial - 1;
      k += '<div class="kpi' + (alt > 0.2 ? ' kpi-alerta' : alt > 0.1 ? ' kpi-atencao' : '') + '"><b>' + pct(alt) + '</b><span>de alteração no orçamento de ' + cur.ano + '</span><small>a lei previa ' + mi(cur.despesa.inicial) + '; ' + ate(cur).trim() + ', o autorizado já era ' + mi(cur.despesa.atualizada) + '</small></div>';
    }
    $('#kpis-orc').innerHTML = k;

    if (P && cur) {
      var ps = P.funcoes.filter(function (f) { return f.nome === 'Saúde'; })[0];
      var cs = cur.funcoes.filter(function (f) { return f.nome === 'Saúde'; })[0];
      if (ps && cs && ps.inicial < cs.empenhado) {
        $('#dest-orc').innerHTML = '<div class="explica explica-alerta"><b>Orçamento de ' + P.ano + ': a saúde está prevista abaixo do que já se gasta.</b> O projeto enviado pela Prefeitura (' + esc(P.projeto) + ') reserva <b>' + mi(ps.inicial) + '</b> para a saúde no ano inteiro. Só de janeiro a ' + MESES[cur.bimestre * 2 - 1] + ' de ' + cur.ano + ', a saúde já tinha gastado <b>' + mi(cs.empenhado) + '</b>. Se o gasto se repetir, o orçamento vai precisar ser alterado de novo ao longo do ano. Situação do projeto: ' + esc(P.situacao) + '.</div>';
      }
    }

    // Gráfico ano a ano
    var anosG = A.slice(); if (P) anosG.push({ ano: P.ano, projeto: true, despesa: { inicial: P.total } });
    var max = 0; anosG.forEach(function (a) { max = Math.max(max, a.despesa.inicial || 0, a.despesa.atualizada || 0, a.despesa.empenhado || 0, (a.receita || {}).arrecadada || 0); });
    max = Math.ceil(max / 1e8) * 1e8;
    var W = 960, H = 300, pl = 54, pb = 30, pt = 12, gw = (W - pl - 6) / anosG.length, bw = Math.min(16, (gw - 14) / 3);
    var y = function (v) { return pt + (H - pt - pb) * (1 - v / max); };
    var s = '';
    for (var v = 0; v <= max; v += 1e8) s += '<line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E2DED9"/><text x="' + (pl - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="13" fill="#6B6660">' + (v / 1e6) + ' mi</text>';
    var grupos = [];
    anosG.forEach(function (a, i) {
      var x0 = pl + i * gw + (gw - 3 * bw - 4) / 2, g = '';
      [['inicial', COR.lei], ['atualizada', COR.aut], ['empenhado', COR.gasto]].forEach(function (c, j) {
        var val = a.despesa[c[0]]; if (!val) return;
        var yy = y(val), x = x0 + j * (bw + 2);
        g += '<path d="M' + x + ' ' + y(0) + 'V' + (yy + 3) + 'q0 -3 3 -3h' + (bw - 6) + 'q3 0 3 3V' + y(0) + 'Z" fill="' + c[1] + '"' + (a.projeto ? ' fill-opacity=".55" stroke="' + c[1] + '" stroke-dasharray="3 2"' : '') + '/>';
      });
      if (a.receita && a.receita.arrecadada) { var ya = y(a.receita.arrecadada); g += '<line x1="' + (x0 - 3) + '" x2="' + (x0 + 3 * bw + 7) + '" y1="' + ya + '" y2="' + ya + '" stroke="#151515" stroke-width="2.5"/>'; }
      g += '<text x="' + (pl + i * gw + gw / 2) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="13" fill="' + (a.projeto ? '#9A4A06' : '#4A4A4A') + '"' + (a.projeto || !a.ano_fechado ? ' font-weight="700"' : '') + '>' + a.ano + (a.projeto ? '*' : (a.ano_fechado ? '' : '**')) + '</text>';
      g += '<rect x="' + (pl + i * gw) + '" y="' + pt + '" width="' + gw + '" height="' + (H - pt - pb) + '" fill="transparent"/>';
      var html = '<strong>' + a.ano + (a.projeto ? ' (projeto de lei)' : ate(a)) + '</strong><br>Previsto na lei: ' + brl.format(a.despesa.inicial) +
        (a.despesa.atualizada ? '<br>Autorizado depois das alterações: ' + brl.format(a.despesa.atualizada) : '') +
        (a.despesa.empenhado ? '<br>Gasto: ' + brl.format(a.despesa.empenhado) : '') +
        (a.receita && a.receita.arrecadada ? '<br>Arrecadado: ' + brl.format(a.receita.arrecadada) : '');
      grupos.push(html);
      s += '<g class="g-ano" tabindex="0">' + g + '</g>';
    });
    $('#graf-orc').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Orçamento previsto, autorizado, gasto e arrecadado por ano, de ' + A[0].ano + ' a ' + anosG[anosG.length - 1].ano + '. Os valores estão na tabela abaixo.">' + s + '</svg>' +
      '<p class="nota-mini">' + (P ? '* ' + P.ano + ': projeto de lei, ainda não aprovado. ' : '') + (cur ? '** ' + cur.ano + ': até ' + MESES[cur.bimestre * 2 - 1] + '.' : '') + '</p>';
    document.querySelectorAll('#graf-orc .g-ano').forEach(function (el, i) { ligarTip(el, grupos[i]); });

    // Tabela ano a ano
    var EXT = FT.externo || {};
    function colExt(ano) {
      var e = EXT[String(ano)];
      if (!e) return '<td class="r">—</td><td class="r">—</td>';
      var t = e.emendas + e.convenios, det = [];
      if (e.emendas > 5e4) det.push('emendas ' + mi(e.emendas));
      if (e.convenios > 5e4) det.push('convênios ' + mi(e.convenios));
      return '<td class="r">' + (t > 5e4 ? mi(t) + '<br><small>' + det.join('<br>') + '</small>' : '—') + '</td>' +
        '<td class="r' + (e.emprestimos > 5e4 ? ' cel-emp' : '') + '">' + (e.emprestimos > 5e4 ? '<b>' + mi(e.emprestimos) + '</b>' : '—') + '</td>';
    }
    $('#tab-anos').innerHTML = A.slice().reverse().map(function (a) {
      var dsp = a.despesa, alt = dsp.atualizada / dsp.inicial - 1, gl = dsp.empenhado / dsp.inicial - 1;
      var res = a.receita.arrecadada - dsp.empenhado;
      return '<tr><td><b>' + a.ano + '</b>' + (a.ano_fechado ? '' : '<br><small>' + ate(a).trim() + '</small>') + '</td>' +
        '<td class="r">' + mi(dsp.inicial) + '</td>' +
        '<td class="r ' + nivelAlt(alt) + '">' + pct(alt) + '<br><small>' + mi(dsp.atualizada - dsp.inicial) + '</small></td>' +
        colExt(a.ano) +
        '<td class="r">' + mi(dsp.empenhado) + '</td>' +
        '<td class="r">' + (a.ano_fechado ? pct(gl) : '—') + '</td>' +
        '<td class="r">' + mi(a.receita.arrecadada) + '</td>' +
        '<td class="r ' + (a.ano_fechado && res < -1e5 ? 'cel-alerta' : '') + '">' + (a.ano_fechado ? (res < 0 ? '−' : '+') + mi(Math.abs(res)) : '—') +
        (a.ano_fechado && a.saldo_anos_anteriores ? '<br><small>usou ' + mi(a.saldo_anos_anteriores) + ' de anos anteriores</small>' : '') + '</td></tr>';
    }).join('');
    if (P) $('#tab-anos').insertAdjacentHTML('afterbegin', '<tr class="lin-projeto"><td><b>' + P.ano + '</b><br><small>projeto de lei</small></td><td class="r">' + mi(P.total) + '</td><td class="r">—</td><td class="r">—</td><td class="r">—</td><td class="r">—</td><td class="r">—</td><td class="r">—</td><td class="r">—</td></tr>');

    // Por área
    var sel = $('#sel-ano');
    var opts = (P ? ['p' + P.ano] : []).concat(A.slice().reverse().map(function (a) { return String(a.ano); }));
    sel.innerHTML = opts.map(function (o) { return '<option value="' + o + '">' + (o[0] === 'p' ? o.slice(1) + ' (projeto de lei)' : o + (o == (cur && cur.ano) ? ' (até ' + MESES[cur.bimestre * 2 - 1] + ')' : '')) + '</option>'; }).join('');
    sel.value = String(F.ano);
    function porAno(n) { return A.filter(function (a) { return a.ano === n; })[0]; }
    function area() {
      var v = sel.value, th = $('#th-area'), tb = $('#tab-area'), nota = $('#nota-area');
      if (v[0] === 'p') {
        var ult = cur || F, ant = F === ult ? porAno(F.ano - 1) : F;
        th.innerHTML = '<tr><th>Área</th><th class="r">Projeto ' + P.ano + '</th><th class="r">Gasto ' + ant.ano + '</th><th class="r">Gasto ' + ult.ano + ate(ult) + '</th><th class="r">Projeto x ' + ant.ano + '</th></tr>';
        tb.innerHTML = P.funcoes.map(function (f) {
          var fa = (ant.funcoes.filter(function (x) { return x.nome === f.nome; })[0] || {}).empenhado || 0;
          var fu = (ult.funcoes.filter(function (x) { return x.nome === f.nome; })[0] || {}).empenhado || 0;
          var abaixo = fu > f.inicial;
          return '<tr><td>' + esc(f.nome) + '</td><td class="r' + (abaixo ? ' cel-alerta' : '') + '">' + mi(f.inicial) + '</td><td class="r">' + (fa ? mi(fa) : '—') + '</td><td class="r">' + (fu ? mi(fu) : '—') + '</td><td class="r">' + (fa ? pct(f.inicial / fa - 1) : '—') + '</td></tr>';
        }).join('');
        nota.innerHTML = '<span class="lc-item"><span class="lc lc-alerta"></span>previsto para ' + P.ano + ' abaixo do que já foi gasto em ' + ult.ano + ate(ult) + '</span><br>Fonte: ' + esc(P.fonte) + '. ' + esc(P.situacao) + '.';
        return;
      }
      var a = porAno(+v);
      var fa = FT[String(a.ano)];
      th.innerHTML = '<tr><th>Área</th><th class="r">Previsto na lei</th><th class="r">Autorizado</th><th class="r">Gasto' + ate(a) + '</th><th class="r">' + (a.ano_fechado ? 'Gasto x lei' : 'Alteração') + '</th>' + (fa ? '<th>Origem do gasto</th><th class="r">Além da lei, com dinheiro livre</th>' : '') + '</tr>';
      tb.innerHTML = a.funcoes.slice().sort(function (x, y) { return (y.empenhado || 0) - (x.empenhado || 0) || (y.inicial || 0) - (x.inicial || 0); }).map(function (f) {
        var ini = f.inicial || 0, base = a.ano_fechado ? (f.empenhado || 0) : (f.atualizada || 0);
        var r = ini ? base / ini - 1 : null, cls = ini ? nivelAlt(r) : (base ? 'cel-alerta' : '');
        var txt = ini ? (r > 3 ? 'quase nada previsto' : pct(r)) : (base ? 'fora da lei' : '—');
        if (f.nome === 'Reserva de Contingência') { cls = ''; txt = '—'; }
        var extra = '';
        if (fa) {
          var o = fa.funcoes[chave(f.nome)] || {}, liv = o.livre || 0, car = (o.repasses || 0) + (o.emendas || 0), emp = o.emprestimo || 0, ind = o.indireta || 0, tt = liv + car + emp + ind;
          var bar = tt > 0 ? '<span class="orig-bar">' + [[liv, '#5B5751', 'recursos livres'], [car, '#3E7CC4', 'repasses, convênios e emendas'], [emp, '#C2560C', 'empréstimo'], [ind, '#9FC6A0', 'tarifas do SAAE']].map(function (q) { return q[0] > 0 ? '<span style="width:' + (100 * q[0] / tt).toFixed(1) + '%;background:' + q[1] + '" title="' + q[2] + ': ' + mi(q[0]) + '"></span>' : ''; }).join('') + '</span>' : '';
          var det = [];
          if (car > 5e4) det.push(mi(car) + ' repasses/emendas');
          if (emp > 5e4) det.push(mi(emp) + ' empréstimo');
          var alem = ini && f.nome !== 'Reserva de Contingência' ? liv + ind - ini : null;
          var ca = alem == null || alem <= 0 ? '' : (alem / ini > 0.2 ? 'cel-alerta' : alem / ini > 0.1 ? 'cel-atencao' : '');
          extra = '<td class="orig">' + bar + (det.length ? '<small>' + det.join(' · ') + '</small>' : '') + '</td><td class="r ' + ca + '">' + (alem != null && alem > 1e5 ? mi(alem) : '—') + '</td>';
        }
        return '<tr><td>' + esc(f.nome) + '</td><td class="r">' + (ini ? mi(ini) : '—') + '</td><td class="r">' + (f.atualizada ? mi(f.atualizada) : '—') + '</td><td class="r">' + (f.empenhado ? mi(f.empenhado) : '—') + '</td><td class="r ' + cls + '">' + txt + '</td>' + extra + '</tr>';
      }).join('') + '<tr><td><b>Total</b></td><td class="r"><b>' + mi(a.despesa.inicial) + '</b></td><td class="r"><b>' + mi(a.despesa.atualizada) + '</b></td><td class="r"><b>' + mi(a.despesa.empenhado) + '</b></td><td class="r"><b>' + pct((a.ano_fechado ? a.despesa.empenhado : a.despesa.atualizada) / a.despesa.inicial - 1) + '</b></td>' + (fa ? '<td></td><td></td>' : '') + '</tr>';
      nota.innerHTML = '<span class="lc-item"><span class="lc lc-alerta"></span>mais de 20% acima da lei</span><span class="lc-item"><span class="lc lc-atencao"></span>entre 10% e 20%</span><br>' +
        (a.ano_fechado ? '' : 'Ano em andamento: a última coluna compara o autorizado até agora com a lei. ') +
        (fa ? '<b>De onde veio o dinheiro:</b> <span class="lc-item"><span class="lq" style="background:#5B5751"></span>recursos livres (impostos e repasses sem destino fixo, como FPM e ICMS)</span><span class="lc-item"><span class="lq" style="background:#3E7CC4"></span>repasses, convênios e emendas com destino certo (ex.: PNAB)</span><span class="lc-item"><span class="lq" style="background:#C2560C"></span>empréstimo</span><span class="lc-item"><span class="lq" style="background:#9FC6A0"></span>tarifas do SAAE</span><br><b>Autorizado</b>: valor depois das alterações feitas ao longo do ano. <b>Além da lei com dinheiro livre</b>: quanto a área gastou de recursos livres acima do valor total que a lei previa para ela. É uma estimativa conservadora: o dinheiro que chega carimbado por convênio ou emenda fica de fora, porque a Prefeitura não escolhe onde aplicar. Origem do dinheiro: dados que a Prefeitura entrega ao TCE-SP. ' : '') + 'A Reserva de Contingência é um valor guardado para imprevistos; ela é remanejada para outras áreas ao longo do ano e por isso não aparece como gasto.';
    }
    sel.addEventListener('change', area); area();

    $('#nota-fonte').textContent = 'Última consulta ao SICONFI: ' + d.atualizado.split('-').reverse().join('/') + '.';
  });
})();
