(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  var DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var COR = { 'Câmara': '#257de0', 'Audiência pública': '#008a17', 'Consulta pública': '#6a4ce2', 'Conferência': '#00b894', 'Conselhos e reuniões': '#8a6d3b', 'Prazo legal': '#C2560C' };
  var EV = [], FILTRO = '';
  var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  var iso = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  var HOJE = iso(hoje);
  function dt(s) { var p = s.split('-'), d = new Date(+p[0], p[1] - 1, +p[2]); return DIAS[d.getDay()] + ', ' + (+p[2]) + ' de ' + MESES[p[1] - 1] + ' de ' + p[0]; }
  function cartao(e) {
    var c = COR[e.tipo] || '#6B6660';
    return '<article class="ag-item" id="ev-' + e._i + '"><div class="ag-data" style="border-color:' + c + '">' + (e.data ? '<b>' + (+e.data.slice(8)) + '</b><span>' + MESES[e.data.slice(5, 7) - 1].slice(0, 3) + '</span>' : '<b>?</b><span>a confirmar</span>') + '</div>' +
      '<div class="ag-txt"><p class="ag-tipo" style="color:' + c + '">' + esc(e.tipo) + ' · ' + esc(e.orgao || '') + '</p><h3>' + esc(e.titulo) + '</h3>' +
      '<p class="ag-quando">' + (e.data ? dt(e.data) : 'Data a confirmar') + (e.hora ? ', às ' + esc(e.hora) : '') + (e.prazo_legal ? ' (prazo final)' : '') + (e.local ? ' · ' + esc(e.local) : '') + '</p>' +
      (e.descricao ? '<p>' + esc(e.descricao) + '</p>' : '') +
      (e.link ? '<p><a href="' + esc(e.link) + '" rel="noopener">' + (e.tipo === 'Câmara' ? 'Ver a pauta (Ordem do Dia)' : 'Ver a publicação oficial') + '</a></p>' : '') + '</div></article>';
  }
  function filtra(l) { return l.filter(function (e) { return !FILTRO || e.tipo === FILTRO; }); }
  function listas() {
    var prox = filtra(EV.filter(function (e) { return !e.data || e.data >= HOJE; }));
    var pass = filtra(EV.filter(function (e) { return e.data && e.data < HOJE; })).reverse();
    $('#lista-prox').innerHTML = prox.map(cartao).join('') || '<p class="sub">Nenhum evento previsto por enquanto.</p>';
    $('#lista-pass').innerHTML = pass.map(cartao).join('') || '<p class="sub">Ainda não há eventos registrados.</p>';
  }
  var mes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  function cal() {
    $('#mes-nome').textContent = MESES[mes.getMonth()] + ' de ' + mes.getFullYear();
    var ini = new Date(mes), h = '';
    DIAS.forEach(function (d) { h += '<div class="cal-dia-sem">' + d + '</div>'; });
    for (var i = 0; i < ini.getDay(); i++) h += '<div></div>';
    var n = new Date(mes.getFullYear(), mes.getMonth() + 1, 0).getDate();
    for (var d = 1; d <= n; d++) {
      var k = iso(new Date(mes.getFullYear(), mes.getMonth(), d));
      var es = filtra(EV.filter(function (e) { return e.data === k; }));
      h += '<div class="cal-dia' + (k === HOJE ? ' hoje' : '') + '"><span>' + d + '</span>' + es.map(function (e) { return '<i title="' + esc(e.titulo) + '" style="background:' + (COR[e.tipo] || '#6B6660') + '"></i>'; }).join('') + '</div>';
    }
    $('#cal').innerHTML = h;
    var doMes = filtra(EV.filter(function (e) { return e.data && e.data.slice(0, 7) === (mes.getFullYear() + '-' + ('0' + (mes.getMonth() + 1)).slice(-2)); }));
    $('#cal-mes').innerHTML = doMes.map(function (e) { return '<li><a href="#ev-' + e._i + '"><b style="border-color:' + (COR[e.tipo] || '#6B6660') + '">' + (+e.data.slice(8)) + '</b><span>' + esc(e.titulo) + (e.hora ? ' <small>' + esc(e.hora) + '</small>' : '') + '</span></a></li>'; }).join('') || '<li class="sub">Nenhum evento neste mês.</li>';
  }
  $('#mes-ant').onclick = function () { mes.setMonth(mes.getMonth() - 1); cal(); };
  $('#mes-prox').onclick = function () { mes.setMonth(mes.getMonth() + 1); cal(); };
  var url = location.href.replace(/[^/]*$/, '') + 'dados/agenda.ics';
  $('#assinar').href = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(url.replace(/^https:/, 'webcal:'));
  $('#assinar').target = '_blank';
  $('#assinar-ajuda').innerHTML += ' No iPhone: <a href="' + url.replace(/^https:/, 'webcal:') + '">assinar pelo Calendário</a>.';
  fetch('dados/agenda.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    (d.eventos || []).forEach(function (e, i) { e._i = i; });
    EV = d.eventos;
    var tipos = {}; EV.forEach(function (e) { tipos[e.tipo] = 1; });
    var f = $('#filtro-tipo');
    f.innerHTML = '<button type="button" class="chip ativo" data-t="">Todos</button>' + Object.keys(tipos).map(function (t) { return '<button type="button" class="chip" data-t="' + esc(t) + '"><i style="background:' + (COR[t] || '#6B6660') + '"></i>' + esc(t) + '</button>'; }).join('');
    f.querySelectorAll('.chip').forEach(function (b) { b.onclick = function () { FILTRO = b.getAttribute('data-t'); f.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('ativo', x === b); }); listas(); cal(); }; });
    listas(); cal();
  });
})();
