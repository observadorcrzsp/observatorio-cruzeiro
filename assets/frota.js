/* Frota: gastos por órgão e ano (TCE) e veículos do patrimônio da Prefeitura (portal). */
(function () {
  function $(s) { return document.querySelector(s); }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sem(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function brl(v) { return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function curto(v) { if (!v) return '—'; return v >= 1e6 ? 'R$ ' + (v / 1e6).toFixed(2).replace('.', ',') + ' mi' : v >= 1e3 ? 'R$ ' + Math.round(v / 1e3) + ' mil' : brl(v); }
  var MES = ['', 'jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var COR = { combustivel: '#C2560C', locacao: '#1F6FB2', pecas: '#6B8E23', manutencao: '#8A5A9E', compra: '#7A7A7A' };
  var D, ORG = 'prefeitura';

  fetch('dados/frota.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    D = d;
    var anos = Object.keys(d.gastos).sort().reverse();
    $('#fr-ano').innerHTML = anos.map(function (a) { return '<option>' + a + '</option>'; }).join('');
    $('#fr-ano').value = anos.filter(function (a) { return d.gastos[a].ate_mes === 12; })[0] || anos[0];
    $('#fr-ano').addEventListener('change', gastos);
    document.querySelectorAll('#abas-org button').forEach(function (b) {
      b.addEventListener('click', function () {
        ORG = b.getAttribute('data-org');
        document.querySelectorAll('#abas-org button').forEach(function (x) { x.setAttribute('aria-selected', x === b); });
        gastos();
      });
    });
    gastos();
    combustivel();
    ambulancias();
    veiculos();
  });

  function totAno(a, org) {
    var o = (D.gastos[a].orgaos || {})[org] || {};
    return D.categorias.reduce(function (s, c) { return s + (o[c[0]] || 0); }, 0);
  }

  function gastos() {
    var anos = Object.keys(D.gastos).sort();
    var cheio = anos.filter(function (a) { return D.gastos[a].ate_mes === 12; });
    var ult = cheio[cheio.length - 1], ant = cheio[cheio.length - 2], prim = cheio[0];
    var o = D.gastos[ult].orgaos[ORG] || {};
    var k = '<div class="kpi kpi-atencao"><b>' + curto(totAno(ult, ORG)) + '</b><span>gastos com a frota em ' + ult + '</span><small>' + (ant ? 'em ' + ant + ': ' + curto(totAno(ant, ORG)) : '') + '</small></div>';
    D.categorias.slice(0, 3).forEach(function (c) {
      k += '<div class="kpi"><b>' + curto(o[c[0]] || 0) + '</b><span>' + c[1].toLowerCase() + ' em ' + ult + '</span><small>em ' + prim + ': ' + curto((D.gastos[prim].orgaos[ORG] || {})[c[0]] || 0) + '</small></div>';
    });
    $('#fr-kpis').innerHTML = k;

    // tabela ano a ano + barra do total
    var mx = Math.max.apply(null, anos.map(function (a) { return totAno(a, ORG); })) || 1;
    var h = '<div class="tabela-box"><table class="tabela"><thead><tr><th>Ano</th>' + D.categorias.map(function (c) { return '<th class="r"><span class="leg-q" style="background:' + COR[c[0]] + '"></span>' + c[1] + '</th>'; }).join('') + '<th class="r">Total</th><th style="width:22%"></th></tr></thead><tbody>';
    anos.slice().reverse().forEach(function (a) {
      var g = D.gastos[a], oo = g.orgaos[ORG] || {}, t = totAno(a, ORG);
      var barra = D.categorias.map(function (c) { var v = oo[c[0]] || 0; return v ? '<i style="width:' + (v / mx * 100).toFixed(2) + '%;background:' + COR[c[0]] + '" title="' + c[1] + ': ' + brl(v) + '"></i>' : ''; }).join('');
      h += '<tr><td><b>' + a + '</b>' + (g.ate_mes < 12 ? '<br><small>até ' + MES[g.ate_mes] + '</small>' : '') + '</td>' + D.categorias.map(function (c) { return '<td class="r">' + curto(oo[c[0]] || 0) + '</td>'; }).join('') + '<td class="r"><b>' + curto(t) + '</b></td><td><div class="fr-barra">' + barra + '</div></td></tr>';
    });
    $('#fr-anos').innerHTML = h + '</tbody></table></div><p class="nota-fonte">Valores pagos, sem correção pela inflação.</p>';

    // fornecedores do ano escolhido
    var a = $('#fr-ano').value, gF = D.gastos[a].fornecedores || {};
    $('#fr-ano-sel').textContent = a;
    $('#fr-forn').innerHTML = '<div class="fr-forn">' + D.categorias.map(function (c) {
      var l = gF[ORG + '|' + c[0]] || [];
      if (!l.length) return '';
      return '<div><h4><span class="leg-q" style="background:' + COR[c[0]] + '"></span>' + c[1] + '</h4><ol>' + l.map(function (f) { return '<li><span>' + esc(f[0]) + '</span><b>' + curto(f[1]) + '</b></li>'; }).join('') + '</ol></div>';
    }).join('') + '</div>';
  }

  // período de campanha (Lei 9.504/97, art. 36: propaganda a partir de 16/08; em 2020, adiada para 27/09 pela EC 107)
  var CAMP = { 2018: [8, 10], 2020: [9, 11], 2022: [8, 10], 2024: [8, 10], 2026: [8, 10] };
  var ELEI = { 2018: 'eleição geral (7/out)', 2020: 'eleição municipal (15/nov)', 2022: 'eleição geral (2/out)', 2024: 'eleição municipal (6/out)', 2026: 'eleição geral (4/out)' };
  function camp(a, m) { var c = CAMP[a]; return c && m >= c[0] && m <= c[1]; }
  function combustivel() {
    var anos = Object.keys(D.gastos).sort().filter(function (a) { return D.gastos[a].combustivel_mensal && D.gastos[a].combustivel_mensal.prefeitura; });
    var pts = [];
    anos.forEach(function (a) {
      var g = D.gastos[a], m = g.combustivel_mensal.prefeitura;
      for (var i = 0; i < (g.ate_mes || 12); i++) pts.push({ a: +a, m: i + 1, v: m[i] || 0 });
    });
    var W = 1000, H = 260, pl = 54, pb = 28, pt = 18, n = pts.length;
    var mx = Math.max.apply(null, pts.map(function (p) { return p.v; }));
    var top = Math.ceil(mx / 50000) * 50000, bw = (W - pl - 8) / n;
    var x = function (i) { return pl + i * bw; }, y = function (v) { return pt + (H - pt - pb) * (1 - v / top); };
    var g = '';
    pts.forEach(function (p, i) { if (camp(p.a, p.m)) g += '<rect x="' + x(i) + '" y="' + pt + '" width="' + bw + '" height="' + (H - pt - pb) + '" fill="#FBE3CF"/>'; });
    for (var v = 0; v <= top; v += 50000) g += '<line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E2DED9"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="12" fill="#6B6660">' + (v / 1000) + ' mil</text>';
    pts.forEach(function (p, i) {
      if (p.m === 1) g += '<line x1="' + x(i) + '" x2="' + x(i) + '" y1="' + pt + '" y2="' + (H - pb) + '" stroke="#D6D1CB" stroke-dasharray="2 3"/><text x="' + (x(i) + 3) + '" y="' + (H - 8) + '" font-size="12" fill="#6B6660">' + p.a + '</text>';
      g += '<rect x="' + (x(i) + 1) + '" y="' + y(p.v) + '" width="' + Math.max(bw - 2, 1) + '" height="' + (H - pb - y(p.v)) + '" rx="1.5" fill="' + (camp(p.a, p.m) ? '#C2560C' : '#9A938C') + '"><title>' + MES[p.m] + '/' + p.a + ': ' + brl(p.v) + (camp(p.a, p.m) ? ' — campanha eleitoral' : '') + '</title></rect>';
    });
    $('#fr-linha').innerHTML = '<div class="graf-com"><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Gasto mensal com combustível da Prefeitura, 2017 a 2026">' + g + '</svg></div>' +
      '<p class="leg-linha"><span class="leg-q" style="background:#C2560C"></span>meses de campanha eleitoral <span class="leg-q" style="background:#9A938C;margin-left:14px"></span>demais meses</p>';
    // seletor de ano
    var sel = $('#fr-cano');
    sel.innerHTML = anos.slice().reverse().map(function (a) { return '<option value="' + a + '">' + a + (ELEI[a] ? ' — ' + ELEI[a] : '') + '</option>'; }).join('');
    sel.addEventListener('change', meses);
    meses();
    // ranking dos postos
    var t = {};
    anos.forEach(function (a) { (D.gastos[a].postos.prefeitura || []).forEach(function (f) { t[f[0]] = (t[f[0]] || 0) + f[1]; }); });
    var R = Object.keys(t).map(function (k) { return [k, t[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var tot = R.reduce(function (s, r) { return s + r[1]; }, 0);
    $('#fr-postos').innerHTML = '<div class="tabela-box"><table class="tabela"><thead><tr><th>#</th><th>Estabelecimento</th><th class="r">Pago ' + anos[0] + '–' + anos[anos.length - 1] + '</th><th class="r">% do total</th></tr></thead><tbody>' +
      R.slice(0, 10).map(function (r, i) { return '<tr><td>' + (i + 1) + 'º</td><td>' + esc(r[0]) + '</td><td class="r">' + brl(r[1]) + '</td><td class="r">' + (r[1] / tot * 100).toFixed(1).replace('.', ',') + '%</td></tr>'; }).join('') +
      '<tr><td></td><td><b>Total pago com combustível</b></td><td class="r"><b>' + brl(tot) + '</b></td><td></td></tr></tbody></table></div>';
    $('#fr-nota-comb').innerHTML = 'Mês a mês: valor <b>liquidado</b> (quando a Prefeitura reconhece que recebeu o combustível), que fica mais perto do consumo do que a data do pagamento. Ranking: valor pago. Fonte: despesas da Prefeitura entregues ao TCE-SP, elemento "combustíveis e lubrificantes automotivos". Período de campanha: a propaganda eleitoral começa em 16 de agosto (Lei 9.504/1997, art. 36); em 2020 começou em 27 de setembro, com a eleição adiada para novembro (Emenda Constitucional 107/2020).';
  }
  function meses() {
    var a = $('#fr-cano').value, g = D.gastos[a], m = g.combustivel_mensal.prefeitura, ate = g.ate_mes || 12;
    var outros = Object.keys(D.gastos).filter(function (k) { return k !== a && !ELEI[k] && D.gastos[k].combustivel_mensal && D.gastos[k].combustivel_mensal.prefeitura && D.gastos[k].ate_mes === 12; });
    var media = [];
    for (var i = 0; i < 12; i++) media.push(outros.length ? outros.reduce(function (s, k) { return s + (D.gastos[k].combustivel_mensal.prefeitura[i] || 0); }, 0) / outros.length : 0);
    var mx = Math.max.apply(null, m.concat(media)) || 1;
    var h = '<div class="fr-meses">';
    for (i = 0; i < 12; i++) {
      var v = i < ate ? m[i] : null, c = camp(+a, i + 1);
      h += '<div class="fm' + (c ? ' fm-camp' : '') + '"><div class="fm-col"><i class="fm-med" style="bottom:' + (media[i] / mx * 100).toFixed(1) + '%" title="Média dos anos sem eleição: ' + brl(media[i]) + '"></i>' + (v != null ? '<b style="height:' + (v / mx * 100).toFixed(1) + '%" title="' + MES[i + 1] + '/' + a + ': ' + brl(v) + '"></b>' : '') + '</div><span class="fm-v">' + (v != null ? curto(v) : '—') + '</span><span class="fm-m">' + MES[i + 1] + '</span></div>';
    }
    var tot = m.slice(0, ate).reduce(function (s, x) { return s + x; }, 0);
    h += '</div><p class="leg-linha"><span class="leg-q" style="background:#C2560C"></span>meses de campanha <span class="leg-q" style="background:#9A938C;margin-left:14px"></span>demais meses <span class="fm-leg-med"></span>média do mesmo mês nos anos sem eleição (' + outros.sort().join(', ') + ')</p>' +
      '<p class="nota-fonte">Total de ' + a + (ate < 12 ? ' (até ' + MES[ate] + ')' : '') + ': <b>' + brl(tot) + '</b>.</p>';
    $('#fr-meses').innerHTML = h;
  }

  function ambulancias() {
    var V = D.veiculos.filter(function (v) { return v.ambulancia; });
    var rem = [];
    Object.keys(D.gastos).sort().forEach(function (a) {
      (D.gastos[a].fornecedores['prefeitura|locacao'] || []).forEach(function (f) { if (/REMO[CÇ]/i.test(f[0])) rem.push([a, f[0], f[1]]); });
    });
    var h = '<p>No patrimônio da Prefeitura há <b>' + V.length + ' ambulâncias</b> registradas' + (V.length ? ', todas cadastradas na data de implantação do sistema (20/07/2009), sem valor de compra' : '') + ':</p>';
    h += '<ul class="lista-caixa">' + V.map(function (v) { return '<li><b>' + esc(v.descricao) + '</b>' + (v.placa ? ' · placa ' + esc(v.placa) : '') + ' · ' + esc(v.local) + (v.baixado_em ? ' · <span class="cel-alerta">baixada em ' + esc(v.baixado_em) + '</span>' : '') + '</li>'; }).join('') + '</ul>';
    h += '<div class="explica"><b>E as ambulâncias do SAMU?</b> Elas não aparecem no patrimônio da Prefeitura publicado no portal. Viaturas do SAMU costumam chegar por doação do Ministério da Saúde ou ficar em nome de outro órgão (como o Fundo Municipal de Saúde ou um consórcio). Para conferir quais unidades móveis estão cadastradas em Cruzeiro, a fonte oficial é o CNES (Cadastro Nacional de Estabelecimentos de Saúde).</div>';
    if (rem.length) {
      h += '<h3 class="h3-painel">Serviço de remoção contratado</h3><p>Além das próprias, a Prefeitura paga empresa para remoção de pacientes:</p><div class="tabela-box"><table class="tabela"><thead><tr><th>Ano</th><th>Empresa</th><th class="r">Pago</th></tr></thead><tbody>' +
        rem.reverse().map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + esc(r[1]) + '</td><td class="r">' + brl(r[2]) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    $('#fr-amb').innerHTML = h;
  }

  function veiculos() {
    var V = D.veiculos;
    var tipos = {}, locais = {};
    V.forEach(function (v) { tipos[v.tipo] = 1; locais[v.local] = 1; });
    $('#fr-tipo').innerHTML += Object.keys(tipos).sort().map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
    $('#fr-local').innerHTML += Object.keys(locais).sort().map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
    var ativos = V.filter(function (v) { return !v.baixado_em; });
    var cont = {};
    ativos.forEach(function (v) { cont[v.tipo] = (cont[v.tipo] || 0) + 1; });
    $('#fr-vkpis').innerHTML = '<div class="kpi kpi-atencao"><b>' + ativos.length + '</b><span>veículos e máquinas sem baixa</span><small>' + (V.length - ativos.length) + ' já baixados</small></div>' +
      Object.keys(cont).sort(function (a, b) { return cont[b] - cont[a]; }).slice(0, 3).map(function (t) { return '<div class="kpi"><b>' + cont[t] + '</b><span>' + esc(t.toLowerCase()) + '</span></div>'; }).join('');
    ['#fr-busca', '#fr-tipo', '#fr-local', '#fr-sit'].forEach(function (s) { $(s).addEventListener('input', lista); });
    $('#fr-nota-vei').innerHTML = 'Fonte: <a href="' + esc(D.fonte_veiculos) + '" rel="noopener">Portal da Transparência de Cruzeiro, Patrimônio</a>. Os veículos com data de 20/07/2009 foram cadastrados quando o sistema de patrimônio foi implantado: a data real de compra e o valor não estão no portal. "Baixado" é o que o próprio portal marca como desincorporado. A lista mostra só o que está em nome da Prefeitura: veículos alugados, cedidos por outros órgãos ou do SAAE não entram.';
    lista();
  }

  function lista() {
    var q = sem($('#fr-busca').value).trim(), t = $('#fr-tipo').value, l = $('#fr-local').value, s = $('#fr-sit').value;
    var E = D.veiculos.filter(function (v) {
      if (t && v.tipo !== t) return false;
      if (l && v.local !== l) return false;
      if (s === 'ativos' && v.baixado_em) return false;
      if (s === 'baixados' && !v.baixado_em) return false;
      if (q && sem([v.descricao, v.placa, (v.placa || '').replace('-', ''), v.local, v.tipo].join(' ')).indexOf(q) < 0) return false;
      return true;
    });
    $('#fr-qtd').textContent = E.length + (E.length === 1 ? ' veículo' : ' veículos');
    $('#fr-lista').innerHTML = E.map(function (v) {
      return '<tr><td>' + esc(v.descricao) + (v.baixado_em ? '<br><small class="cel-alerta">baixado em ' + esc(v.baixado_em) + '</small>' : '') + (v.incorporacao && v.incorporacao !== 'Aquisição' ? '<br><small>' + esc(v.incorporacao) + '</small>' : '') + '</td><td class="nw">' + esc(v.placa || '—') + '</td><td class="nw">' + esc(v.tipo) + '</td><td>' + esc(v.local) + '</td><td class="nw">' + esc(v.aquisicao === '20/07/2009' ? '20/07/2009*' : v.aquisicao) + '</td><td class="r nw">' + (v.valor ? brl(v.valor) : '—') + '</td></tr>';
    }).join('');
  }
})();
