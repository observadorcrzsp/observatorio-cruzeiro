(function () {
  'use strict';
  var PORTAL = 'https://pmcruzeiro.geosiap.net.br/portal-transparencia';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  var brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var num = new Intl.NumberFormat('pt-BR');
  function curto(v) {
    var a = Math.abs(v);
    if (a >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' bi';
    if (a >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (a >= 1e4) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil';
    return brl.format(v);
  }
  function data(s) { if (!s) return '—'; var p = s.slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  // Tooltip compartilhado
  var tip = $('#tip');
  function mostrarTip(ev, html) {
    tip.innerHTML = html; tip.hidden = false;
    var r = tip.getBoundingClientRect();
    var x = Math.min(ev.clientX + 14, window.innerWidth - r.width - 8);
    var y = ev.clientY - r.height - 12; if (y < 8) y = ev.clientY + 18;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function esconderTip() { tip.hidden = true; }
  function ligarTip(el, html) {
    el.addEventListener('mousemove', function (ev) { mostrarTip(ev, html); });
    el.addEventListener('mouseleave', esconderTip);
    el.addEventListener('focus', function () { var r = el.getBoundingClientRect(); mostrarTip({ clientX: r.left + r.width / 2, clientY: r.top }, html); });
    el.addEventListener('blur', esconderTip);
  }

  Promise.all([
    fetch('dados/prefeitura.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch('dados/notas.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
  ]).then(function (res) { montar(res[0], res[1] || {}); })
    .catch(function () { $('#atualizado').textContent = 'Não foi possível carregar os dados agora. Tente de novo em instantes.'; });

  function montar(d, notas) {
    var g = d.gastos, t = g.total;
    document.querySelectorAll('[data-ano]').forEach(function (el) { el.textContent = d.ano; });
    var at = new Date(d.atualizado_em);
    $('#atualizado').textContent = 'Atualizado em ' + at.toLocaleDateString('pt-BR') + ' às ' +
      at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) + '.';
    $('#link-empenhos').href = PORTAL + '/execucao/empenhos';

    // KPIs
    var contr = d.contratos, somaContr = contr.reduce(function (a, c) { return a + c.valor_total; }, 0);
    var semLic = contr.filter(function (c) { return c.sem_licitacao; }).length;
    var ncK = (notas && notas.contratos) || {};
    var estimado = contr.filter(function (c) { return ncK[c.id]; }).reduce(function (a, c) { return a + c.valor_total; }, 0);
    var kpis = [
      { v: curto(t.empenhado), l: 'empenhados', s: 'reservados no orçamento em ' + d.ano },
      { v: curto(t.pago), l: 'pagos', s: Math.round(100 * t.pago / t.empenhado) + '% do empenhado já saiu da conta' },
      { v: num.format(contr.length), l: 'contratos assinados', s: 'somando ' + curto(somaContr) + (estimado ? ', dos quais ' + curto(estimado) + ' são valores estimados' : ' em valor registrado') },
      { v: semLic + ' de ' + contr.length, l: 'contratos sem licitação', s: 'por dispensa ou inexigibilidade' }
    ];
    $('#kpis').innerHTML = kpis.map(function (k) {
      return '<div class="kpi"><b>' + esc(k.v) + '</b><span>' + esc(k.l) + '</span><small>' + esc(k.s) + '</small></div>';
    }).join('');

    // Grupos
    var gr = g.grupos;
    var grupos = [
      { k: 'empresas', n: 'Empresas e entidades', s: 'fornecedores, obras, serviços e convênios' },
      { k: 'folha', n: 'Folha de pagamento', s: 'salários e benefícios dos servidores' },
      { k: 'orgaos', n: 'Órgãos públicos e encargos', s: 'INSS, Receita Federal, Justiça, Estado' },
      { k: 'pessoas', n: 'Pessoas físicas', s: (gr.pessoas.quantidade ? num.format(gr.pessoas.quantidade) + ' pessoas: ' : '') + 'serviços, indenizações e ações judiciais' }
    ];
    var maxG = Math.max.apply(null, grupos.map(function (x) { return gr[x.k].empenhado; }));
    var cont = $('#grupos'); cont.innerHTML = '';
    grupos.forEach(function (x) {
      var v = gr[x.k], pe = 100 * v.empenhado / maxG, pp = 100 * v.pago / maxG;
      var row = document.createElement('div'); row.className = 'barra'; row.tabIndex = 0;
      row.innerHTML = '<div class="barra-rot"><strong>' + esc(x.n) + '</strong><small>' + esc(x.s) + '</small></div>' +
        '<div class="barra-trilho"><div class="b-emp" style="width:' + pe + '%"></div><div class="b-pago" style="width:' + pp + '%"></div></div>' +
        '<div class="barra-val"><b>' + curto(v.empenhado) + '</b><small>' + Math.round(100 * v.empenhado / t.empenhado) + '% do total</small></div>';
      ligarTip(row, '<strong>' + esc(x.n) + '</strong><br>Empenhado: ' + brl.format(v.empenhado) + '<br>Liquidado: ' + brl.format(v.liquidado) + '<br>Pago: ' + brl.format(v.pago) + '<br>' + num.format(v.empenhos) + ' empenhos');
      cont.appendChild(row);
    });

    // Meses
    var ms = g.por_mes, maxM = Math.max.apply(null, ms.map(function (m) { return m.empenhado; }));
    var mc = $('#meses'); mc.innerHTML = '';
    mc.setAttribute('aria-label', 'Empenhado por mês: ' + ms.map(function (m) { return MESES[+m.mes.slice(5) - 1] + ' ' + curto(m.empenhado); }).join(', '));
    ms.forEach(function (m) {
      var col = document.createElement('div'); col.className = 'col'; col.tabIndex = 0;
      var nome = MESES[+m.mes.slice(5) - 1];
      col.innerHTML = '<div class="col-area"><div class="col-barra" style="height:' + (100 * m.empenhado / maxM) + '%"></div></div><span>' + nome + '</span>';
      ligarTip(col, '<strong>' + nome + '/' + m.mes.slice(0, 4) + '</strong><br>' + brl.format(m.empenhado) + ' empenhados');
      mc.appendChild(col);
    });

    // Fornecedores
    var forn = g.fornecedores, mostrando = 15;
    var maxF = forn.length ? forn[0].empenhado : 1;
    function desenharForn() {
      var q = semAcento($('#busca-forn').value).trim(), qd = q.replace(/\D/g, '');
      var lista = forn.filter(function (f) {
        if (!q) return true;
        return semAcento(f.nome).indexOf(q) >= 0 || (qd.length >= 4 && f.cnpj.replace(/\D/g, '').indexOf(qd) >= 0);
      });
      var vis = lista.slice(0, q ? 50 : mostrando);
      $('#tab-forn tbody').innerHTML = vis.length ? vis.map(function (f) {
        var pct = f.empenhado > 0 ? Math.round(100 * f.sem_licitacao / f.empenhado) : 0;
        return '<tr><td><div class="f-nome">' + esc(f.nome) + '</div><div class="f-meta">CNPJ ' + esc(f.cnpj) + ' · ' + esc(f.principal) + '</div>' +
          '<div class="mini-trilho" aria-hidden="true"><div style="width:' + (100 * f.empenhado / maxF) + '%"></div></div></td>' +
          '<td class="r">' + curto(f.empenhado) + '</td><td class="r">' + curto(f.pago) + '</td><td class="r">' + (f.sem_licitacao > 0 ? (pct < 1 ? 'menos de 1%' : pct + '%') : '—') + '</td></tr>';
      }).join('') : '<tr><td colspan="4">Nenhuma empresa encontrada com esse nome.</td></tr>';
      var btn = $('#mais-forn');
      btn.hidden = !!q || mostrando >= lista.length;
      btn.textContent = 'Ver mais (' + (lista.length - mostrando) + ' restantes)';
    }
    $('#busca-forn').addEventListener('input', desenharForn);
    $('#mais-forn').addEventListener('click', function () { mostrando += 25; desenharForn(); });
    desenharForn();

    // Contratos
    var nc = (notas && notas.contratos) || {};
    var secs = Array.from(new Set(contr.map(function (c) { return c.secretaria; }))).filter(Boolean).sort();
    $('#filtro-sec').innerHTML += secs.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join('');
    var mostrandoC = 12;
    function desenharContr() {
      var q = semAcento($('#busca-contr').value).trim(), mod = $('#filtro-mod').value, sec = $('#filtro-sec').value;
      var lista = contr.filter(function (c) {
        if (mod === 'sem' && !c.sem_licitacao) return false;
        if (mod === 'com' && c.sem_licitacao) return false;
        if (sec && c.secretaria !== sec) return false;
        if (q && semAcento([c.contratado, c.objeto, c.numero, c.cnpj].join(' ')).indexOf(q) < 0) return false;
        return true;
      });
      var soma = lista.reduce(function (a, c) { return a + c.valor_total; }, 0);
      $('#contagem-contr').textContent = lista.length + (lista.length === 1 ? ' contrato' : ' contratos') + ' · ' + brl.format(soma);
      var btnC = $('#mais-contr');
      btnC.hidden = mostrandoC >= lista.length;
      btnC.textContent = 'Ver mais contratos (' + (lista.length - mostrandoC) + ' restantes)';
      $('#lista-contr').innerHTML = lista.slice(0, mostrandoC).map(function (c) {
        var aditivos = c.ajustes.length;
        var mudou = Math.abs(c.valor_total - c.valor_inicial) > 0.5;
        var selos = '<span class="selo ' + (c.sem_licitacao ? 'selo-sem' : '') + '">' + (c.sem_licitacao ? 'Sem licitação' : 'Com licitação') + '</span>' +
          (aditivos ? '<span class="selo selo-neutro">' + aditivos + (aditivos === 1 ? ' aditivo' : ' aditivos') + '</span>' : '') +
          (c.situacao && c.situacao !== 'Em andamento' ? '<span class="selo selo-neutro">' + esc(c.situacao) + '</span>' : '') +
          (nc[c.id] ? '<span class="selo selo-nota">Valor estimado</span>' : '');
        var aj = aditivos ? '<h4>Aditivos e ajustes</h4><ul class="ajustes">' + c.ajustes.map(function (a) {
          return '<li><b>' + esc(a.tipo || 'Ajuste') + (a.numero ? ' nº ' + esc(a.numero) : '') + '</b> · ' + data(a.data) +
            (a.valor ? ' · ' + brl2.format(a.valor) : '') + (a.movimento ? ' · ' + esc(a.movimento) : '') +
            (a.objeto ? '<br><span>' + esc(a.objeto) + '</span>' : '') + '</li>';
        }).join('') + '</ul>' : '';
        return '<details class="contrato"><summary>' +
          '<div class="c-topo"><span class="c-num">Contrato ' + esc(c.numero) + '</span>' + selos + '</div>' +
          '<div class="c-linha"><div class="c-quem"><strong>' + esc(c.contratado) + '</strong><span>' + esc(c.objeto.length > 150 ? c.objeto.slice(0, 150) + '…' : c.objeto) + '</span></div>' +
          '<div class="c-valor"><b>' + brl.format(c.valor_total) + '</b>' + (mudou ? '<small>inicial ' + brl.format(c.valor_inicial) + '</small>' : '') + '</div></div>' +
          '</summary><div class="c-corpo">' +
          (nc[c.id] ? '<p class="c-nota"><b>Nota do Observatório:</b> ' + esc(nc[c.id]) + '</p>' : '') +
          '<p>' + esc(c.objeto) + '</p>' +
          '<dl><dt>Contratado</dt><dd>' + esc(c.contratado) + (c.cnpj ? ' · CNPJ ' + esc(c.cnpj) : ' · pessoa física') + '</dd>' +
          '<dt>Secretaria</dt><dd>' + esc(c.secretaria || '—') + '</dd>' +
          '<dt>Modalidade</dt><dd>' + esc(c.modalidade || '—') + '</dd>' +
          '<dt>Processo</dt><dd>' + esc(c.processo || '—') + '</dd>' +
          '<dt>Assinatura</dt><dd>' + data(c.assinatura) + '</dd>' +
          '<dt>Vigência</dt><dd>' + data(c.inicio) + ' a ' + data(c.fim) + '</dd>' +
          '<dt>Situação</dt><dd>' + esc(c.situacao || '—') + '</dd>' +
          '<dt>Valor</dt><dd>inicial ' + brl2.format(c.valor_inicial) + ' · atual ' + brl2.format(c.valor_total) + '</dd></dl>' +
          aj +
          '<p class="c-links">' + (c.pdf ? '<a href="' + esc(c.pdf) + '" rel="noopener">Abrir o contrato assinado (PDF) →</a>' : '') +
          '<a href="' + PORTAL + '/licitacoes/contratos" rel="noopener">Ver no Portal da Transparência →</a></p>' +
          '</div></details>';
      }).join('') || '<p>Nenhum contrato com esses filtros.</p>';
    }
    ['#busca-contr', '#filtro-mod', '#filtro-sec'].forEach(function (s) { $(s).addEventListener('input', function () { mostrandoC = 12; desenharContr(); }); });
    $('#mais-contr').addEventListener('click', function () { mostrandoC += 20; desenharContr(); });
    desenharContr();
  }
})();
