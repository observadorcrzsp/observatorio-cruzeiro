(function () {
  var el = document.getElementById('serie-orgao'); if (!el) return;
  var k = el.getAttribute('data-orgao'), comRec = el.hasAttribute('data-receita');
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function mi(v) { return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi'; }
  fetch('dados/orgaos-tce.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    var anos = Object.keys(d[k] || {}).sort().map(function (a) { return Object.assign({ ano: +a }, d[k][a]); }).filter(function (a) { return a.gasto > 0 || (comRec && a.arrecadado > 0 && a.ate_mes); });
    var max = Math.max.apply(null, anos.map(function (a) { return Math.max(a.gasto || 0, comRec ? a.arrecadado || 0 : 0); })) || 1;
    el.innerHTML = '<div class="barras-saae">' + anos.slice().reverse().map(function (a) {
      var parc = a.ate_mes && a.ate_mes < 12;
      return '<div class="bs-lin"><span class="bs-rot"><b>' + a.ano + '</b>' + (parc ? ' <small>até ' + MESES[a.ate_mes - 1] + '</small>' : '') + '</span><span class="bs-bar"><span style="width:' + (100 * (a.gasto || 0) / max).toFixed(1) + '%;background:#237A16"></span></span><span class="bs-val">' + mi(a.gasto || 0) + (comRec ? ' gastos · ' + mi(a.arrecadado || 0) + ' arrecadados' : '') + '</span></div>';
    }).join('') + '</div>';
  });
})();
(function () {
  if (!document.querySelector('[data-total]')) return;
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function mi(v) { return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi'; }
  function por(k, ano, v, ate) {
    var b = document.querySelector('[data-total="' + k + '"]'), s = document.querySelector('[data-total-rot="' + k + '"]');
    if (!b || !v) return; b.textContent = mi(v);
    if (s) s.textContent = 'gastos em ' + ano + (ate && ate < 12 ? ' (até ' + MES[ate - 1] + ')' : '');
  }
  fetch('dados/saae-historico.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (l) {
    var a = l.filter(function (x) { return x.gasto > 0; }).sort(function (x, y) { return y.ano - x.ano; })[0]; if (a) por('saae', a.ano, a.gasto, a.ate_mes);
  }).catch(function () {});
  fetch('dados/orgaos-tce.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    var c = d.camara || {}, ano = Object.keys(c).filter(function (a) { return c[a].gasto > 0; }).sort().pop(); if (ano) por('camara', ano, c[ano].gasto, c[ano].ate_mes);
  }).catch(function () {});
})();

(function () {
  var el = document.getElementById('kpis-padrao'); if (!el || !el.getAttribute('data-orgao')) return;
  var k = el.getAttribute('data-orgao');
  var MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function mi(v) { return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi'; }
  fetch('dados/orgaos-tce.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    var o = d[k] || {}, anos = Object.keys(o).filter(function (a) { return o[a].gasto > 0; }).sort();
    if (k === 'esc') anos = anos.filter(function (a) { return o[a].gasto > 1e6; });
    var ano = anos.pop(); if (!ano) return;
    var x = o[ano], ate = x.ate_mes && x.ate_mes < 12 ? ' (até ' + MES[x.ate_mes - 1] + ')' : '';
    document.getElementById('res-ano').textContent = ano + (ate ? ' até ' + MES[x.ate_mes - 1] : '') + (k === 'esc' ? ' · último ano em funcionamento' : '');
    var temArr = x.arrecadado > 0, sal = (x.arrecadado || 0) - x.gasto;
    el.innerHTML =
      '<div class="kpi"><b>' + (temArr ? mi(x.arrecadado) : '—') + '</b><span>arrecadado' + ate + '</span><small>' + (k === 'camara' ? 'a Câmara não arrecada: recebe repasse mensal da Prefeitura (duodécimo). Em breve aqui.' : 'receitas próprias e repasses') + '</small></div>' +
      '<div class="kpi"><b>' + mi(x.gasto) + '</b><span>gasto' + ate + '</span><small>valor empenhado no ano</small></div>' +
      '<div class="kpi ' + (!temArr ? '' : sal < 0 ? 'kpi-saldo-neg' : 'kpi-saldo-pos') + '"><b>' + (!temArr ? '—' : (sal < 0 ? '−' : '+') + mi(Math.abs(sal))) + '</b><span>saldo</span><small>' + (!temArr ? 'depende do repasse, em breve' : sal < 0 ? 'gastou mais do que arrecadou' : 'arrecadou mais do que gastou') + '</small></div>';
  });
})();
