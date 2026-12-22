(function () {
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function data(d) { var p = d.split('-'); return +p[2] + ' ' + MES[+p[1] - 1] + ' ' + p[0]; }
  function item(p) {
    return '<a class="pub' + (p.destaque ? ' pub-dest' : '') + '" href="' + esc(p.link) + '">' +
      '<span class="pub-meta"><time datetime="' + p.data + '">' + data(p.data) + '</time> · ' + esc(p.tema) + '</span>' +
      '<strong>' + esc(p.titulo) + '</strong><span class="pub-res">' + esc(p.resumo) + '</span></a>';
  }
  fetch('dados/publicacoes.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (L) {
    L = L.map(function (p, i) { p._i = i; return p; }).sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : a._i - b._i; });
    var curta = document.getElementById('ultimas-lista');
    if (curta) {
      // na página inicial: as 4 mais recentes, no máximo 2 do mesmo tema
      var cont = {}, sel4 = L.filter(function (p) { cont[p.tema] = (cont[p.tema] || 0) + 1; return cont[p.tema] <= 2; }).slice(0, 4);
      curta.innerHTML = sel4.map(item).join('');
    }
    var lista = document.getElementById('lista-pub'), sel = document.getElementById('filtro-tema');
    if (!lista) return;
    var temas = []; L.forEach(function (p) { if (temas.indexOf(p.tema) < 0) temas.push(p.tema); });
    sel.innerHTML += temas.sort().map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
    function mostrar() { var t = sel.value; lista.innerHTML = L.filter(function (p) { return !t || p.tema === t; }).map(item).join(''); }
    sel.addEventListener('change', mostrar); mostrar();
  });
})();
