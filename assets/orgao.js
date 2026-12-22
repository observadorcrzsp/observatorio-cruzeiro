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
