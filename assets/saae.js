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
    j('dados/saae-anos.json').catch(function () { return null; }), j('dados/saae-divida.json').catch(function () { return { anos: [] }; })]).then(function (R) {
    var H = R[0], O = R[1], P = R[2], IDX = R[3], DIV = {}; R[4].anos.forEach(function (x) { DIV[x.ano] = x; });
    var cur = H[H.length - 1];
    var pagoObras = O.reduce(function (s, o) { return s + o.partes.reduce(function (t, p) { return t + (p.pago_total || 0); }, 0); }, 0);

    // Obras: por obra, barra do que já foi pago por contrato, barra feito/falta e um card por contrato
    var CORES = ['#D4A72C', '#3E7CC4', '#237A16', '#8C6D1F'];
    $('#obras-ate').textContent = mesAno(cur.ano + '-' + String(cur.ate_mes).padStart(2, '0') + '-01');
    function cardParte(p, cor) {
      var cs = p.contratos, c = cs.slice().sort(function (a, b) { return a.fim < b.fim ? 1 : -1; })[0];
      var ini = cs.reduce(function (s, k) { return s + (k.valor_inicial || 0); }, 0), tot = cs.reduce(function (s, k) { return s + (k.valor || 0); }, 0);
      var adit = cs.reduce(function (s, k) { return s + k.aditivos; }, 0), pago = p.pago_total || 0;
      var vencido = cs.every(function (k) { return k.fim < hoje; }), alertas = [];
      if (vencido) alertas.push((p.encerrado ? 'Encerrado sem a obra pronta. ' : '') + 'Prazo terminou em ' + dt(c.fim) + (cs.some(function (k) { return k.situacao_portal === 'Em andamento'; }) ? ', mas o portal ainda mostra "em andamento"' : ''));
      if (!p.encerrado && p.ultimo_pagamento && +p.ultimo_pagamento.slice(0, 4) < cur.ano) alertas.push('Nenhum pagamento em ' + cur.ano + (cur.ate_mes < 12 ? ' (dados até ' + MESES[cur.ate_mes - 1] + ')' : '') + '; o último foi em ' + dt(p.ultimo_pagamento));
      if (p.encerrado && p.ultimo_pagamento) alertas.push('Último pagamento em ' + dt(p.ultimo_pagamento));
      if (tot > ini * 1.1) alertas.push('Valor subiu ' + Math.round(100 * (tot / ini - 1)) + '% com aditivos');
      var anoMin = Math.min.apply(null, cs.map(function (k) { return +k.assinatura.slice(0, 4); }));
      var porAno = p.pago_por_ano || {}, maxA = Math.max.apply(null, Object.values(porAno).concat([1])), anos = [];
      for (var a = anoMin; a <= cur.ano; a++) anos.push(a);
      var mini = '<div class="mini-anos">' + anos.map(function (a) { var v = porAno[a] || 0; return '<span title="' + a + ': ' + mil(v) + '"><i style="background:' + cor + ';height:' + Math.max(v ? 3 : 0, 46 * v / maxA).toFixed(0) + 'px"></i><small>' + String(a).slice(2) + '</small></span>'; }).join('') + '</div>';
      return '<article class="obra' + (alertas.length > 1 || vencido ? ' obra-alerta' : '') + '" style="border-top:6px solid ' + cor + '"><p class="pub-meta">' + esc(p.fase) + '</p><h3>' + esc(p.rotulo) + '</h3>' +
        (alertas.length ? '<ul class="obra-alertas">' + alertas.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
        '<dl class="obra-num"><div><dt>Contratado</dt><dd>' + mi(tot) + (tot > ini * 1.01 ? '<small>era ' + mi(ini) + '</small>' : '') + '</dd></div>' +
        '<div><dt>Pago</dt><dd>' + mi(pago) + '<small>' + Math.round(100 * pago / tot) + '% do contratado</small></dd></div>' +
        '<div><dt>Alterações</dt><dd>' + adit + ' aditivo' + (adit === 1 ? '' : 's') + '</dd></div>' +
        '<div><dt>Prazo</dt><dd>' + dt(c.fim) + '</dd></div></dl>' +
        '<p class="nota-mini">Pago por ano:</p>' + mini +
        '<p class="nota-mini">' + cs.map(function (k) { return (k.pdf ? '<a href="' + esc(k.pdf) + '" rel="noopener">' : '') + 'Contrato ' + esc(k.numero) + (k.pdf ? '</a>' : '') + ' · ' + esc(k.contratado) + ' · assinado em ' + dt(k.assinatura); }).join('<br>') + '</p></article>';
    }
    $('#lista-obras').innerHTML = O.map(function (o) {
      var pagoTot = o.partes.reduce(function (s, p) { return s + (p.pago_total || 0); }, 0);
      // custo previsto = o que já foi pago nos contratos encerrados + valor dos contratos em vigor
      var previsto = o.partes.reduce(function (s, p) { return s + (p.encerrado ? (p.pago_total || 0) : p.contratos.reduce(function (t, k) { return t + k.valor; }, 0)); }, 0);
      var feito = Math.min(1, pagoTot / previsto);
      var saldo = function (p) { return p.encerrado ? 0 : Math.max(0, p.contratos.reduce(function (t, k) { return t + k.valor; }, 0) - (p.pago_total || 0)); };
      var saldoTot = o.partes.reduce(function (s, p) { return s + saldo(p); }, 0), escala = pagoTot + saldoTot;
      var seg = o.partes.map(function (p, i) {
        var v = p.pago_total || 0, r = saldo(p), h = '';
        if (v) h += '<span class="seg" style="width:' + (100 * v / escala).toFixed(2) + '%;background:' + CORES[i] + '" title="' + esc(p.rotulo) + ': ' + mi(v) + ' pagos"></span>';
        if (r) h += '<span class="seg seg-saldo" style="width:' + (100 * r / escala).toFixed(2) + '%;--c:' + CORES[i] + '" title="' + esc(p.rotulo) + ': ' + mi(r) + ' ainda a pagar pelo contrato"></span>';
        return h;
      }).join('');
      var leg = o.partes.map(function (p, i) { var r = saldo(p); return '<span class="lc-item"><span class="lq" style="background:' + CORES[i] + '"></span>' + esc(p.rotulo) + ' (' + esc(p.fase) + '): <b>' + mi(p.pago_total || 0) + '</b> pagos' + (r ? ' · ' + mi(r) + ' a pagar' : p.encerrado ? ' · encerrado' : '') + '</span>'; }).join('');
      return '<div class="obra-bloco"><h3 class="obra-titulo">' + esc(o.nome) + '</h3><p class="sub">' + esc(o.resumo) + '</p>' +
        '<div class="obra-barra-bloco"><p class="obra-rot">Quanto já foi gasto: <b>' + mi(pagoTot) + '</b> em ' + o.partes.length + ' contratações' + (saldoTot ? ' · ainda disponível nos contratos em vigor: <b>' + mi(saldoTot) + '</b>' : '') + '</p><div class="barra-seg">' + seg + '</div><div class="leg-obra">' + leg + '</div>' + (saldoTot ? '<p class="nota-mini">Parte cheia: já pago. Parte listrada: valor do contrato que ainda pode ser pago.</p>' : '') + '</div>' +
        '<div class="obra-barra-bloco"><p class="obra-rot">Execução financeira: <b>' + Math.round(100 * feito) + '% pago</b>, falta ' + Math.round(100 * (1 - feito)) + '%</p><div class="barra-seg"><span class="seg" style="width:' + (100 * feito).toFixed(1) + '%;background:#3E7CC4"></span><span class="seg" style="width:' + (100 * (1 - feito)).toFixed(1) + '%;background:#d9534f"></span></div>' +
        '<p class="nota-mini">Pago em relação ao custo previsto da obra (o que foi pago nos contratos encerrados mais o valor dos contratos em vigor). Não é a medição da obra no local: o portal não publica o percentual físico executado.</p></div>' +
        '<div class="obras-lista">' + o.partes.map(function (p, i) { return cardParte(p, CORES[i]); }).join('') + '</div></div>';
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
    var pts = H.map(function (a, i) { return DIV[a.ano] ? [pl + i * gw + gw / 2, y(DIV[a.ano].valor), a.ano, DIV[a.ano].valor] : null; }).filter(Boolean);
    if (pts.length) {
      s += '<polyline points="' + pts.map(function (p) { return p[0] + ',' + p[1]; }).join(' ') + '" fill="none" stroke="#f47230" stroke-width="2.5"/>';
      pts.forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="5" fill="#f47230" stroke="#fff" stroke-width="2"><title>' + p[2] + ': dívida de curto prazo ' + mi(p[3]) + '</title></circle>'; });
      var lp = pts[pts.length - 1]; s += '<text x="' + (lp[0] + 8) + '" y="' + (lp[1] - 8) + '" font-size="13" font-weight="700" fill="#b4531d" stroke="#fff" stroke-width="4" paint-order="stroke">' + mi(lp[3]) + '</text>';
    }
    $('#graf-saae').innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" width="100%" role="img" aria-label="Arrecadado e gasto pelo SAAE por ano. Valores na tabela abaixo.">' + s + '</svg>' +
      (cur.ate_mes < 12 ? '<p class="nota-mini">* ' + cur.ano + ': até ' + MESES[cur.ate_mes - 1] + '.</p>' : '');
    $('#tab-saae-anos').innerHTML = H.slice().reverse().map(function (a) {
      var r = (a.arrecadado || 0) - a.gasto, fechado = a.ate_mes === 12;
      return '<tr><td><b>' + a.ano + '</b>' + (fechado ? '' : '<br><small>até ' + MESES[a.ate_mes - 1] + '</small>') + '</td><td class="r">' + (a.arrecadado ? mi(a.arrecadado) : '—') + '</td><td class="r">' + mi(a.gasto) + '</td><td class="r">' + (DIV[a.ano] ? '<a href="' + DIV[a.ano].pdf + '" rel="noopener">' + mi(DIV[a.ano].valor) + '</a>' : '—') + '</td><td class="r ' + (a.arrecadado && r < 0 ? 'cel-alerta' : '') + '">' + (a.arrecadado ? (r < 0 ? '−' : '+') + mi(Math.abs(r)) : '—') + '</td></tr>';
    }).join('');

    // Seletor de ano (topo): vale para resumo, destino, funcionários, fornecedores e contratos
    var sel = $('#sel-ano');
    sel.innerHTML = H.slice().reverse().map(function (a) { return '<option value="' + a.ano + '">' + a.ano + '</option>'; }).join('');
    var pedido = +(new URLSearchParams(location.search).get('ano') || cur.ano);
    sel.value = H.some(function (a) { return a.ano === pedido; }) ? pedido : cur.ano;
    var COR = { 'Obras': '#C2560C', 'Coleta e destinação do lixo': '#8C6D1F' };
    var anosP = IDX ? IDX.anos.filter(function (a) { return a.empenhado > 0; }).map(function (a) { return a.ano; }) : [];
    var ANTIGOS = null;
    function antigos() { return ANTIGOS ? Promise.resolve(ANTIGOS) : j('dados/saae-contratos-antigos.json').then(function (d) { ANTIGOS = d; return d; }).catch(function () { return {}; }); }

    function render() {
      var ano = +sel.value, a = H.filter(function (x) { return x.ano === ano; })[0], parcial = a.ate_mes < 12;
      var ateTxt = parcial ? ' (até ' + MESES[a.ate_mes - 1] + ')' : '';
      $('#h1-ano').textContent = ano;
      $('#hero-nota').textContent = parcial ? 'Ano em andamento: dados até ' + MESES[a.ate_mes - 1] + ' de ' + ano + '.' : '';
      history.replaceState(null, '', ano === cur.ano ? location.pathname : '?ano=' + ano);
      ['res-ano', 'onde-ano', 'forn-ano', 'contr-ano'].forEach(function (id) { $('#' + id).textContent = ano + (parcial ? ' até ' + MESES[a.ate_mes - 1] : ''); });

      // Resumo
      var res = (a.arrecadado || 0) - a.gasto;
      var obrasAno = O.reduce(function (s, o) { return s + o.partes.reduce(function (t, p) { return t + ((p.pago_por_ano || {})[ano] || 0); }, 0); }, 0);
      var pesAno = P ? P.serie.filter(function (x) { return x.mes.slice(0, 4) === String(ano); }).pop() : null;
      $('#kpis-padrao').innerHTML =
        '<div class="kpi"><b>' + (a.arrecadado ? mi(a.arrecadado) : '—') + '</b><span>arrecadado' + ateTxt + '</span><small>contas de água, esgoto e lixo e outras receitas</small></div>' +
        '<div class="kpi"><b>' + mi(a.gasto) + '</b><span>gasto' + ateTxt + '</span><small>valor empenhado no ano</small></div>' +
        '<div class="kpi ' + (!a.arrecadado ? '' : res < 0 ? 'kpi-saldo-neg' : 'kpi-saldo-pos') + '"><b>' + (!a.arrecadado ? '—' : (res < 0 ? '−' : '+') + mi(Math.abs(res))) + '</b><span>saldo</span><small>' + (!a.arrecadado ? 'sem dados de arrecadação' : res < 0 ? 'gastou mais do que arrecadou' : 'arrecadou mais do que gastou') + '</small></div>';
      $('#kpis-saae').innerHTML =
        '<div class="kpi"><b>' + mi(obrasAno) + '</b><span>pagos nas obras de esgoto' + ateTxt + '</span><small>' + mi(pagoObras) + ' desde 2021 · veja as obras abaixo</small></div>' +
        (pesAno ? '<div class="kpi"><b>' + pesAno.total + '</b><span>funcionários</span><small>em ' + mesAno(pesAno.mes + '-01') + '</small></div>' : '');

      // Para onde vai
      barras($('#barras-destino'), Object.keys(a.grupos).filter(function (k) { return a.grupos[k] > 1e3; }).map(function (k) {
        return [k, a.grupos[k], COR[k], mil(a.grupos[k]) + ' · ' + Math.round(100 * a.grupos[k] / a.gasto) + '%'];
      }));

      // Fornecedores: portal (2025 em diante) ou arquivos do TCE (anos anteriores)
      var linhaF = function (f) {
        return '<tr><td>' + esc(f.nome) + (f.principal ? '<br><small>' + esc(f.principal) + '</small>' : '') + '</td><td class="r">' + mil(f.empenhado) + '</td><td class="r ' + (f.sem_licitacao > f.empenhado * 0.5 && f.empenhado > 3e5 ? 'cel-atencao' : '') + '">' + (f.sem_licitacao > 1e3 ? mil(f.sem_licitacao) : '—') + '</td></tr>';
      };
      if (anosP.indexOf(ano) >= 0) {
        j('dados/saae-' + ano + '.json').then(function (d) {
          $('#tab-forn-saae').innerHTML = d.gastos.fornecedores.slice(0, 15).map(linhaF).join('');
          $('#forn-nota').textContent = 'Fonte: Portal da Transparência (entidade SAAE).';
          setContr(d.contratos);
        });
      } else {
        $('#tab-forn-saae').innerHTML = (a.fornecedores || []).map(linhaF).join('');
        $('#forn-nota').textContent = 'Fonte: arquivos que o município entrega ao TCE-SP. O SAAE só passou a publicar no Portal da Transparência em 2025.';
        antigos().then(function (d) {
          var cs = d[String(ano)] || [];
          setContr(cs);
        });
      }

      // Funcionários (portal, a partir de 2025)
      if (P && pesAno) {
        $('#pessoas').hidden = false;
        $('#pes-mes').textContent = mesAno(P.competencia + '-01');
      } else if (P) { $('#pessoas').hidden = true; }
    }
    // Contratos: mesmo formato da página da Prefeitura
    var PORTAL = 'https://pmcruzeiro.geosiap.net.br/portal-transparencia';
    var brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    var CONTR = [], mostrandoC = 12;
    function semAcento(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
    function setContr(lista) {
      CONTR = lista || []; mostrandoC = 12; topContratos(CONTR, $('#top-contr'));
      var secs = Array.from(new Set(CONTR.map(function (c) { return c.secretaria; }))).filter(Boolean).sort();
      $('#filtro-sec').innerHTML = '<option value="">Todos</option>' + secs.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('');
      desenharContr();
    }
    function desenharContr() {
      var q = semAcento($('#busca-contr').value).trim(), mod = $('#filtro-mod').value, sec = $('#filtro-sec').value;
      var lista = CONTR.filter(function (c) {
        if (mod === 'sem' && c.sem_licitacao !== true) return false;
        if (mod === 'com' && c.sem_licitacao !== false) return false;
        if (sec && c.secretaria !== sec) return false;
        if (q && semAcento([c.contratado, c.objeto, c.numero, c.cnpj].join(' ')).indexOf(q) < 0) return false;
        return true;
      }).sort(function (a, b) { return (b.assinatura || '') < (a.assinatura || '') ? -1 : 1; });
      var soma = lista.reduce(function (a, c) { return a + (c.valor_total || 0); }, 0);
      $('#contagem-contr').textContent = CONTR.length ? lista.length + (lista.length === 1 ? ' contrato' : ' contratos') + ' · ' + brl2.format(soma) : '';
      var btnC = $('#mais-contr'); btnC.hidden = mostrandoC >= lista.length;
      btnC.textContent = 'Ver mais contratos (' + (lista.length - mostrandoC) + ' restantes)';
      $('#lista-contr').innerHTML = lista.slice(0, mostrandoC).map(function (c) {
        var aj = c.ajustes || [], aditivos = aj.length, mudou = Math.abs(c.valor_total - c.valor_inicial) > 0.5;
        var selos = (c.sem_licitacao === true ? '<span class="selo selo-sem">Sem licitação</span>' : c.sem_licitacao === false ? '<span class="selo">Com licitação</span>' : '<span class="selo selo-neutro">Modalidade não informada</span>') +
          (aditivos ? '<span class="selo selo-neutro">' + aditivos + (aditivos === 1 ? ' aditivo' : ' aditivos') + '</span>' : '') +
          (c.situacao && c.situacao !== 'Em andamento' ? '<span class="selo selo-neutro">' + esc(c.situacao) + '</span>' : '');
        var ajh = aditivos ? '<h4>Aditivos e ajustes</h4><ul class="ajustes">' + aj.map(function (a) {
          return '<li><b>' + esc(a.tipo || 'Ajuste') + (a.numero ? ' nº ' + esc(a.numero) : '') + '</b> · ' + dt(a.data) + (a.valor ? ' · ' + brl2.format(a.valor) : '') + (a.movimento ? ' · ' + esc(a.movimento) : '') + (a.objeto && a.objeto !== a.movimento ? '<br><span>' + esc(a.objeto) + '</span>' : '') + '</li>';
        }).join('') + '</ul>' : '';
        var obj = c.objeto || '';
        return '<details class="contrato"><summary>' +
          '<div class="c-topo"><span class="c-num">Contrato ' + esc(c.numero) + '</span>' + selos + '</div>' +
          '<div class="c-linha"><div class="c-quem"><strong>' + esc(c.contratado) + '</strong><span>' + esc(obj.length > 150 ? obj.slice(0, 150) + '…' : obj) + '</span></div>' +
          '<div class="c-valor"><b>' + brl2.format(c.valor_total) + '</b>' + (mudou ? '<small>inicial ' + brl2.format(c.valor_inicial) + '</small>' : '') + '</div></div>' +
          '</summary><div class="c-corpo"><p>' + esc(obj) + '</p>' +
          '<dl><dt>Contratado</dt><dd>' + esc(c.contratado) + (c.cnpj ? ' · CNPJ ' + esc(c.cnpj) : ' · pessoa física') + '</dd>' +
          '<dt>Setor</dt><dd>' + esc(c.secretaria || '—') + '</dd>' +
          '<dt>Modalidade</dt><dd>' + esc(c.modalidade || '—') + '</dd>' +
          '<dt>Processo</dt><dd>' + esc(c.processo || '—') + '</dd>' +
          '<dt>Assinatura</dt><dd>' + dt(c.assinatura) + '</dd>' +
          '<dt>Vigência</dt><dd>' + dt(c.inicio) + ' a ' + dt(c.fim) + '</dd>' +
          '<dt>Situação</dt><dd>' + esc(c.situacao || '—') + '</dd>' +
          '<dt>Valor</dt><dd>inicial ' + brl2.format(c.valor_inicial) + ' · atual ' + brl2.format(c.valor_total) + '</dd></dl>' + ajh +
          '<p class="c-links">' + (c.pdf ? '<a href="' + esc(c.pdf) + '" rel="noopener">Abrir o contrato assinado (PDF) →</a>' : '') +
          '<a href="' + PORTAL + '/licitacoes/contratos" rel="noopener">Ver no Portal da Transparência →</a></p></div></details>';
      }).join('') || '<p>' + (CONTR.length ? 'Nenhum contrato com esses filtros.' : 'O portal não traz contratos do SAAE assinados neste ano.') + '</p>';
    }
    ['#busca-contr', '#filtro-mod', '#filtro-sec'].forEach(function (s) { $(s).addEventListener('input', function () { mostrandoC = 12; desenharContr(); }); });
    $('#mais-contr').addEventListener('click', function () { mostrandoC += 20; desenharContr(); });

    // Funcionários: retrato mais recente (o portal não guarda o detalhe de meses antigos)
    if (P) {
      var com = (P.por_tipo.filter(function (x) { return /comiss/.test(x[0]); })[0] || [0, 0])[1];
      var chef = (P.por_tipo.filter(function (x) { return /Chefias/.test(x[0]); })[0] || [0, 0])[1];
      $('#kpis-pes').innerHTML = '<div class="kpi"><b>' + P.total + '</b><span>funcionários ativos</span><small>sem contar os estagiários (<a href="#estagiarios">ver abaixo</a>)</small></div>' +
        '<div class="kpi"><b>' + com + '</b><span>cargos em comissão</span><small>assessores, diretores, procurador e controlador</small></div>' +
        '<div class="kpi"><b>' + chef + '</b><span>chefias de seção e encarregados</span></div>';
      barras($('#pes-local'), P.por_local.map(function (x) { return [x[0], x[1]]; }));
      barras($('#pes-cargo'), P.por_cargo.slice(0, 10).map(function (x) { return [x[0].toLowerCase().replace(/^./, function (c) { return c.toUpperCase(); }), x[1]]; }));
    }
    sel.addEventListener('change', render); render();
  });
})();
