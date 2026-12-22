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
