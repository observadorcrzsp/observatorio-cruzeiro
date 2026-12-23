/* Salários dos cargos em comissão, agentes políticos e estagiários — por cargo, sem nomes.
   Usa dados/remuneracoes.json e dados/estagiarios.json. Elementos: #rem-com, #rem-pol, #est-box (data-orgao). */
(function () {
  function $(s) { return document.querySelector(s); }
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function lbl(m) { var p = m.split('-'); return MES[+p[1] - 1] + '/' + p[0].slice(2); }
  function brl(v) { return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function mil(v) { return v >= 1e6 ? 'R$ ' + (v / 1e6).toFixed(2).replace('.', ',') + ' mi' : 'R$ ' + Math.round(v / 1e3) + ' mil'; }
  function j(u) { return fetch(u + '?' + Date.now()).then(function (r) { return r.json(); }); }
  var alvo = $('#est-box') || $('#rem-com');
  if (!alvo) return;
  var org = alvo.getAttribute('data-orgao');
  Promise.all([j('dados/remuneracoes.json').catch(function () { return null; }), j('dados/estagiarios.json').catch(function () { return null; }), j('dados/remuneracoes-lei.json').catch(function () { return null; })]).then(function (r) {
    var LEI = r[2] && r[2][org], R = r[0] && r[0].orgaos[org], E = r[1] && r[1].orgaos[org], link = r[0] && r[0].consulta;
    var fonte = ' <a href="' + link + '" rel="noopener">Conferir no Portal da Transparência →</a>';

    // Agentes políticos
    if (R && $('#rem-pol') && R.agentes_politicos.length) {
      $('#rem-pol').innerHTML = R.agentes_politicos.map(function (p) {
        return '<div class="kpi"><b>' + brl(p.valor) + '</b><span>' + p.cargo + '</span><small>subsídio bruto, ' + lbl(R.competencia) + '</small></div>';
      }).join('');
    }

    // Cargos em comissão: salário na mesma linha
    if (R && $('#rem-com')) {
      var C = R.comissionados;
      var VL = LEI ? LEI.valores : null;
      var colLei = VL ? '<th class="r">Valor na lei</th>' : '';
      $('#rem-com').innerHTML = '<div class="tabela-box"><table class="tabela"><thead><tr><th>Cargo em comissão</th><th>Nível</th><th class="r">Quantos</th>' + colLei + '<th class="r">Pago no mês</th><th class="r">Custo/mês</th></tr></thead><tbody>' +
        C.linhas.map(function (l) {
          var sal = l.min === l.max ? brl(l.max) : brl(l.min) + ' a ' + brl(l.max);
          var lei = '';
          if (VL) {
            var v = VL[l.funcao]; if (!v && LEI.regras) LEI.regras.some(function (r) { if (l.funcao.indexOf(r[0]) === 0) { v = r[1]; return true; } });
            lei = '<td class="r">' + (v ? brl(v) + (org === 'prefeitura' && l.min > v + 1 ? '<br><small class="dif-lei">+' + ((l.min / v - 1) * 100).toFixed(2).replace('.', ',') + '%</small>' : '') : '—') + '</td>';
          }
          return '<tr><td>' + l.funcao + '</td><td>' + l.nivel + '</td><td class="r">' + l.qtd + '</td>' + lei + '<td class="r">' + sal + '</td><td class="r">' + brl(l.total) + '</td></tr>';
        }).join('') +
        '<tr><td><b>Total</b></td><td></td><td class="r"><b>' + C.qtd + '</b></td>' + (VL ? '<td></td>' : '') + '<td></td><td class="r"><b>' + brl(C.custo_mes) + '</b></td></tr></tbody></table></div>' +
        (VL ? '<p class="nota-fonte"><b>Valor na lei:</b> ' + LEI.fonte + '. ' + (org === 'prefeitura' ? 'O Secretário não está nessa tabela: o valor do cargo vem de outra lei. Onde o valor pago é maior que o da lei, a diferença é a mesma para todos os cargos (8,87%), o que indica um reajuste geral posterior à lei; se houver lei de reajuste, ela explica a diferença.' : (LEI.quadro ? LEI.quadro.nota + ' ' : '') + 'O valor pago no mês pode ficar abaixo ou acima do valor da lei por faltas, férias, adicionais ou horas extras.') + '</p>' : '') +
        (LEI && LEI.estudo_impacto ? (function (E) {
          var certo = 0, linhas = E.linhas.map(function (x) {
            var c = x.valor ? x.valor * x.qtd : x.total_na_lei; certo += c;
            var erro = Math.abs(c - x.total_na_lei) > 1;
            return '<tr><td>' + x.cargo + '</td><td class="r">' + (x.valor ? brl(x.valor) : '—') + '</td><td class="r">' + x.qtd + '</td><td class="r' + (erro ? ' cel-alerta' : '') + '">' + brl(x.total_na_lei) + '</td><td class="r">' + brl(c) + '</td></tr>';
          }).join('');
          return '<div class="explica"><b>As contas do estudo de impacto não fecham.</b> Toda lei que cria despesa com pessoal precisa de um estudo de impacto (Lei de Responsabilidade Fiscal, art. 16). No da Lei 5.448/2024 (Anexo VIII), três linhas não batem com valor × quantidade. O total mensal informado foi ' + brl(E.total_na_lei) + '; refazendo a conta com os próprios valores e quantidades do anexo, dá ' + brl(certo) + ', ou seja, <b>' + brl(certo - E.total_na_lei) + ' por mês a mais</b> do que o estudo apresentou à Câmara.' +
            '<div class="tabela-box"><table class="tabela"><thead><tr><th>Linha do Anexo VIII</th><th class="r">Valor</th><th class="r">Qtd.</th><th class="r">Total na lei</th><th class="r">Valor × qtd.</th></tr></thead><tbody>' + linhas + '</tbody></table></div></div>';
        })(LEI.estudo_impacto) : '') +
        '<p class="nota-fonte">Valor bruto que o órgão publica para cada pessoa no mês (' + lbl(R.competencia) + '), agrupado por cargo: não mostramos nomes. ' +
        (org === 'saae' ? 'No SAAE o valor publicado muda de um mês para outro, porque inclui adicionais, horas extras, férias e atrasados. ' : '') +
        'Por ano, isso dá cerca de <b>' + mil(C.custo_mes * 13) + '</b> (12 salários + 13º), sem encargos.' + fonte + '</p>';
    }

    // Estagiários
    if ($('#est-box') && (E || R)) {
      var q = E ? E.total : R.estagiarios.qtd, ini = E && E.serie[0];
      var custo = R ? R.estagiarios.custo_mes : null;
      var k = '<div class="kpi kpi-atencao"><b>' + q + '</b><span>estagiários em ' + lbl(E ? E.competencia : R.competencia) + '</span>' +
        (ini ? '<small>eram ' + ini.total + ' em ' + lbl(ini.mes) + '</small>' : '') + '</div>';
      if (E && E.servidores_ativos) k += '<div class="kpi"><b>1 para cada ' + Math.round(E.servidores_ativos / q) + '</b><span>servidores ativos</span><small>' + q + ' estagiários e ' + E.servidores_ativos.toLocaleString('pt-BR') + ' servidores</small></div>';
      if (custo) k += '<div class="kpi"><b>' + brl(custo) + '</b><span>pagos a estagiários no mês</span><small>bolsas de ' + brl(R.estagiarios.min) + ' a ' + brl(R.estagiarios.max) + ', ' + lbl(R.competencia) + '</small></div>';
      if (E) k += '<div class="kpi"><b>' + E.sem_data_termino + ' de ' + q + '</b><span>sem data de término no portal</span><small>a Lei do Estágio limita o estágio a 2 anos no mesmo órgão</small></div>';
      var h = '<div class="kpis">' + k + '</div>';
      if (E && E.serie.length > 2) {
        var M = E.serie, W = 480, H = 210, pl = 34, pb = 26, pt = 14;
        var mx = Math.max.apply(null, M.map(function (p) { return p.total; }));
        var passo = mx > 100 ? 50 : 10, top = Math.ceil(mx / passo) * passo;
        var x = function (i) { return pl + i * (W - pl - 10) / (M.length - 1); };
        var y = function (v) { return pt + (H - pt - pb) * (1 - v / top); };
        var g = '';
        for (var v = 0; v <= top; v += passo) g += '<line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E2DED9"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="13" fill="#6B6660">' + v + '</text>';
        M.forEach(function (p, i) { if (p.mes.slice(5) === '01') g += '<text x="' + x(i) + '" y="' + (H - 6) + '" font-size="13" fill="#6B6660" text-anchor="middle">' + p.mes.slice(0, 4) + '</text>'; });
        var path = M.map(function (p, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.total).toFixed(1); }).join('');
        var pts = M.map(function (p, i) { return '<circle cx="' + x(i) + '" cy="' + y(p.total) + '" r="7" fill="transparent"><title>' + lbl(p.mes) + ': ' + p.total + ' estagiários</title></circle>'; }).join('');
        var u = M[M.length - 1];
        h += '<h3 class="h3-painel">Quantos estagiários, mês a mês</h3><div class="graf-com"><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Estagiários por mês, de ' + M[0].total + ' a ' + u.total + '">' + g +
          '<path d="' + path + '" fill="none" stroke="#C2560C" stroke-width="2.5"/>' + pts +
          '<text x="' + (x(M.length - 1) - 4) + '" y="' + (y(u.total) - 8) + '" text-anchor="end" font-size="12" font-weight="700" fill="#1A1A1A">' + u.total + '</text></svg></div>';
      }
      h += '<p class="nota-fonte">Estagiário não faz concurso: é contratado por processo seletivo ou por agente de integração e recebe bolsa. Contamos quem aparece no Portal da Transparência (Recursos Humanos › Estagiários) em cada mês. A Lei 11.788/2008 (art. 11) limita o estágio a 2 anos no mesmo órgão; quando o portal não informa a data de término, não dá para conferir esse limite. Não mostramos nomes.' + (link ? fonte : '') + '</p>';
      $('#est-box').innerHTML = h;
    }
  });
})();
