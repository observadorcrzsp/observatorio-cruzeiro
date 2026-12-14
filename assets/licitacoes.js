(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var brl2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function curto(v) {
    var a = Math.abs(v);
    if (a >= 1e9) return 'R$ ' + (v / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' bi';
    if (a >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (a >= 1e4) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil';
    return brl.format(v);
  }
  function data(s) { if (!s) return null; var p = s.slice(0, 10).split('-'); if (p.length < 3) return s; return p[2] + '/' + p[1] + '/' + p[0] + (s.length > 10 ? ' às ' + s.slice(11, 16) : ''); }
  function legivel(s) {
    s = String(s || '');
    var letras = s.replace(/[^A-Za-zÀ-ÿ]/g, ''), maius = letras.replace(/[^A-ZÀ-Þ]/g, '');
    if (letras.length > 20 && maius.length / letras.length > 0.7) { s = s.toLowerCase(); s = s.charAt(0).toUpperCase() + s.slice(1); }
    return s;
  }
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function json(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

  var params = new URLSearchParams(location.search);
  var hoje = new Date();
  json('dados/licitacoes-prefeitura-anos.json').then(function (ix) {
    var anos = ix.anos.slice().sort(function (a, b) { return b - a; });
    var pedido = parseInt(params.get('ano'), 10);
    var ano = anos.indexOf(pedido) >= 0 ? pedido : anos[0];
    var sel = $('#sel-ano');
    sel.innerHTML = anos.map(function (a) { return '<option value="' + a + '"' + (a === ano ? ' selected' : '') + '>' + a + '</option>'; }).join('');
    sel.addEventListener('change', function () { location.search = '?ano=' + sel.value; });
    return Promise.all([json('dados/licitacoes-prefeitura-' + ano + '.json'), json('dados/notas.json').catch(function () { return {}; })]);
  }).then(function (r) { montar(r[0], r[1] || {}); })
    .catch(function () { $('#atualizado').textContent = 'Não foi possível carregar os dados agora. Tente de novo em instantes.'; });

  var ORDEM_SIT = { 'Em andamento': 0, 'Suspensa': 1, 'Homologada': 2, 'Deserta': 3, 'Fracassada': 3, 'Revogada': 4, 'Cancelada': 4 };
  var CLASSE_SIT = { 'Em andamento': 'selo-and', 'Homologada': '', 'Revogada': 'selo-sem', 'Cancelada': 'selo-sem', 'Deserta': 'selo-neutro', 'Fracassada': 'selo-neutro', 'Suspensa': 'selo-sem' };

  function montar(d, notas) {
    var L = d.licitacoes;
    document.querySelectorAll('[data-ano]').forEach(function (el) { el.textContent = d.ano; });
    document.title = 'Licitações ' + d.ano + ' · Observatório Cidadão de Cruzeiro';
    var at = new Date(d.atualizado_em);
    $('#atualizado').textContent = 'Atualizado em ' + at.toLocaleDateString('pt-BR') + ' às ' + at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) + '.';

    // Resumo
    var abertas = L.filter(function (x) { return x.situacao === 'Em andamento'; });
    var hom = L.filter(function (x) { return x.situacao === 'Homologada'; });
    var desfeitas = L.filter(function (x) { return x.situacao === 'Revogada' || x.situacao === 'Cancelada'; });
    var comAmbos = hom.filter(function (x) { return x.valor_homologado && x.valor_estimado; });
    var est = comAmbos.reduce(function (a, x) { return a + x.valor_estimado; }, 0);
    var fech = comAmbos.reduce(function (a, x) { return a + x.valor_homologado; }, 0);
    var kpis = [
      { v: L.length, l: 'licitações em ' + d.ano, s: 'somando ' + curto(L.reduce(function (a, x) { return a + (x.valor_estimado || 0); }, 0)) + ' em valor estimado' },
      { v: abertas.length, l: 'em andamento', s: abertas.length ? 'disputas ainda abertas ou sem resultado' : 'nenhuma aberta agora' },
      { v: hom.length, l: 'homologadas', s: est ? 'fechadas por ' + curto(fech) + ', ' + Math.round(100 * (1 - fech / est)) + '% abaixo do estimado' : 'com resultado confirmado' },
      { v: desfeitas.length, l: 'revogadas ou canceladas', s: 'desfeitas antes do fim' }
    ];
    $('#kpis').innerHTML = kpis.map(function (k) { return '<div class="kpi"><b>' + esc(k.v) + '</b><span>' + esc(k.l) + '</span><small>' + esc(k.s) + '</small></div>'; }).join('');

    // Filtros
    function opcoes(sel, campo) {
      var vals = Array.from(new Set(L.map(function (x) { return x[campo]; }))).filter(Boolean).sort();
      $(sel).innerHTML += vals.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join('');
    }
    opcoes('#f-sec', 'secretaria'); opcoes('#f-tipo', 'tipo');
    var sit = '', mostrando = 15;
    document.querySelectorAll('#abas-sit button').forEach(function (b) {
      b.addEventListener('click', function () {
        sit = b.getAttribute('data-sit');
        document.querySelectorAll('#abas-sit button').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        mostrando = 15; desenhar();
      });
    });
    ['#busca', '#f-sec', '#f-tipo', '#f-ord'].forEach(function (s) { $(s).addEventListener('input', function () { mostrando = 15; desenhar(); }); });
    $('#mais').addEventListener('click', function () { mostrando += 20; desenhar(); });
    var nl = (notas && notas.licitacoes) || {};

    function chaveData(x) { return x.datas.homologacao || x.datas.julgamento || x.datas.propostas_ate || x.datas.processo || ''; }
    function ordenar(a, b) {
      var o = $('#f-ord').value;
      if (o === 'valor') return (b.valor_homologado || b.valor_estimado || 0) - (a.valor_homologado || a.valor_estimado || 0);
      if (o === 'recentes') return chaveData(b) < chaveData(a) ? -1 : 1;
      var sa = ORDEM_SIT[a.situacao] == null ? 3 : ORDEM_SIT[a.situacao], sb = ORDEM_SIT[b.situacao] == null ? 3 : ORDEM_SIT[b.situacao];
      if (sa !== sb) return sa - sb;
      if (a.situacao === 'Em andamento') {
        var agora = hoje.toISOString().slice(0, 16).replace('T', ' ');
        var fa = (a.datas.propostas_ate || '') >= agora, fb = (b.datas.propostas_ate || '') >= agora;
        if (fa !== fb) return fa ? -1 : 1;
        return fa ? ((a.datas.propostas_ate || '9') < (b.datas.propostas_ate || '9') ? -1 : 1) : ((b.datas.propostas_ate || '') < (a.datas.propostas_ate || '') ? -1 : 1);
      }
      return chaveData(b) < chaveData(a) ? -1 : 1;
    }

    function linhaDoTempo(x) {
      var passos = [
        { n: 'Processo aberto', d: x.datas.processo },
        { n: 'Propostas até', d: x.datas.propostas_ate },
        { n: 'Julgamento', d: x.datas.julgamento },
        { n: x.situacao === 'Revogada' || x.situacao === 'Cancelada' ? x.situacao : 'Homologação', d: x.situacao === 'Revogada' || x.situacao === 'Cancelada' ? null : x.datas.homologacao, fim: x.situacao === 'Revogada' || x.situacao === 'Cancelada' },
        { n: 'Contrato assinado', d: x.contratos.length ? x.contratos.map(function (c) { return c.assinatura; }).sort()[0] : null }
      ];
      return '<ol class="tempo">' + passos.map(function (p) {
        var feito = !!p.d || p.fim;
        var futuro = p.d && new Date(p.d.replace(' ', 'T')) > hoje;
        return '<li class="' + (p.fim ? 'parou' : feito ? (futuro ? 'agendado' : 'feito') : '') + '"><span>' + esc(p.n) + '</span><b>' + (p.d ? esc(data(p.d)) : p.fim ? 'parou aqui' : '—') + '</b></li>';
      }).join('') + '</ol>';
    }

    function desenhar() {
      var q = semAcento($('#busca').value).trim(), sec = $('#f-sec').value, tipo = $('#f-tipo').value;
      var lista = L.filter(function (x) {
        if (sit === '_fim' && !(x.situacao === 'Revogada' || x.situacao === 'Cancelada')) return false;
        if (sit && sit !== '_fim' && x.situacao !== sit) return false;
        if (sec && x.secretaria !== sec) return false;
        if (tipo && x.tipo !== tipo) return false;
        if (q && semAcento([x.objeto, x.edital, x.processo, x.vencedores.map(function (v) { return v.nome + ' ' + (v.cnpj || ''); }).join(' ')].join(' ')).indexOf(q) < 0) return false;
        return true;
      }).sort(ordenar);
      $('#contagem').textContent = lista.length + (lista.length === 1 ? ' licitação' : ' licitações') + ' · ' + brl.format(lista.reduce(function (a, x) { return a + (x.valor_estimado || 0); }, 0)) + ' estimados';
      $('#mais').hidden = mostrando >= lista.length;
      $('#mais').textContent = 'Ver mais (' + Math.max(0, lista.length - mostrando) + ' restantes)';
      $('#lista-lic').innerHTML = lista.slice(0, mostrando).map(function (x) {
        var desconto = x.valor_homologado && x.valor_estimado ? Math.round(100 * (1 - x.valor_homologado / x.valor_estimado)) : null;
        var futuroP = x.datas.propostas_ate && new Date(x.datas.propostas_ate.replace(' ', 'T')) > hoje;
        var prazo = x.situacao === 'Em andamento' && x.datas.propostas_ate ? '<span class="selo ' + (futuroP ? 'selo-and' : 'selo-neutro') + '">' + (futuroP ? 'Propostas até ' : 'Propostas encerradas em ') + esc(data(x.datas.propostas_ate)) + (futuroP ? '' : ', sem resultado publicado') + '</span>' : '';
        var obj = legivel(x.objeto);
        var venc = x.vencedores.length ? x.vencedores.slice(0, 2).map(function (v) { return esc(v.nome); }).join(', ') + (x.vencedores.length > 2 ? ' e mais ' + (x.vencedores.length - 2) : '') : '';
        var valor = x.valor_homologado
          ? '<b>' + brl.format(x.valor_homologado) + '</b><small>estimado ' + brl.format(x.valor_estimado) + (desconto != null ? ' · ' + (desconto >= 0 ? desconto + '% abaixo' : Math.abs(desconto) + '% acima') : '') + '</small>'
          : '<b>' + brl.format(x.valor_estimado || 0) + '</b><small>valor estimado</small>';
        var nota = nl[x.id] ? '<p class="c-nota"><b>Nota do Observatório:</b> ' + esc(nl[x.id]) + '</p>' : '';
        var docs = x.anexos.length ? '<h4>Documentos (' + x.anexos.length + ')</h4><ul class="docs">' + x.anexos.map(function (a) {
          return '<li><a href="' + esc(a.url) + '" rel="noopener">' + esc(a.nome) + '</a>' + (a.data ? ' <small>' + esc(data(a.data)) + '</small>' : '') + '</li>';
        }).join('') + '</ul>' : '<p class="nota-mini">Nenhum documento publicado no portal.</p>';
        var vs = x.vencedores.length ? '<h4>Vencedores</h4><ul class="ajustes">' + x.vencedores.map(function (v) {
          return '<li><b>' + esc(v.nome) + '</b>' + (v.cnpj ? ' · CNPJ ' + esc(v.cnpj) : v.pessoa_fisica ? ' · pessoa física' : '') + ' · ' + brl2.format(v.valor) + '</li>';
        }).join('') + '</ul>' : '';
        var cs = x.contratos.length ? '<h4>Contratos assinados</h4><ul class="ajustes">' + x.contratos.map(function (c) {
          return '<li><b>Contrato ' + esc(c.numero) + '</b> · ' + esc(c.contratado) + ' · ' + brl2.format(c.valor_total) + (c.pdf ? ' · <a href="' + esc(c.pdf) + '" rel="noopener">PDF</a>' : '') + '</li>';
        }).join('') + '</ul>' : '';
        return '<details class="contrato"><summary>' +
          '<div class="c-topo"><span class="c-num">Edital ' + esc(x.edital) + '</span><span class="selo ' + (CLASSE_SIT[x.situacao] || 'selo-neutro') + '">' + esc(x.situacao) + '</span>' +
          '<span class="selo selo-neutro">' + esc(x.tipo || '') + '</span>' + prazo + (nl[x.id] ? '<span class="selo selo-nota">Nota do Observatório</span>' : '') + '</div>' +
          '<div class="c-linha"><div class="c-quem"><strong>' + esc(obj.length > 170 ? obj.slice(0, 170) + '…' : obj) + '</strong>' +
          '<span>' + esc(x.secretaria) + (venc ? ' · Vencedor: ' + venc : '') + '</span></div>' +
          '<div class="c-valor">' + valor + '</div></div></summary>' +
          '<div class="c-corpo">' + nota + linhaDoTempo(x) +
          '<p>' + esc(obj) + '</p>' +
          '<dl><dt>Edital</dt><dd>' + esc(x.edital) + ' · ' + esc(x.modalidade || '') + '</dd>' +
          '<dt>Processo</dt><dd>' + esc(x.processo) + '</dd>' +
          '<dt>Secretaria</dt><dd>' + esc(x.secretaria) + '</dd>' +
          '<dt>Situação</dt><dd>' + esc(x.situacao_detalhe || x.situacao) + '</dd>' +
          '<dt>Lei</dt><dd>' + esc(x.lei || '—') + '</dd></dl>' +
          vs + cs + docs +
          '<p class="c-links"><a href="https://pmcruzeiro.geosiap.net.br/portal-transparencia/licitacoes/processo/' + esc(x.id) + '" rel="noopener">Ver no Portal da Transparência →</a></p>' +
          '</div></details>';
      }).join('') || '<p>Nenhuma licitação com esses filtros.</p>';
    }
    desenhar();
  }
})();
