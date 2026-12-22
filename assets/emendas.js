(function () {
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function curto(v) { v = v || 0; if (Math.abs(v) < 1) return '—'; return Math.abs(v) >= 1e6 ? 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : 'R$ ' + Math.round(v / 1e3).toLocaleString('pt-BR') + ' mil'; }
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function mesAno(m) { return m ? MES[+m.slice(5, 7) - 1] + '/' + m.slice(0, 4) : '—'; }
  function semAcento(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  var D, ESF = 'federal', MOSTRA = 20;
  var NOMES = { municipal: 'municipais', estadual: 'estaduais', federal: 'federais' };

  function etapa(ok, rot, val, sub) {
    return '<div class="et ' + (ok === true ? 'et-ok' : ok === false ? 'et-nao' : 'et-nd') + '"><span class="et-rot">' + rot + '</span><b>' + val + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
  }
  function linhaEmp(i) {
    return '<li><b>' + esc(i.data) + '</b> · ' + esc(i.credor) + ' · empenhado ' + brl.format(i.empenhado) + (i.pago ? ' · pago ' + brl.format(i.pago) : ' · <span class="tc-sem">ainda não pago no ano</span>') +
      '<br><span>' + esc(i.historico || i.acao) + '</span></li>';
  }
  function cartao(e) {
    var emp = e.empenhos || [], ve = emp.reduce(function (a, i) { return a + i.empenhado; }, 0), vp = emp.reduce(function (a, i) { return a + i.pago; }, 0);
    var tit = (e.autor ? esc(e.autor) : '<span class="nd">Autor não informado no registro</span>') + (e.numero ? ' <small>· nº ' + esc(e.numero) + '</small>' : '');
    return '<article class="em-card"><p class="ctrl-meta">' + esc(e.tipo) + (e.natureza ? ' · ' + esc(e.natureza) : '') + (e.destino ? ' · ' + esc(e.destino) : '') + '</p><h3>' + tit + '</h3>' +
      '<div class="etapas">' +
      etapa(null, '1. Indicada', '—', e.esfera === 'federal' ? 'dados federais em breve' : 'em breve') +
      etapa(e.recebido > 0, '2. Chegou à Prefeitura', e.recebido > 0 ? curto(e.recebido) : 'não', e.primeiro_recebimento ? 'em ' + mesAno(e.primeiro_recebimento) + (e.recebimentos.length > 1 ? ' (' + e.recebimentos.length + ' parcelas)' : '') : '') +
      etapa(emp.length ? true : null, '3. Empenhada', emp.length ? curto(ve) : '—', emp.length ? emp.length + (emp.length === 1 ? ' empenho' : ' empenhos') : 'nenhum empenho ligado a ela nos dados da Prefeitura') +
      etapa(vp > 0 ? true : (emp.length ? false : null), '4. Paga', vp > 0 ? curto(vp) : (emp.length ? 'não' : '—'), '') +
      etapa(null, '5. Entregue', '?', '<a href="index.html#observador">mande uma foto</a>') +
      '</div>' + (emp.length ? '<details class="fc-detalhes"><summary>Ver os empenhos</summary><ul class="lista-caixa">' + emp.map(linhaEmp).join('') + '</ul></details>' : '') +
      '<p class="nota-mini">Registro na Prefeitura: ' + esc(e.descricao) + (e.rendimentos > 1 ? ' · rendeu ' + brl.format(e.rendimentos) + ' parado na conta' : '') + '</p></article>';
  }
  function resumo() {
    var r = (D.resumo || {})[ESF] || {}, anos = Object.keys(r).sort().reverse();
    if (!anos.length) return '';
    return '<div class="tabela-box"><table class="tabela"><thead><tr><th>Ano</th>' + (ESF !== 'municipal' ? '<th class="r">Chegou à Prefeitura</th>' : '') + '<th class="r">Empenhado</th><th class="r">Pago</th></tr></thead><tbody>' +
      anos.map(function (a) { var x = r[a]; return '<tr><td><b>' + a + '</b></td>' + (ESF !== 'municipal' ? '<td class="r">' + (x.recebido ? curto(x.recebido) : '—') + '</td>' : '') + '<td class="r">' + curto(x.empenhado) + '</td><td class="r">' + curto(x.pago) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function desenhar() {
    document.querySelectorAll('#abas-esf button').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-esf') === ESF); });
    $('#em-explica').innerHTML = $('#explica-' + ESF).innerHTML;
    $('#em-resumo').innerHTML = resumo();
    var q = semAcento($('#em-busca').value).trim(), ano = $('#em-ano').value, aut = $('#em-autor').value;
    var cont = $('#em-lista');
    if (ESF === 'municipal') {
      $('#em-autor').parentNode.hidden = true;
      var L = D.empenhos_sem_emenda.filter(function (i) { return i.esfera === 'municipal' && (!ano || String(i.ano) === ano) && (!q || semAcento(i.historico + ' ' + i.credor + ' ' + i.acao).indexOf(q) >= 0); })
        .sort(function (a, b) { return b.ano - a.ano || b.empenhado - a.empenhado; });
      $('#em-qtd').textContent = L.length + ' empenhos · ' + curto(L.reduce(function (a, i) { return a + i.empenhado; }, 0)) + ' empenhados';
      cont.innerHTML = L.slice(0, MOSTRA).map(function (i) {
        return '<article class="em-card"><p class="ctrl-meta">' + i.ano + ' · empenho ' + esc(i.empenho) + ' · ' + esc(i.area) + '</p><h3>' + esc(i.credor) + '</h3>' +
          '<div class="etapas">' + etapa(null, '1. Indicada', '—', 'lista da LOA em breve') + etapa(true, '2. Empenhada', curto(i.empenhado), esc(i.data)) +
          etapa(i.pago > 0 ? true : false, '3. Paga', i.pago > 0 ? curto(i.pago) : 'não', '') + etapa(null, '4. Entregue', '?', '<a href="index.html#observador">mande uma foto</a>') + '</div>' +
          '<p>' + esc(i.historico || i.acao) + '</p></article>';
      }).join('') || '<p>Nenhum empenho com esses filtros.</p>';
      $('#em-mais').hidden = L.length <= MOSTRA; $('#em-mais').textContent = 'Ver mais (' + (L.length - MOSTRA) + ' restantes)';
      $('#em-soltos').innerHTML = '';
      return;
    }
    $('#em-autor').parentNode.hidden = false;
    var E = D.emendas.filter(function (e) {
      if (e.esfera !== ESF) return false;
      if (ano && (e.primeiro_recebimento || '').slice(0, 4) !== ano && !(e.empenhos || []).some(function (i) { return String(i.ano) === ano; })) return false;
      if (aut && (e.autor || '(sem autor)') !== aut) return false;
      if (q && semAcento([e.autor, e.numero, e.descricao, e.destino].join(' ') + (e.empenhos || []).map(function (i) { return i.historico + i.credor; }).join(' ')).indexOf(q) < 0) return false;
      return true;
    });
    $('#em-qtd').textContent = E.length + (E.length === 1 ? ' emenda' : ' emendas') + ' · ' + curto(E.reduce(function (a, e) { return a + e.recebido; }, 0)) + ' recebidos';
    cont.innerHTML = E.slice(0, MOSTRA).map(cartao).join('') || '<p>Nenhuma emenda com esses filtros.</p>';
    $('#em-mais').hidden = E.length <= MOSTRA; $('#em-mais').textContent = 'Ver mais (' + (E.length - MOSTRA) + ' restantes)';
    var S = D.empenhos_sem_emenda.filter(function (i) { return i.esfera === ESF && (!ano || String(i.ano) === ano); }).sort(function (a, b) { return b.ano - a.ano || b.empenhado - a.empenhado; });
    $('#em-soltos').innerHTML = S.length ? '<details class="fc-detalhes"><summary>Outros ' + S.length + ' empenhos pagos com emendas ' + NOMES[ESF] + ' que a Prefeitura não ligou a uma emenda específica (' + curto(S.reduce(function (a, i) { return a + i.empenhado; }, 0)) + ')</summary><ul class="lista-caixa">' +
      S.map(function (i) { return linhaEmp(i).replace('<li><b>', '<li><b>' + i.ano + ' · '); }).join('') + '</ul></details>' : '';
  }
  function opcoes() {
    var anos = {}, autores = {};
    D.emendas.forEach(function (e) { if (e.esfera === ESF) { if (e.primeiro_recebimento) anos[e.primeiro_recebimento.slice(0, 4)] = 1; autores[e.autor || '(sem autor)'] = 1; } });
    D.empenhos_sem_emenda.forEach(function (i) { if (i.esfera === ESF) anos[i.ano] = 1; });
    $('#em-ano').innerHTML = '<option value="">Todos</option>' + Object.keys(anos).sort().reverse().map(function (a) { return '<option>' + a + '</option>'; }).join('');
    $('#em-autor').innerHTML = '<option value="">Todos</option>' + Object.keys(autores).sort(function (a, b) { return a.localeCompare(b, 'pt'); }).map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('');
  }
  fetch('dados/emendas.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) {
    D = d;
    var h = (location.hash || '').slice(1); if (NOMES[h]) ESF = h;
    document.querySelectorAll('#abas-esf button').forEach(function (b) {
      b.addEventListener('click', function () { ESF = b.getAttribute('data-esf'); MOSTRA = 20; history.replaceState(null, '', '#' + ESF); opcoes(); desenhar(); });
    });
    ['#em-busca', '#em-ano', '#em-autor'].forEach(function (s) { $(s).addEventListener('input', function () { MOSTRA = 20; desenhar(); }); });
    $('#em-mais').addEventListener('click', function () { MOSTRA += 20; desenhar(); });
    opcoes(); desenhar();
  });
})();
