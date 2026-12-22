// As 5 empresas com maior valor em contratos assinados no ano (soma do valor atual, com aditivos)
window.topContratos = function (lista, el, notas) {
  notas = notas || {};
  if (!el) return;
  var por = {};
  (lista || []).forEach(function (c) {
    var k = c.cnpj || c.contratado; if (!k) return;
    var p = por[k] || (por[k] = { nome: c.contratado, valor: 0, n: 0, sem: 0 });
    p.valor += c.valor_total || 0; p.n++; if (notas[c.id]) p.est = true; if (c.sem_licitacao === true) p.sem += c.valor_total || 0;
  });
  var top = Object.keys(por).map(function (k) { return por[k]; }).filter(function (p) { return p.valor > 0; }).sort(function (a, b) { return b.n - a.n || b.valor - a.valor; }).slice(0, 5);
  if (!top.length || top[0].n < 2) { el.hidden = true; return; }
  el.hidden = false;
  var max = top[0].n;
  function v(x) { return x >= 1e6 ? 'R$ ' + (x / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : 'R$ ' + Math.round(x / 1e3).toLocaleString('pt-BR') + ' mil'; }
  function e(t) { return String(t).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); }
  el.innerHTML = '<h3>As 5 empresas com mais contratos</h3><p class="nota-mini">Quantos contratos cada empresa assinou no ano (empate desempatado pelo valor). Clique para ver os contratos.' + (top.some(function (p) { return p.est; }) ? ' Contratos com <b>valor estimado</b> pagam honorários só se houver ganho para o município; o valor é o máximo previsto, não o pago.' : '') + '</p>' +
    top.map(function (p) {
      return '<button type="button" class="tc-lin" data-nome="' + e(p.nome) + '"><span class="tc-nome">' + e(p.nome) + ' <small>' + v(p.valor) + ' no total' + (p.sem > p.valor * 0.5 ? ' · sem licitação' : '') + (p.est ? ' · <b class="tc-est">valor estimado: só recebe se a ação der resultado</b>' : '') + '</small></span><span class="tc-bar"><span style="width:' + (100 * p.n / max).toFixed(1) + '%"></span></span><span class="tc-val">' + p.n + (p.n === 1 ? ' contrato' : ' contratos') + '</span></button>';
    }).join('');
  el.querySelectorAll('.tc-lin').forEach(function (b) {
    b.addEventListener('click', function () {
      var i = document.getElementById('busca-contr'); i.value = b.getAttribute('data-nome');
      i.dispatchEvent(new Event('input')); i.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });
};
