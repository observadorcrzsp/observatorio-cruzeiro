(function () {
  var elM = document.getElementById('faixa-cauc');
  var elO = document.querySelectorAll('[data-cauc-orgao]');
  var cards = document.querySelectorAll('[data-cnd]');
  if (!elM && !elO.length && !cards.length) return;
  function dt(d) { if (!d) return ''; var p = d.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function j(u) { return fetch(u + '?' + Date.now()).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }
  function resumo(itens) {
    var c = itens.filter(function (i) { return i.grupo === 'certidao' && i.situacao !== 'desabilitado'; });
    return { emDia: c.every(function (i) { return i.situacao === 'ok'; }), npend: c.filter(function (i) { return i.situacao === 'pendente'; }).length };
  }
  function chip(i) {
    return '<span class="fc-chip fc-' + i.situacao + '" title="' + esc(i.nome) + (i.validade ? ' – válida até ' + dt(i.validade) : i.situacao === 'pendente' ? ' – pendente' : '') + '">' + (i.situacao === 'ok' ? '✔' : i.situacao === 'pendente' ? '✖' : '–') + ' ' + esc(i.nome) + '</span>';
  }
  function faixa(el, titulo, itens, intro, detalhes, mudancas) {
    var certs = itens.filter(function (i) { return i.grupo === 'certidao'; });
    var pend = itens.filter(function (i) { return i.situacao === 'pendente'; }), ativos = itens.filter(function (i) { return i.situacao !== 'desabilitado'; });
    el.querySelector('.wrap').innerHTML =
      '<span class="fc-tit">' + titulo + '</span>' + certs.map(chip).join('') + pend.filter(function (i) { return i.grupo !== 'certidao'; }).map(chip).join('') +
      '<details class="fc-det"><summary>' + (pend.length ? '<b class="fc-npend">' + pend.length + ' pendência' + (pend.length > 1 ? 's' : '') + '</b> de ' : 'Em dia em ') + ativos.length + ' requisitos · ver todos</summary>' +
      '<p class="nota-mini">' + intro + '</p>' +
      (detalhes && detalhes.length ? '<ul class="fc-detalhes">' + detalhes.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
      '<ul class="fc-lista">' + ativos.map(function (i) { return '<li class="fc-' + i.situacao + '"><b>' + (i.situacao === 'ok' ? '✔' : '✖') + '</b> ' + esc(i.nome) + ' <small>' + (i.validade ? 'válido até ' + dt(i.validade) : 'pendente') + '</small></li>'; }).join('') + '</ul>' +
      (mudancas && mudancas.length ? '<p class="nota-mini"><b>Últimas mudanças:</b> ' + mudancas.slice(0, 5).map(function (m) { return dt(m.data) + ' – ' + esc(m.nome) + ': ' + (m.para === 'pendente' ? 'ficou pendente' : m.para === 'ok' ? 'regularizado' : m.para); }).join('; ') + '</p>' : '') +
      '</details>';
    el.hidden = false;
    if (location.hash === '#' + el.id) { var dd = el.querySelector('details'); if (dd) dd.open = true; el.scrollIntoView({ block: 'start' }); }
  }
  Promise.all([j('dados/cauc.json').catch(function () { return null; }), j('dados/cauc-orgaos.json').catch(function () { return {}; })]).then(function (R) {
    var d = R[0], O = R[1];
    cards.forEach(function (c) {
      var k = c.getAttribute('data-cnd'), destino = { prefeitura: 'prefeitura.html#faixa-cauc', saae: 'saae.html#faixa-cauc-saae', esc: O.esc && O.esc.pdf }[k];
      var itens = k === 'prefeitura' ? d && d.itens : O[k] && O[k].itens;
      if (!itens) { c.innerHTML = 'CNDs: <b>em breve</b>'; return; }
      var r = resumo(itens);
      c.innerHTML = 'CNDs em dia: <b class="' + (r.emDia ? 'cnd-sim' : 'cnd-nao') + '">' + (r.emDia ? 'Sim' : 'Não') + '</b>' + (r.emDia ? '' : ' (' + r.npend + ' pendente' + (r.npend > 1 ? 's' : '') + ')') +
        (k !== 'prefeitura' ? ' · consulta de ' + dt(O[k].data_pesquisa).slice(0, 5) : '') + (destino ? ' · <u>veja mais</u>' : '');
      if (destino) c.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); location.href = destino; });
    });
    if (elM && d) faixa(elM, 'Certidões (CNDs) do município hoje', d.itens,
      'Situação de Cruzeiro no CAUC, o cadastro do Tesouro Nacional que diz se o município pode receber convênios e transferências da União. Consulta de ' + dt(d.data_pesquisa || d.coletado_em) + ', atualizada sozinha em todo dia útil. Data = válido até; ✖ = pendente. Confira em <a href="' + d.consulta + '" rel="noopener">cauc.tesouro.gov.br</a>.',
      O.municipio_detalhes, d.mudancas);
    elO.forEach(function (el) {
      var k = el.getAttribute('data-cauc-orgao'), o = O[k]; if (!o) return;
      faixa(el, 'Certidões (CNDs) do ' + esc(o.nome), o.itens,
        'Extrato do CAUC (Tesouro Nacional) consultado em ' + dt(o.data_pesquisa) + ' pelo CNPJ do ' + esc(o.nome) + ' (' + esc(o.cnpj) + '). Esta consulta exige verificação manual, por isso é atualizada periodicamente, e não todo dia. <a href="' + esc(o.pdf) + '" rel="noopener">Ver o extrato em PDF</a>.',
        o.detalhes);
    });
  });
})();
