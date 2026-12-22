// Empresas com mais contratos: em todos os anos (dados/contratos-ranking.json) ou só no ano escolhido
(function () {
  var RANK = null, estado = { modo: 'todos', ano: null, lista: [], notas: {}, el: null, orgao: null };
  function v(x) { return x >= 1e6 ? 'R$ ' + (x / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : 'R$ ' + Math.round(x / 1e3).toLocaleString('pt-BR') + ' mil'; }
  function e(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); }
  function doAno() {
    var por = {};
    estado.lista.forEach(function (c) {
      var k = c.cnpj || c.contratado; if (!k) return;
      var p = por[k] || (por[k] = { nome: c.contratado, valor: 0, n: 0, sem: 0 });
      p.valor += c.valor_total || 0; p.n++; if (c.sem_licitacao === true) p.sem++; if (estado.notas[c.id]) p.estimado = true;
    });
    return Object.keys(por).map(function (k) { return por[k]; }).sort(function (a, b) { return b.n - a.n || b.valor - a.valor; }).slice(0, 5);
  }
  function desenhar() {
    var el = estado.el, r = RANK && RANK[estado.orgao], todos = estado.modo === 'todos' && r;
    var top = todos ? r.empresas.slice(0, 5) : doAno();
    var desde = r ? r.desde : null;
    var tabs = '<div class="tc-tabs" role="tablist">' + (r ? '<button type="button" data-m="todos" aria-selected="' + !!todos + '">Desde ' + desde + '</button>' : '') + '<button type="button" data-m="ano" aria-selected="' + !todos + '">Só em ' + estado.ano + '</button></div>';
    var max = top.length ? top[0].n : 1;
    var corpo = (!top.length || top[0].n < 2) ? '<p class="nota-mini">Em ' + estado.ano + ' nenhuma empresa assinou mais de um contrato.</p>' : top.map(function (p, i) {
      var det = todos ? '<div class="tc-det" hidden><ul>' + p.contratos.map(function (c) {
        return '<li><b>' + c.ano + '</b> · Contrato ' + e(c.numero) + ' · ' + v(c.valor) + (c.sem_licitacao === true ? ' · <span class="tc-sem">sem licitação</span>' : '') + '<br><span>' + e(c.objeto) + '</span>' + (c.pdf ? ' <a href="' + e(c.pdf) + '" rel="noopener">PDF →</a>' : '') + '</li>';
      }).join('') + '</ul></div>' : '';
      var info = v(p.valor) + ' no total' + (todos ? ' · ' + (p.anos.length === 1 ? 'em ' + p.anos[0] : 'de ' + p.anos[0] + ' a ' + p.anos[p.anos.length - 1]) : '') + (p.sem ? ' · ' + p.sem + ' sem licitação' : '') + (p.estimado ? ' · <b class="tc-est">inclui valor estimado: só recebe se a ação der resultado</b>' : '');
      return '<div class="tc-item"><button type="button" class="tc-lin" data-i="' + i + '" data-nome="' + e(p.nome) + '" aria-expanded="false"><span class="tc-nome">' + e(p.nome) + ' <small>' + info + '</small></span><span class="tc-bar"><span style="width:' + (100 * p.n / max).toFixed(1) + '%"></span></span><span class="tc-val">' + p.n + (p.n === 1 ? ' contrato' : ' contratos') + '</span></button>' + det + '</div>';
    }).join('');
    el.hidden = false;
    el.innerHTML = '<div class="tc-cab"><h3>As 5 empresas com mais contratos</h3>' + tabs + '</div><p class="nota-mini">' +
      (todos ? 'Todos os contratos assinados desde ' + desde + (estado.orgao === 'saae' ? ', primeiro ano com contratos do SAAE nos arquivos públicos' : '') + '. Clique numa empresa para ver a lista.' : 'Contratos assinados em ' + estado.ano + ' (empate desempatado pelo valor). Clique numa empresa para filtrar a lista abaixo.') +
      ' Valores com aditivos, sem correção pela inflação.</p>' + corpo;
    el.querySelectorAll('.tc-tabs button').forEach(function (b) { b.addEventListener('click', function () { estado.modo = b.getAttribute('data-m'); desenhar(); }); });
    el.querySelectorAll('.tc-lin').forEach(function (b) {
      b.addEventListener('click', function () {
        if (todos) {
          var d = b.nextElementSibling, ab = d.hidden; d.hidden = !ab; b.setAttribute('aria-expanded', ab);
        } else {
          var inp = document.getElementById('busca-contr'); inp.value = b.getAttribute('data-nome');
          inp.dispatchEvent(new Event('input')); inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    });
  }
  window.topContratos = function (lista, el, notas, ano) {
    if (!el) return;
    estado.el = el; estado.lista = lista || []; estado.notas = notas || {};
    estado.orgao = el.getAttribute('data-orgao');
    var sel = document.getElementById('sel-ano');
    estado.ano = ano || (sel && sel.value) || new Date().getFullYear();
    if (RANK) return desenhar();
    fetch('dados/contratos-ranking.json?' + Date.now()).then(function (r) { return r.json(); }).then(function (d) { RANK = d; desenhar(); }).catch(function () { desenhar(); });
  };
})();
