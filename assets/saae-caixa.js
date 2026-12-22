(function () {
  var el = document.getElementById('graf-caixa'); if (!el) return;
  function mi(v) { return (v < 0 ? '−' : '+') + 'R$ ' + Math.abs(v / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' mi'; }
  function e(t) { return String(t || '').replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); }
  fetch('dados/saae-caixa.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    var A = d.anos, W = 900, H = 380, mL = 20, mR = 20, top = 40, bot = 64;
    var vals = A.filter(function (a) { return a.valor != null; }).map(function (a) { return a.valor; });
    var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
    var y = function (v) { return top + (max - v) / (max - min) * (H - top - bot); };
    var bw = (W - mL - mR) / A.length, y0 = y(0);
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Saldo financeiro do SAAE de 2018 a 2024: de mais 10,5 milhões a menos 7,9 milhões">';
    s += '<rect x="0" y="' + y0 + '" width="' + W + '" height="' + (H - bot - y0) + '" fill="#fdecea"/>';
    var pts = [];
    A.forEach(function (a, i) {
      var cx = mL + bw * i + bw / 2, w = bw * 0.56;
      if (a.valor == null) {
        s += '<rect x="' + (cx - w / 2) + '" y="' + (y0 - 30) + '" width="' + w + '" height="60" fill="url(#hach)" stroke="#bbb" rx="4"/><text x="' + cx + '" y="' + (y0 - 38) + '" text-anchor="middle" font-size="12" fill="#666">sem valor</text>';
      } else {
        var yv = y(a.valor), pos = a.valor >= 0;
        s += '<rect x="' + (cx - w / 2) + '" y="' + Math.min(yv, y0) + '" width="' + w + '" height="' + Math.max(2, Math.abs(yv - y0)) + '" rx="4" fill="' + (pos ? '#237A16' : '#c0392b') + '"' + (a.calculado ? ' fill-opacity=".6" stroke="#c0392b" stroke-dasharray="4 3"' : '') + '><title>' + e(a.ano + ': ' + mi(a.valor) + (a.obs ? ' — ' + a.obs : '')) + '</title></rect>';
        s += '<text x="' + cx + '" y="' + (pos ? yv - 8 : yv + 20) + '" text-anchor="middle" font-size="17" font-weight="700" fill="' + (pos ? '#237A16' : '#b42318') + '">' + mi(a.valor) + (a.calculado ? '*' : '') + '</text>';
        pts.push([cx, yv]);
      }
      s += '<text x="' + cx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="15" fill="#333">' + a.ano + '</text>';
    });
    s += '<line x1="0" x2="' + W + '" y1="' + y0 + '" y2="' + y0 + '" stroke="#222" stroke-width="2"/>';
    s += '<defs><pattern id="hach" width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line y2="8" stroke="#ccc" stroke-width="3"/></pattern></defs></svg>';
    var lista = A.map(function (a) {
      return '<li><b>' + a.ano + ':</b> ' + (a.valor == null ? '—' : mi(a.valor) + (a.calculado ? '*' : '')) + (a.obs ? ' · ' + e(a.obs) : '') + (a.fonte ? ' · <a href="' + e(a.fonte) + '" rel="noopener">decisão do TCE</a>' : '') + '</li>';
    }).join('');
    el.innerHTML = '<div class="cx-leg"><span class="cx-pos">Acima da linha: dinheiro em caixa</span><span class="cx-neg">Abaixo da linha: dívida (deve mais do que tem)</span></div>' + s + '<p class="nota-mini">' + e(d.nota) + ' * 2023: calculado a partir dos percentuais informados pelo TCE nas sentenças de 2023 e 2024.</p><details class="fc-detalhes"><summary>Ver ano a ano, com as fontes</summary><ul class="lista-caixa">' + lista + '</ul></details>';
  });
})();
