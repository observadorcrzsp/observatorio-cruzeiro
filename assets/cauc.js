(function () {
  var el = document.getElementById('faixa-cauc');
  var cards = document.querySelectorAll('[data-cnd]');
  if (!el && !cards.length) return;
  function dt(d) { if (!d) return ''; var p = d.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  fetch('dados/cauc.json?' + Date.now()).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
    var it0 = d.itens, certs0 = it0.filter(function (i) { return i.grupo === 'certidao' && i.situacao !== 'desabilitado'; });
    var emDia = certs0.every(function (i) { return i.situacao === 'ok'; }), npend = certs0.filter(function (i) { return i.situacao === 'pendente'; }).length;
    cards.forEach(function (c) {
      if (c.getAttribute('data-cnd') === 'prefeitura') {
        c.innerHTML = 'CNDs em dia: <b class="' + (emDia ? 'cnd-sim' : 'cnd-nao') + '">' + (emDia ? 'Sim' : 'Não') + '</b>' + (emDia ? '' : ' (' + npend + ' pendente' + (npend > 1 ? 's' : '') + ')') + ' · <u>veja mais</u>';
        c.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); location.href = 'prefeitura.html#faixa-cauc'; });
      } else {
        c.innerHTML = 'CNDs: <b>em breve</b>';
      }
    });
    if (!el) return;
    var it = d.itens, certs = it.filter(function (i) { return i.grupo === 'certidao'; });
    var pend = it.filter(function (i) { return i.situacao === 'pendente'; }), ativos = it.filter(function (i) { return i.situacao !== 'desabilitado'; });
    var chip = function (i) {
      return '<span class="fc-chip fc-' + i.situacao + '" title="' + esc(i.nome) + (i.validade ? ' – válida até ' + dt(i.validade) : i.situacao === 'pendente' ? ' – pendente' : '') + '">' + (i.situacao === 'ok' ? '✔' : i.situacao === 'pendente' ? '✖' : '–') + ' ' + esc(i.nome) + '</span>';
    };
    var outrasPend = pend.filter(function (i) { return i.grupo !== 'certidao'; });
    el.querySelector('.wrap').innerHTML =
      '<span class="fc-tit">Certidões (CNDs) do município hoje</span>' + certs.map(chip).join('') +
      (outrasPend.length ? outrasPend.map(chip).join('') : '') +
      '<details class="fc-det"><summary>' + (pend.length ? '<b class="fc-npend">' + pend.length + ' pendência' + (pend.length > 1 ? 's' : '') + '</b> de ' : 'Em dia em ') + ativos.length + ' requisitos · ver todos</summary>' +
      '<p class="nota-mini">Situação de Cruzeiro no CAUC, o cadastro do Tesouro Nacional que diz se o município pode receber convênios e transferências da União. Consulta de ' + dt(d.data_pesquisa || d.coletado_em) + ', atualizada sozinha em todo dia útil. Data = válido até; ✖ = pendente. Confira em <a href="' + d.consulta + '" rel="noopener">cauc.tesouro.gov.br</a>.</p>' +
      '<ul class="fc-lista">' + ativos.map(function (i) { return '<li class="fc-' + i.situacao + '"><b>' + (i.situacao === 'ok' ? '✔' : '✖') + '</b> ' + esc(i.nome) + ' <small>' + (i.validade ? 'válido até ' + dt(i.validade) : 'pendente') + '</small></li>'; }).join('') + '</ul>' +
      (d.mudancas && d.mudancas.length ? '<p class="nota-mini"><b>Últimas mudanças:</b> ' + d.mudancas.slice(0, 5).map(function (m) { return dt(m.data) + ' – ' + esc(m.nome) + ': ' + (m.para === 'pendente' ? 'ficou pendente' : m.para === 'ok' ? 'regularizado' : m.para); }).join('; ') + '</p>' : '') +
      '</details>';
    el.hidden = false;
    if (location.hash === '#faixa-cauc') { var dd = el.querySelector('details'); if (dd) dd.open = true; el.scrollIntoView({ block: 'start' }); }
  }).catch(function () {});
})();
