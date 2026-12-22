(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function dt(s) { if (!s) return ''; var p = s.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  var MP = [], PORTAL = [], FORA = {};
  function copiaDe(url) {
    for (var i = 0; i < PORTAL.length; i++) {
      var cs = PORTAL[i].copias || [];
      for (var j = 0; j < cs.length; j++) if (cs[j].original === url) return cs[j].copia;
    }
    return '';
  }
  function cartaoMP(m) {
    var rec = m.recomenda && m.recomenda.length ? '<p class="ctrl-r"><b>O que o MP recomendou</b></p><ul>' + m.recomenda.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : '<p class="ctrl-r">O que foi recomendado está detalhado no documento original.</p>';
    var cp = m.pdf ? copiaDe(m.pdf) : '';
    var links = [];
    var pdfFora = m.pdf && FORA[m.pdf], pagFora = m.pagina && FORA[m.pagina];
    if (m.pdf && !pdfFora) links.push('<a href="' + esc(m.pdf) + '" rel="noopener">Documento (PDF)</a>');
    if (m.pdf && pdfFora && cp) links.push('<a href="' + esc(cp) + '">Documento (cópia guardada pelo Observatório)</a>');
    if (m.pagina && !pagFora) links.push('<a href="' + esc(m.pagina) + '" rel="noopener">Publicação no site da Prefeitura</a>');
    var aviso = (pdfFora || pagFora) ? '<p class="ctrl-depois"><b>Saiu do site da Prefeitura</b> em ' + dt(pdfFora || pagFora) + '. Mantemos a cópia que guardamos antes.</p>' : '';
    return '<article class="ctrl">' +
      '<p class="ctrl-meta"><span class="tag">' + esc(m.tema) + '</span> ' + esc(m.tipo) + ' · ' + dt(m.data) + '</p>' +
      '<h3>' + esc(m.titulo) + '</h3>' +
      '<p class="ctrl-org">' + esc(m.orgao) + ' · ' + esc(m.procedimento) + '</p>' +
      '<p>' + esc(m.resumo) + '</p>' + rec +
      (m.prazo ? '<p class="ctrl-prazo"><b>Prazo:</b> ' + esc(m.prazo) + '</p>' : '') +
      (m.depois ? '<p class="ctrl-depois"><b>Depois da recomendação:</b> ' + esc(m.depois) + '</p>' : '') +
      aviso + '<p class="ctrl-links">' + links.join(' · ') + '</p>' +
      '<p class="ctrl-pub">Publicado pela Prefeitura em ' + dt(m.publicado) + '</p></article>';
  }
  function desenhaMP() {
    var t = $('#mp-tema').value;
    var L = MP.filter(function (m) { return !t || m.tema === t; });
    $('#mp-lista').innerHTML = L.map(cartaoMP).join('');
  }
  function novosDoPortal() {
    var conhecidos = {};
    MP.forEach(function (m) { conhecidos[m.pagina] = 1; });
    var N = PORTAL.filter(function (p) { return !conhecidos[p.link]; });
    if (!N.length) return;
    $('#mp-novos').innerHTML = '<h3 class="h3-painel">Outras publicações encontradas no site da Prefeitura</h3><p class="sub">Encontradas pela busca automática e ainda sem resumo do Observatório.</p><ul class="ctrl-novos">' +
      N.map(function (p) {
        var c = (p.copias || [])[0];
        return '<li><a href="' + esc(p.link) + '" rel="noopener">' + esc(p.titulo) + '</a> · publicada em ' + dt(p.publicado) +
          (c ? ' · <a href="' + esc(c.copia) + '">cópia guardada</a>' : '') +
          (p.sumiu_da_busca_em ? ' · <b>saiu do site em ' + dt(p.sumiu_da_busca_em) + '</b>' : '') + '</li>';
      }).join('') + '</ul>';
  }
  function desenhaSAAE(T) {
    var el = document.getElementById('tce-saae-lista'); if (!el) return;
    el.innerHTML = T.map(function (a) {
      var irr = /^Irregulares/.test(a.decisao), def = a.final && irr && !/recurso/.test(a.decisao);
      return '<article class="ctrl ctrl-tce"><p class="ctrl-meta">' + esc(a.processo) + ' · ' + esc(a.situacao) + '</p>' +
        '<h3>Contas de ' + esc(a.periodo) + ' <span class="selo ' + (def ? 'selo-sem' : irr ? 'selo-atencao' : 'selo') + '">' + esc(a.decisao) + '</span></h3><ul class="ctrl-pontos">' +
        a.pontos.map(function (p) { return '<li class="cp-' + p.n + '">' + esc(p.t) + '</li>'; }).join('') + '</ul><p class="ctrl-links">' +
        a.docs.map(function (d) { return '<a href="' + esc(d.url) + '" rel="noopener">' + esc(d.rotulo) + (/TCE/.test(d.rotulo) ? '' : ' (TCE)') + '</a>'; }).join(' · ') +
        ' · <a href="' + esc(a.consulta) + '" rel="noopener">Consultar o processo no TCE</a></p></article>';
    }).join('');
  }
  function desenhaTCE(T) {
    $('#tce-lista').innerHTML = T.map(function (a) {
      return '<article class="ctrl ctrl-tce"><p class="ctrl-meta">' + esc(a.processo) + (a.parcial ? ' · <b>ano ainda em andamento</b>' : '') + '</p>' +
        '<h3>' + esc(a.periodo) + '</h3><ul class="ctrl-pontos">' +
        a.pontos.map(function (p) {
          return '<li class="cp-' + p.n + '">' + esc(p.t) + (p.link ? ' <a href="' + esc(p.link) + '">Ver no painel</a>' : '') + '</li>';
        }).join('') + '</ul><p class="ctrl-links"><a href="' + esc(a.pdf) + '" rel="noopener">Relatório completo do TCE (PDF)</a></p></article>';
    }).join('');
  }
  fetch('dados/controle-mp-portal.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { itens: [] }; }).catch(function () { return { itens: [] }; })
    .then(function (p) {
      PORTAL = p.itens || []; FORA = p.fora_do_ar || {};
      return fetch('dados/controle.json?' + Date.now()).then(function (r) { return r.json(); });
    }).then(function (d) {
      MP = d.mp.slice().sort(function (a, b) { return a.data < b.data ? 1 : -1; });
      var temas = {};
      MP.forEach(function (m) { temas[m.tema] = 1; });
      $('#mp-tema').innerHTML += Object.keys(temas).sort().map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
      $('#mp-tema').onchange = desenhaMP;
      $('#mp-qtd').textContent = MP.length + ' recomendações';
      desenhaMP(); novosDoPortal(); desenhaTCE(d.tce); desenhaSAAE(d.tce_saae || []);
    });
})();
