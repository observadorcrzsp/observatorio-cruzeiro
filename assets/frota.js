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

  // período de campanha (Lei 9.504/97, art. 36: propaganda a partir de 16/08; em 2020, a partir de 27/09, EC 107/2020)
  var CAMP = { 2018: [8, 10], 2020: [9, 11], 2022: [8, 10], 2024: [8, 10], 2026: [8, 10] };
  var ELEI = { 2018: 'eleição geral (7/out)', 2020: 'eleição municipal (15/nov)', 2022: 'eleição geral (2/out)', 2024: 'eleição municipal (6/out)', 2026: 'eleição geral (4/out)' };
  var MARCA = false, UNID = 'reais', SERIE = [];
  function camp(a, m) { var c = CAMP[a]; return MARCA && c && m >= c[0] && m <= c[1]; }
  function preco(a, m) {
    var k = a + '-' + (m < 10 ? '0' : '') + m, P = D.precos || {};
    var g = (P.gasolina || {})[k], d = (P.diesel_s10 || {})[k];
    return g && d ? (g + d) / 2 : (g || d || null);
  }
  function val(p) { if (UNID === 'reais') return p.v; var pr = preco(p.a, p.m); return pr ? p.v / pr : null; }
  function fmt(v) { if (v == null) return '—'; return UNID === 'reais' ? curto(v) : (v >= 1000 ? Math.round(v / 1000) + ' mil L' : Math.round(v) + ' L'); }
  // A nota do mês é entregue no 1º dia útil do mês seguinte: o valor liquidado no mês m é o consumo do mês m-1.
  function montaSerie() {
    var anos = Object.keys(D.gastos).sort().filter(function (a) { return D.gastos[a].combustivel_mensal && D.gastos[a].combustivel_mensal.prefeitura; });
    SERIE = [];
    anos.forEach(function (a) {
      var g = D.gastos[a], m = g.combustivel_mensal.prefeitura;
      for (var i = 0; i < (g.ate_mes || 12); i++) {
        var ca = +a, cm = i;            // mês de consumo = mês anterior ao da liquidação
        if (cm === 0) { ca -= 1; cm = 12; }
        if (ca < +anos[0]) continue;     // dez/2016 não entra
        SERIE.push({ a: ca, m: cm, v: m[i] || 0 });
      }
    });
  }
  function combustivel() {
    montaSerie();
    var ctl = '<div class="fr-ctl"><div class="abas" role="tablist" aria-label="Unidade" id="fr-unid"><button role="tab" data-u="reais" aria-selected="true">Em reais</button><button role="tab" data-u="litros" aria-selected="false">Em litros (aprox.)</button></div>' +
      '<label class="fr-chk"><input type="checkbox" id="fr-marca"> Marcar os períodos de campanha eleitoral</label></div>';
    $('#fr-linha').insertAdjacentHTML('beforebegin', ctl);
    $('#fr-marca').addEventListener('change', function () { MARCA = this.checked; linha(); meses(); });
    document.querySelectorAll('#fr-unid button').forEach(function (b) {
      b.addEventListener('click', function () {
        UNID = b.getAttribute('data-u');
        document.querySelectorAll('#fr-unid button').forEach(function (x) { x.setAttribute('aria-selected', x === b); });
        linha(); meses();
      });
    });
    var anos = {}; SERIE.forEach(function (p) { anos[p.a] = 1; });
    var sel = $('#fr-cano');
    sel.innerHTML = Object.keys(anos).sort().reverse().map(function (a) { return '<option value="' + a + '">' + a + (ELEI[a] ? ' — ' + ELEI[a] : '') + '</option>'; }).join('');
    sel.addEventListener('change', meses);
    linha(); meses();
    // ranking
    var lst = Object.keys(D.gastos).sort().filter(function (a) { return D.gastos[a].postos; });
    var t = {};
    lst.forEach(function (a) { (D.gastos[a].postos.prefeitura || []).forEach(function (f) { t[f[0]] = (t[f[0]] || 0) + f[1]; }); });
    var R = Object.keys(t).map(function (k) { return [k, t[k]]; }).sort(function (a, b) { return b[1] - a[1]; });
    var tot = R.reduce(function (s, r) { return s + r[1]; }, 0);
    $('#fr-postos').innerHTML = '<div class="tabela-box"><table class="tabela"><thead><tr><th>#</th><th>Estabelecimento</th><th class="r">Pago ' + lst[0] + '–' + lst[lst.length - 1] + '</th><th class="r">% do total</th></tr></thead><tbody>' +
      R.slice(0, 10).map(function (r, i) { return '<tr><td>' + (i + 1) + 'º</td><td>' + esc(r[0]) + '</td><td class="r">' + brl(r[1]) + '</td><td class="r">' + (r[1] / tot * 100).toFixed(1).replace('.', ',') + '%</td></tr>'; }).join('') +
      '<tr><td></td><td><b>Total pago com combustível</b></td><td class="r"><b>' + brl(tot) + '</b></td><td></td></tr></tbody></table></div>';
    $('#fr-nota-comb').innerHTML = '<b>Como ler.</b> O gráfico mostra quando a despesa foi reconhecida, não quando o veículo abasteceu. Como a nota de cada mês é entregue no primeiro dia útil do mês seguinte, cada valor aparece no mês anterior ao da liquidação. Quando a Prefeitura fica sem ata de registro de preços em vigor, os abastecimentos podem continuar e só ser reconhecidos depois que o novo contrato entra; isso produz meses quase zerados seguidos de picos. <b>Pico em um mês não indica, sozinho, uso irregular. Para saber, é preciso o registro de abastecimento por placa.</b>' +
      '<br><b>Litros (aprox.):</b> o valor do mês dividido pela média dos preços da gasolina comum e do diesel S10 no Estado de São Paulo naquele mês (' + esc((D.precos || {}).fonte || 'ANP') + '). É uma estimativa: a Prefeitura compra os dois combustíveis em proporções que não estão no portal, e o preço pago pode ser diferente da média do Estado. Serve para descontar a alta do combustível ao comparar anos.' +
      '<br>Fonte dos gastos: despesas da Prefeitura entregues ao TCE-SP, elemento "combustíveis e lubrificantes automotivos" (valor liquidado). Ranking: valor pago. Período de campanha: a propaganda eleitoral começa em 16 de agosto (Lei 9.504/1997, art. 36); em 2020, em 27 de setembro, com a eleição adiada para novembro (Emenda Constitucional 107/2020).';
  }
  function linha() {
    var pts = SERIE.map(function (p) { return { a: p.a, m: p.m, v: val(p) }; }).filter(function (p) { return p.v != null; });
    var W = 1000, H = 260, pl = 60, pb = 28, pt = 18, n = pts.length;
    var mx = Math.max.apply(null, pts.map(function (p) { return p.v; }));
    var passo = UNID === 'reais' ? 50000 : 10000, top = Math.ceil(mx / passo) * passo, bw = (W - pl - 8) / n;
    var x = function (i) { return pl + i * bw; }, y = function (v) { return pt + (H - pt - pb) * (1 - v / top); };
    var g = '';
    pts.forEach(function (p, i) { if (camp(p.a, p.m)) g += '<rect x="' + x(i) + '" y="' + pt + '" width="' + bw + '" height="' + (H - pt - pb) + '" fill="#FBE3CF"/>'; });
    for (var v = 0; v <= top; v += passo) g += '<line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E2DED9"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="12" fill="#6B6660">' + (UNID === 'reais' ? (v / 1000) + ' mil' : (v / 1000) + ' mil L') + '</text>';
    pts.forEach(function (p, i) {
      if (p.m === 1) g += '<line x1="' + x(i) + '" x2="' + x(i) + '" y1="' + pt + '" y2="' + (H - pb) + '" stroke="#D6D1CB" stroke-dasharray="2 3"/><text x="' + (x(i) + 3) + '" y="' + (H - 8) + '" font-size="12" fill="#6B6660">' + p.a + '</text>';
      g += '<rect x="' + (x(i) + 1) + '" y="' + y(p.v) + '" width="' + Math.max(bw - 2, 1) + '" height="' + (H - pb - y(p.v)) + '" rx="1.5" fill="' + (camp(p.a, p.m) ? '#C2560C' : '#8C857E') + '"><title>' + MES[p.m] + '/' + p.a + ': ' + (UNID === 'reais' ? brl(p.v) : Math.round(p.v).toLocaleString('pt-BR') + ' litros (aprox.)') + '</title></rect>';
    });
    $('#fr-linha').innerHTML = '<div class="graf-com"><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Combustível da Prefeitura por mês de consumo, ' + (UNID === 'reais' ? 'em reais' : 'em litros aproximados') + '">' + g + '</svg></div>' +
      (MARCA ? '<p class="leg-linha"><span class="leg-q" style="background:#C2560C"></span>meses de campanha eleitoral <span class="leg-q" style="background:#8C857E;margin-left:14px"></span>demais meses</p>' : '');
  }
  function meses() {
    var a = +$('#fr-cano').value;
    var doAno = {}; SERIE.forEach(function (p) { if (p.a === a) doAno[p.m] = val(p); });
    var anosSemEleicao = {}; SERIE.forEach(function (p) { if (!CAMP[p.a] && p.a !== a) anosSemEleicao[p.a] = 1; });
    var outros = Object.keys(anosSemEleicao).filter(function (k) { return SERIE.filter(function (p) { return p.a === +k; }).length === 12; });
    var media = [];
    for (var i = 1; i <= 12; i++) {
      var vs = SERIE.filter(function (p) { return outros.indexOf(String(p.a)) >= 0 && p.m === i; }).map(val).filter(function (v) { return v != null; });
      media.push(vs.length ? vs.reduce(function (s, v) { return s + v; }, 0) / vs.length : 0);
    }
    var vals = Object.keys(doAno).map(function (k) { return doAno[k] || 0; });
    var mx = Math.max.apply(null, vals.concat(media)) || 1;
    var h = '<div class="fr-meses">';
    for (i = 1; i <= 12; i++) {
      var v = doAno[i], c = camp(a, i);
      h += '<div class="fm' + (c ? ' fm-camp' : '') + '"><div class="fm-col"><i class="fm-med" style="bottom:' + (media[i - 1] / mx * 100).toFixed(1) + '%" title="Média dos anos sem eleição: ' + fmt(media[i - 1]) + '"></i>' + (v != null ? '<b style="height:' + (v / mx * 100).toFixed(1) + '%" title="' + MES[i] + '/' + a + ': ' + fmt(v) + '"></b>' : '') + '</div><span class="fm-v">' + fmt(v) + '</span><span class="fm-m">' + MES[i] + '</span></div>';
    }
    var tot = vals.reduce(function (s, x) { return s + x; }, 0), nm = vals.length;
    h += '</div><p class="leg-linha">' + (MARCA ? '<span class="leg-q" style="background:#C2560C"></span>meses de campanha ' : '') + '<span class="leg-q" style="background:#8C857E;margin-left:' + (MARCA ? 14 : 0) + 'px"></span>mês de ' + a + ' <span class="fm-leg-med"></span>média do mesmo mês nos anos sem eleição (' + outros.sort().join(', ') + ')</p>' +
      '<p class="nota-fonte">Total de ' + a + (nm < 12 ? ' (' + nm + ' meses com dado)' : '') + ': <b>' + (UNID === 'reais' ? brl(tot) : Math.round(tot).toLocaleString('pt-BR') + ' litros (aprox.)') + '</b>.</p>';
    $('#fr-meses').innerHTML = h;
  }

  function ambulancias() {
    var A = D.ambulancias_gastos || [], V = D.veiculos.filter(function (v) { return v.ambulancia; });
    function ma(x) { return x ? MES[+x.slice(5, 7)] + '/' + x.slice(0, 4) : '—'; }
    var h = '<p>Das ambulâncias que aparecem nos gastos, só ' + V.length + ' estão no patrimônio publicado pela Prefeitura; as viaturas atuais do SAMU, por exemplo, <b>não estão</b>. Mas elas aparecem nos <b>gastos</b>: seguro, peças e oficina são empenhados citando a placa do veículo. Abaixo, as placas que os próprios empenhos da Prefeitura descrevem como ambulância ou como veículo do SAMU.</p>';
    h += '<div class="tabela-box"><table class="tabela"><thead><tr><th>Placa</th><th>Como o empenho descreve o veículo</th><th class="nw">Citada de</th><th class="nw">até</th><th class="r">Empenhos</th><th class="r">Valor dos empenhos</th></tr></thead><tbody>' +
      A.map(function (a) {
        return '<tr><td class="nw"><b>' + a.placas.map(esc).join('<br><small>') + (a.placas.length > 1 ? '</small>' : '') + '</b>' + (a.samu ? '<br><span class="selo">SAMU</span>' : '') + '</td><td><small>"…' + esc(a.trecho.toLowerCase()) + '…"</small></td><td class="nw">' + ma(a.de) + '</td><td class="nw">' + ma(a.ate) + '</td><td class="r">' + a.mencoes + '</td><td class="r nw">' + brl(a.valor) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    h += '<p class="nota-fonte">Fonte: empenhos da Prefeitura entregues ao TCE-SP (2017 a ' + Object.keys(D.gastos).sort().pop() + '), procurando no texto do empenho a placa junto das palavras "ambulância" ou "SAMU". "Citada de/até" é o primeiro e o último empenho que menciona a placa: não é a data de compra nem de baixa. O valor soma os empenhos que citam a placa (seguro, peças, oficina); um mesmo empenho pode citar mais de uma placa. Placas antigas e no padrão Mercosul do mesmo veículo foram juntadas (ex.: GAC-8401 e GAC8E01), assim como erros de digitação evidentes. Um empenho pode chamar o mesmo veículo de "van" ou de "ambulância": a tabela mostra o texto como está.</p>';
    var S = Object.keys(D.gastos).sort().filter(function (a) { return D.gastos[a].samu; });
    if (S.length) {
      h += '<h3 class="h3-painel">Quanto o SAMU gasta (ação orçamentária própria)</h3><p>A Prefeitura registra os gastos do SAMU numa ação orçamentária só dele em parte dos anos (de 2022 a 2025 eles ficaram misturados com outras ações da Saúde). O combustível das viaturas é comprado pela própria Prefeitura.</p><div class="tabela-box"><table class="tabela"><thead><tr><th>Ano</th><th class="r">Total empenhado</th><th class="r">Combustível</th><th class="r">Peças e oficina</th></tr></thead><tbody>' +
        S.reverse().map(function (a) { var g = D.gastos[a], x = g.samu; return '<tr><td>' + a + (g.ate_mes < 12 ? ' <small>(até ' + MES[g.ate_mes] + ')</small>' : '') + '</td><td class="r">' + brl(x.total) + '</td><td class="r">' + brl(x.combustivel) + '</td><td class="r">' + brl(x.pecas_manutencao) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    if (V.length) h += '<p>As ' + V.length + ' ambulâncias do patrimônio foram cadastradas na implantação do sistema (2009), sem data real de compra: ' + V.map(function (v) { return esc(v.placa || v.descricao); }).join(', ') + '.</p>';
    h += '<div class="explica"><b>O que diz o cadastro oficial do SAMU (CNES).</b> No Cadastro Nacional de Estabelecimentos de Saúde, do Ministério da Saúde, Cruzeiro tem uma única unidade móvel do SAMU: <b>CNES 7010850 – SAMU 192 Cruzeiro</b>, ligada à Central de Regulação Regional de Guaratinguetá. A viatura cadastrada nela é a de <b>placa DKI-5820</b>, ativada em 01/03/2012 e sem data de desativação. Nos gastos da Prefeitura, essa placa aparece pela última vez em março de 2023; a STN8B46, citada nos empenhos como ambulância do SAMU desde janeiro de 2025, <b>não aparece no CNES</b>. O cadastro foi atualizado pela última vez em 22/01/2025. Consulta feita em 22/12/2026. <a href="https://cnes.datasus.gov.br/pages/estabelecimentos/consulta.jsp?search=7010850" rel="noopener">Conferir no CNES →</a> (abra a ficha e o módulo "SAMU 192")</div>';
    var rem = [];
    Object.keys(D.gastos).sort().forEach(function (a) {
      (D.gastos[a].fornecedores['prefeitura|locacao'] || []).forEach(function (f) { if (/REMO[CÇ]/i.test(f[0])) rem.push([a, f[0], f[1]]); });
    });
    if (rem.length) {
      h += '<h3 class="h3-painel">Ambulâncias alugadas</h3><p>A Prefeitura também paga empresa para locação de ambulâncias (tipo A e tipo B) e remoção de pacientes:</p><div class="tabela-box"><table class="tabela"><thead><tr><th>Ano</th><th>Empresa</th><th class="r">Pago</th></tr></thead><tbody>' +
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
