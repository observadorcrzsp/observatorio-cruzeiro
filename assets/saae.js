(function () {
  function $(s) { return document.querySelector(s); }
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function mi(v) { return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi'; }
  function mil(v) { return v >= 1e6 ? mi(v) : 'R$ ' + Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function dt(d) { if (!d) return '—'; var p = d.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function mesAno(d) { var p = d.split('-'); return MESES[+p[1] - 1] + ' de ' + p[0]; }
  function j(u) { return fetch(u + '?' + Date.now()).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
  function barras(el, itens, total, cor) {
    var max = Math.max.apply(null, itens.map(function (x) { return x[1]; })) || 1;
    el.innerHTML = itens.map(function (x) {
      return '<div class="bs-lin"><span class="bs-rot">' + esc(x[0]) + '</span><span class="bs-bar"><span style="width:' + (100 * x[1] / max).toFixed(1) + '%;background:' + (x[2] || cor || '#237A16') + '"></span></span><span class="bs-val">' + (x[3] || x[1]) + '</span></div>';
    }).join('');
  }
  var hoje = new Date().toISOString().slice(0, 10);

  Promise.all([j('dados/saae-historico.json'), j('dados/saae-obras.json'), j('dados/saae-pessoal.json').catch(function () { return null; }),
    j('dados/saae-anos.json').catch(function () { return null; })]).then(function (R) {
    var H = R[0], O = R[1], P = R[2], IDX = R[3];
    var fech = H.filter(function (a) { return a.ate_mes === 12; }), F = fech[fech.length - 1], cur = H[H.length - 1];

    // Resumo
    var res = F.arrecadado - F.gasto;
    var pagoObras = O.filter(function (o) { return /^ete/.test(o.id); }).reduce(function (s, o) { return s + (o.pago_total || 0); }, 0);
    $('#res-ano').textContent = F.ano;
    $('#kpis-saae').innerHTML =
      '<div class="kpi"><b>' + mi(F.arrecadado) + '</b><span>arrecadado em ' + F.ano + '</span><small>contas de água, esgoto e lixo e outras receitas</small></div>' +
      '<div class="kpi' + (res < 0 ? ' kpi-atencao' : '') + '"><b>' + mi(F.gasto) + '</b><span>gasto em ' + F.ano + '</span><small>' + (res < 0 ? 'gastou ' + mil(-res) + ' a mais do que arrecadou' : 'sobraram ' + mil(res)) + '</small></div>' +
      '<div class="kpi kpi-alerta"><b>' + mi(pagoObras) + '</b><span>pagos nas obras de esgoto desde 2021</span><small>veja abaixo a situação de cada estação</small></div>' +
      (P ? '<div class="kpi"><b>' + P.total + '</b><span>funcionários</span><small>em ' + mesAno(P.competencia + '-01') + '</small></div>' : '');

    // Obras
    $('#obras-ate').textContent = mesAno(cur.ano + '-' + String(cur.ate_mes).padStart(2, '0') + '-01');
    $('#lista-obras').innerHTML = O.map(function (o) {
      var atuais = o.contratos.filter(function (k) { return k.fase !== 'anterior'; }), antes = o.contratos.filter(function (k) { return k.fase === 'anterior'; });
      var c = atuais.slice().sort(function (a, b) { return a.fim < b.fim ? 1 : -1; })[0], ini = atuais.reduce(function (s, k) { return s + (k.valor_inicial || 0); }, 0), tot = atuais.reduce(function (s, k) { return s + (k.valor || 0); }, 0);
      var anoMin = Math.min.apply(null, o.contratos.map(function (k) { return +k.assinatura.slice(0, 4); }));
      var porAno = {}, pago = 0; Object.keys(o.pago_por_ano || {}).forEach(function (a) { if (+a >= anoMin) { porAno[a] = o.pago_por_ano[a]; pago += o.pago_por_ano[a]; } });
      var vencido = c.fim < hoje, adit = atuais.reduce(function (s, k) { return s + k.aditivos; }, 0);
      var alertas = [];
      if (antes.length) alertas.push('Obra contratada pela primeira vez em ' + antes[0].assinatura.slice(0, 4) + ' e não concluída; esta é a ' + (antes.length + 1) + 'ª contratação');
      if (vencido) alertas.push('Prazo do contrato terminou em ' + dt(c.fim) + (c.situacao_portal === 'Em andamento' ? ', mas o portal ainda mostra "em andamento"' : ''));
      if (o.ultimo_pagamento && +o.ultimo_pagamento.slice(0, 4) < cur.ano) alertas.push(+o.ultimo_pagamento.slice(0, 4) === cur.ano - 1 ? 'Nenhum pagamento em ' + cur.ano + (cur.ate_mes < 12 ? ' (dados até ' + MESES[cur.ate_mes - 1] + ')' : '') + '; o último foi em ' + dt(o.ultimo_pagamento) : 'Nenhum pagamento desde ' + dt(o.ultimo_pagamento));
      if (tot > ini * 1.1) alertas.push('Valor subiu ' + Math.round(100 * (tot / ini - 1)) + '% com aditivos');
      var maxA = Math.max.apply(null, Object.values(porAno).concat([1]));
      var anos = []; for (var a = anoMin; a <= cur.ano; a++) anos.push(a);
      var mini = '<div class="mini-anos">' + anos.map(function (a) { var v = porAno[a] || 0; return '<span title="' + a + ': ' + mil(v) + '"><i style="height:' + Math.max(v ? 3 : 0, 46 * v / maxA).toFixed(0) + 'px"></i><small>' + String(a).slice(2) + '</small></span>'; }).join('') + '</div>';
      var grave = vencido || antes.length > 0 || alertas.length > 1;
      return '<article class="obra' + (grave ? ' obra-alerta' : '') + '"><h3>' + esc(o.nome) + '</h3><p class="sub">' + esc(o.resumo) + '</p>' +
        (alertas.length ? '<ul class="obra-alertas">' + alertas.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
        '<dl class="obra-num"><div><dt>Contratado</dt><dd>' + mi(tot) + (tot > ini * 1.01 ? '<small>era ' + mi(ini) + '</small>' : '') + '</dd></div>' +
        (antes.length ? '<div><dt>Pago no contrato atual</dt><dd>' + mi(c.pago_total || 0) + '<small>' + Math.round(100 * (c.pago_total || 0) / tot) + '% do contratado</small></dd></div>' : '<div><dt>Pago até agora</dt><dd>' + mi(pago) + '<small>' + Math.round(100 * pago / tot) + '% do contratado</small></dd></div>') +
        '<div><dt>Alterações</dt><dd>' + adit + ' aditivo' + (adit === 1 ? '' : 's') + '</dd></div>' +
        '<div><dt>Prazo atual</dt><dd>' + dt(c.fim) + '</dd></div></dl>' +
        (antes.length ? antes.map(function (k) { return '<div class="obra-antes"><b>Contratação anterior (' + k.assinatura.slice(0, 4) + '):</b> ' + esc(k.contratado) + ', ' + mi(k.valor) + '. O prazo terminou em ' + dt(k.fim) + ' sem a obra pronta' + (k.situacao_portal === 'Em andamento' ? ', mas o portal ainda mostra o contrato "em andamento"' : '') + '. Foram pagos ' + mi(k.pago_total || 0) + ' (' + Math.round(100 * (k.pago_total || 0) / k.valor) + '%).</div>'; }).join('') + '<p class="nota-mini">Total já pago na obra, somando as duas contratações: <b>' + mi(pago) + '</b>.</p>' : '') +
        '<p class="nota-mini">Pago por ano:</p>' + mini +
        '<p class="nota-mini">Contrato' + (o.contratos.length > 1 ? 's' : '') + ': ' + o.contratos.map(function (k) { return (k.pdf ? '<a href="' + esc(k.pdf) + '" rel="noopener">' : '') + esc(k.numero) + (k.pdf ? '</a>' : '') + ' (' + esc(k.contratado) + ', assinado em ' + dt(k.assinatura) + ')'; }).join('; ') + '.</p></article>';
    }).join('');

    // Ano a ano
    var max = 0; H.forEach(function (a) { max = Math.max(max, a.gasto, a.arrecadado || 0); }); max = Math.ceil(max / 5e6) * 5e6;
    var W = 900, Ht = 260, pl = 50, pb = 28, pt = 10, gw = (W - pl) / H.length, bw = Math.min(22, gw / 3);
    var y = function (v) { return pt + (Ht - pt - pb) * (1 - v / max); }, s = '';
    for (var v = 0; v <= max; v += 5e6) s += '<line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E2DED9"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="13" fill="#6B6660">' + v / 1e6 + ' mi</text>';
    H.forEach(function (a, i) {
      var x0 = pl + i * gw + gw / 2 - bw - 1;
      [[a.arrecadado, '#3E7CC4'], [a.gasto, '#237A16']].forEach(function (c, k) {
        if (!c[0]) return; var x = x0 + k * (bw + 2), yy = y(c[0]);
        s += '<path d="M' + x + ' ' + y(0) + 'V' + (yy + 3) + 'q0 -3 3 -3h' + (bw - 6) + 'q3 0 3 3V' + y(0) + 'Z" fill="' + c[1] + '"><title>' + a.ano + ': ' + (k ? 'gasto ' : 'arrecadado ') + mi(c[0]) + '</title></path>';
      });
      s += '<text x="' + (pl + i * gw + gw / 2) + '" y="' + (Ht - 8) + '" text-anchor="middle" font-size="13" fill="#4A4A4A">' + a.ano + (a.ate_mes < 12 ? '*' : '') + '</text>';
    });
    $('#graf-saae').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" width="100%" role="img" aria-label="Arrecadado e gasto pelo SAAE por ano. Valores na tabela abaixo.">' + s + '</svg>' +
      (cur.ate_mes < 12 ? '<p class="nota-mini">* ' + cur.ano + ': até ' + MESES[cur.ate_mes - 1] + '.</p>' : '');
    $('#tab-saae-anos').innerHTML = H.slice().reverse().map(function (a) {
      var r = (a.arrecadado || 0) - a.gasto, fechado = a.ate_mes === 12;
      return '<tr><td><b>' + a.ano + '</b>' + (fechado ? '' : '<br><small>até ' + MESES[a.ate_mes - 1] + '</small>') + '</td><td class="r">' + (a.arrecadado ? mi(a.arrecadado) : '—') + '</td><td class="r">' + mi(a.gasto) + '</td><td class="r ' + (fechado && r < -5e5 ? 'cel-alerta' : '') + '">' + (a.arrecadado ? (r < 0 ? '−' : '+') + mi(Math.abs(r)) : '—') + '</td></tr>';
    }).join('');

    // Para onde vai
    var sel = $('#sel-ano-saae');
    sel.innerHTML = H.slice().reverse().map(function (a) { return '<option value="' + a.ano + '">' + a.ano + (a.ate_mes < 12 ? ' (até ' + MESES[a.ate_mes - 1] + ')' : '') + '</option>'; }).join('');
    sel.value = F.ano;
    var COR = { 'Obras': '#C2560C', 'Coleta e destinação do lixo': '#8C6D1F' };
    function destino() {
      var a = H.filter(function (x) { return x.ano === +sel.value; })[0];
      barras($('#barras-destino'), Object.keys(a.grupos).filter(function (k) { return a.grupos[k] > 1e3; }).map(function (k) {
        return [k, a.grupos[k], COR[k], mil(a.grupos[k]) + ' · ' + Math.round(100 * a.grupos[k] / a.gasto) + '%'];
      }));
    }
    sel.addEventListener('change', destino); destino();

    // Pessoas
    if (P) {
      $('#pes-mes').textContent = mesAno(P.competencia + '-01');
      var com = (P.por_tipo.filter(function (x) { return /comiss/.test(x[0]); })[0] || [0, 0])[1];
      var chef = (P.por_tipo.filter(function (x) { return /Chefias/.test(x[0]); })[0] || [0, 0])[1];
      $('#kpis-pes').innerHTML = '<div class="kpi"><b>' + P.total + '</b><span>funcionários ativos</span></div>' +
        '<div class="kpi"><b>' + com + '</b><span>cargos em comissão</span><small>assessores, diretores, procurador e controlador</small></div>' +
        '<div class="kpi"><b>' + chef + '</b><span>chefias de seção e encarregados</span></div>';
      barras($('#pes-local'), P.por_local.map(function (x) { return [x[0], x[1]]; }));
      barras($('#pes-cargo'), P.por_cargo.slice(0, 10).map(function (x) { return [x[0].toLowerCase().replace(/^./, function (c) { return c.toUpperCase(); }), x[1]]; }));
    }

    // Fornecedores e contratos (portal, 2025 em diante)
    var anosP = IDX ? IDX.anos.filter(function (a) { return a.empenhado > 0; }).map(function (a) { return a.ano; }) : [];
    if (!anosP.length) return;
    var ultimoP = anosP[anosP.length - 1];
    j('dados/saae-' + ultimoP + '.json').then(function (d) {
      $('#forn-ano').textContent = ultimoP;
      $('#tab-forn-saae').innerHTML = d.gastos.fornecedores.slice(0, 15).map(function (f) {
        return '<tr><td>' + esc(f.nome) + (f.principal ? '<br><small>' + esc(f.principal) + '</small>' : '') + '</td><td class="r">' + mil(f.empenhado) + '</td><td class="r ' + (f.sem_licitacao > f.empenhado * 0.5 && f.empenhado > 3e5 ? 'cel-atencao' : '') + '">' + (f.sem_licitacao > 1e3 ? mil(f.sem_licitacao) : '—') + '</td></tr>';
      }).join('');
    });
    var sc = $('#sel-contr-saae');
    sc.innerHTML = anosP.slice().reverse().map(function (a) { return '<option>' + a + '</option>'; }).join('');
    function contratos() {
      j('dados/saae-' + sc.value + '.json').then(function (d) {
        $('#lista-contr-saae').innerHTML = d.contratos.slice().sort(function (a, b) { return b.valor_total - a.valor_total; }).map(function (c) {
          return '<a class="pub' + (c.sem_licitacao && c.valor_total > 3e5 ? ' pub-dest' : '') + '" href="' + esc(c.pdf || '#') + '" rel="noopener"><span class="pub-meta">' + esc(c.numero) + ' · ' + esc(c.modalidade) + (c.sem_licitacao ? ' · sem licitação' : '') + '</span><strong>' + esc(c.contratado) + ' · ' + mil(c.valor_total) + '</strong><span class="pub-res">' + esc(c.objeto) + ' Vigência: ' + dt(c.inicio) + ' a ' + dt(c.fim) + (c.ajustes && c.ajustes.length ? ' · ' + c.ajustes.length + ' aditivo(s)' : '') + '</span></a>';
        }).join('');
      });
    }
    sc.addEventListener('change', contratos); contratos();
  });
})();
