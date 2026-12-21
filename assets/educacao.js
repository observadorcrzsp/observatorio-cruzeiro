(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function curto(v) {
    var a = Math.abs(v);
    if (a >= 1e6) return 'R$ ' + (v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
    if (a >= 1e4) return 'R$ ' + (v / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil';
    return brl.format(v);
  }
  // Cartão de número. nivel: 'alerta' (vermelho: abaixo do mínimo legal ou da meta) ou 'atencao' (laranja: ponto de atenção).
  function kh(k) {
    var cls = k.nivel === 'alerta' || k.alerta ? ' kpi-alerta' : (k.nivel === 'atencao' ? ' kpi-atencao' : '');
    return '<div class="kpi' + cls + '"><b>' + (k.html ? k.v : esc(k.v)) + '</b><span>' + esc(k.l) + '</span><small>' + esc(k.s) + '</small></div>';
  }
  function pctf(v) { return v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + '%'; }
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function cnpj(d) { return d && d.length === 14 ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5') : ''; }

  // Tooltip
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

  // Cores fixas por categoria (paleta validada para daltonismo); "Outras" sempre cinza.
  var CINZA = '#B8B3AE';
  var COR = {
    'FUNDEB': '#257de0', 'Recursos próprios do município': '#f47230', 'Salário-educação (federal)': '#00b894',
    'Outros repasses federais': '#f2a600', 'Repasses do Estado': '#ee7fac', 'Emendas parlamentares': '#6a4ce2', 'Outras fontes': CINZA,
    'Folha de pagamento': '#257de0', 'Merenda': '#f47230', 'Auxílios dos servidores (alimentação e transporte)': '#00b894',
    'Transporte escolar': '#f2a600', 'Material de consumo': '#ee7fac', 'Serviços contratados': '#6a4ce2',
    'Obras, reformas e manutenção de prédios': '#008a17', 'Equipamentos e mobiliário': '#ec4647', 'Repasses a entidades': '#8a6d3b', 'Formação de professores': '#1d1d1b', 'Software e sistemas': '#0f6e8c', 'Material didático e apostilas': '#c2185b', 'Uniformes e kits escolares': '#9c6b00', 'Outras despesas': CINZA,
    'Profissionais do magistério': '#257de0', 'Demais despesas': '#f47230',
    'Salários e encargos': '#257de0', 'Vale-alimentação e vale-transporte': '#00b894', 'Transporte escolar e veículos': '#f2a600',
    'Obras e manutenção de prédios': '#008a17', 'Mobiliário e equipamentos': '#ec4647', 'Software e plataformas digitais': '#6a4ce2',
    'Material didático, uniformes e formação': '#ee7fac', 'Contas, consumo e serviços gerais': '#8a6d3b', 'Entidades conveniadas (APAE, creches)': '#1d1d1b'
  };
  var ORDEM_GRUPO = ['Salários e encargos', 'Vale-alimentação e vale-transporte', 'Merenda', 'Transporte escolar e veículos', 'Obras e manutenção de prédios', 'Mobiliário e equipamentos', 'Software e plataformas digitais', 'Material didático, uniformes e formação', 'Contas, consumo e serviços gerais', 'Entidades conveniadas (APAE, creches)'];
  function porGrupo(itens) {
    var m = {};
    itens.forEach(function (i) { var g = i.grupo || i.nome; var o = m[g] || (m[g] = { nome: g, empenhado: 0, liquidado: 0, pago: 0 }); o.empenhado += i.empenhado; o.liquidado += i.liquidado || 0; o.pago += i.pago || 0; });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.empenhado - a.empenhado; });
  }
  function detalhado(itens) {
    var ord = function (g) { var k = ORDEM_GRUPO.indexOf(g); return k < 0 ? 99 : k; };
    return itens.slice().sort(function (a, b) { return ord(a.grupo) - ord(b.grupo) || b.empenhado - a.empenhado; });
  }

  function comEdu() {
    if (window.PESSOAL_EDU && $('#com-edu')) {
      var cc = PESSOAL_EDU.cargos.filter(function (c) { return /comissão/.test(c.tipo || ''); });
      var nomes = { 'ASSESSOR DE SECRETARIO': 'Assessor de Secretário', 'DIRETOR': 'Diretor de departamento', 'SUBSECRETARIO': 'Subsecretário', 'SECRETARIO': 'Secretário(a)', 'CHEFE DE GABINETE': 'Chefe de gabinete' };
      $('#com-edu').innerHTML = '<ul class="lista-num">' + cc.map(function (c) { return '<li><span>' + esc(nomes[c.cargo] || c.cargo) + '</span><b>' + c.total + '</b></li>'; }).join('') + '<li class="tot"><span>Total</span><b>' + cc.reduce(function (a, c) { return a + c.total; }, 0) + '</b></li></ul>';
      $('#nota-com-edu').innerHTML = 'Comissionados: cadastro de servidores ativos do Portal da Transparência (' + esc(PESSOAL_EDU.competencia) + '), lotados em unidades da educação. O(a) Secretário(a) de Educação pode estar lotado(a) em outro órgão. Os salários dos comissionados estão dentro de "Vencimentos (efetivos e comissionados)": nos dados entregues ao TCE, a Prefeitura não separa os dois. Diretores e coordenadores das escolas não entram aqui: desde a Lei 5.519/2025 são cargos efetivos, por concurso.';
    }
  }
  function pizza(sel, itens, titulo) {
    var box = $(sel); box.innerHTML = '';
    var lista = itens.filter(function (i) { return i.empenhado > 0.5; });
    var total = lista.reduce(function (a, i) { return a + i.empenhado; }, 0);
    if (!total) return;
    var R = 110, r = 68, cx = 120, cy = 120, ang = -Math.PI / 2;
    function pct(v) { var p = 100 * v / total; return (p < 1 ? p.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : Math.round(p)) + '%'; }
    var svg = '<svg viewBox="0 0 240 240" class="pizza-svg" role="img" aria-label="' + esc(titulo + ': ' + lista.map(function (x) { return x.nome + ' ' + pct(x.empenhado); }).join(', ')) + '">';
    lista.forEach(function (x, k) {
      var a0 = ang, a1 = ang + 2 * Math.PI * x.empenhado / total; ang = a1;
      var large = a1 - a0 > Math.PI ? 1 : 0;
      var p = function (rad, a) { return (cx + rad * Math.cos(a)).toFixed(2) + ' ' + (cy + rad * Math.sin(a)).toFixed(2); };
      var d = (a1 - a0 >= 2 * Math.PI - 1e-6)
        ? 'M ' + p(R, 0) + ' A ' + R + ' ' + R + ' 0 1 1 ' + p(R, Math.PI) + ' A ' + R + ' ' + R + ' 0 1 1 ' + p(R, 0) + ' M ' + p(r, 0) + ' A ' + r + ' ' + r + ' 0 1 0 ' + p(r, Math.PI) + ' A ' + r + ' ' + r + ' 0 1 0 ' + p(r, 0) + ' Z'
        : 'M ' + p(R, a0) + ' A ' + R + ' ' + R + ' 0 ' + large + ' 1 ' + p(R, a1) + ' L ' + p(r, a1) + ' A ' + r + ' ' + r + ' 0 ' + large + ' 0 ' + p(r, a0) + ' Z';
      svg += '<path d="' + d + '" fill="' + (COR[x.nome] || CINZA) + '" stroke="#fff" stroke-width="2" data-k="' + k + '" tabindex="0"></path>';
    });
    svg += '<text x="120" y="114" text-anchor="middle" class="pz-total">' + esc(curto(total)) + '</text><text x="120" y="136" text-anchor="middle" class="pz-rot">empenhados</text></svg>';
    var leg = '<ul class="pizza-leg">' + lista.map(function (x, k) {
      return '<li data-k="' + k + '"><i style="background:' + (COR[x.nome] || CINZA) + '"></i><span class="pl-nome">' + esc(x.nome) + '</span><b>' + pct(x.empenhado) + '</b><small>' + curto(x.empenhado) + '</small></li>';
    }).join('') + '</ul>';
    box.innerHTML = '<div class="pizza-wrap">' + svg + leg + '</div>';
    lista.forEach(function (x, k) {
      var html = '<strong>' + esc(x.nome) + '</strong><br>' + pct(x.empenhado) + ' do total<br>Empenhado: ' + brl.format(x.empenhado) + '<br>Liquidado: ' + brl.format(x.liquidado) + '<br>Pago: ' + brl.format(x.pago);
      box.querySelectorAll('[data-k="' + k + '"]').forEach(function (el) {
        ligarTip(el, html);
        el.addEventListener('mouseenter', function () { box.classList.add('foco'); box.querySelectorAll('[data-k="' + k + '"]').forEach(function (e) { e.classList.add('ativo'); }); });
        el.addEventListener('mouseleave', function () { box.classList.remove('foco'); box.querySelectorAll('.ativo').forEach(function (e) { e.classList.remove('ativo'); }); });
      });
    });
  }

  function barras(sel, itens, total, semPago) {
    var cont = $(sel); cont.innerHTML = '';
    var lista = itens.filter(function (i) { return i.empenhado > 0.5 || i.pago > 0.5; });
    var max = Math.max.apply(null, lista.map(function (i) { return Math.max(i.empenhado, i.pago || 0); }).concat([1]));
    lista.forEach(function (i) {
      var row = document.createElement('div'); row.className = 'barra'; row.tabIndex = 0;
      row.innerHTML = '<div class="barra-rot"><strong>' + (i.grupo ? '<i class="dot-g" style="background:' + (COR[i.grupo] || CINZA) + '"></i>' : '') + esc(i.nome) + '</strong>' + (i.grupo ? '<div class="f-meta">' + esc(i.grupo) + '</div>' : '') + '</div>' +
        '<div class="barra-trilho"><div class="b-emp" style="width:' + (100 * i.empenhado / max) + '%"></div>' +
        (semPago ? '' : '<div class="b-pago" style="width:' + (100 * i.pago / max) + '%"></div>') + '</div>' +
        '<div class="barra-val"><b>' + curto(i.empenhado) + '</b><small>' + (total ? Math.round(1000 * i.empenhado / total) / 10 : 0).toLocaleString('pt-BR') + '% do total</small></div>';
      ligarTip(row, '<strong>' + esc(i.nome) + '</strong><br>Empenhado: ' + brl.format(i.empenhado) +
        (semPago ? '' : '<br>Liquidado: ' + brl.format(i.liquidado) + '<br>Pago: ' + brl.format(i.pago)));
      cont.appendChild(row);
    });
  }

  // Índices oficiais do TCE (relatórios de instrução de dezembro, ou o mais recente do ano). Atualizados à mão, com a fonte.
  var TCE = {
    2023: { mes: 'dezembro de 2023', doc: 'https://audesp.tce.sp.gov.br/instrucoes/15554735.pdf', ens_liq: 35.4859, ens_pago: 28.7464, fundeb: 86.5829, sau_liq: 37.7985 },
    2024: { mes: 'dezembro de 2024', doc: 'https://audesp.tce.sp.gov.br/instrucoes/17113226.pdf', ens_liq: 30.1826, ens_pago: 24.9559, fundeb: 72.4506, sau_liq: 31.6814 },
    2025: { mes: 'dezembro de 2025', doc: 'https://audesp.tce.sp.gov.br/instrucoes/18905608.pdf', ens_liq: 28.3217, ens_pago: 24.3010, fundeb: 69.1211, sau_liq: 31.6107,
      nota: 'O TCE registrou que o município não atendeu ao art. 26 da Lei 14.113/2020 (mínimo de 70% do FUNDEB nos profissionais da educação).',
      fundeb_receita: 52842911.39, fundeb_prof: 36525577.38 },
    2026: { mes: 'outubro de 2026', doc: 'https://audesp.tce.sp.gov.br/instrucoes/19988051.pdf', ens_liq: 25.65, ens_pago: 23.98, fundeb: 75.09, sau_liq: 35.3, parcial: true,
      nota: 'Nos alertas de janeiro a julho de 2026, o TCE apontou aplicação no ensino abaixo de 25%.' }
  };
  function indices(ano) {
    var ix = TCE[ano];
    if (ix) {
      var ok = function (v, m) { return v >= m ? 'cumpre o mínimo de ' + m + '%' : 'abaixo do mínimo de ' + m + '%'; };
      $('#kpis-tce').innerHTML = [
        { v: pctf(ix.ens_liq), l: 'no ensino (liquidado)', s: ok(ix.ens_liq, 25), alerta: ix.ens_liq < 25 },
        { v: pctf(ix.ens_pago), l: 'no ensino (pago)', s: 'quanto de fato saiu da conta' + (ix.ens_pago < 25 ? ': abaixo de 25%. O mínimo legal é medido pelo liquidado, mas o restante fica como dívida para o ano seguinte' : ''), alerta: ix.ens_pago < 25 },
        { v: pctf(ix.fundeb), l: 'do FUNDEB nos profissionais', s: ok(ix.fundeb, 70), alerta: ix.fundeb < 70 }
      ].map(kh).join('');
      $('#nota-tce').innerHTML = (ix.nota ? '<b>' + esc(ix.nota) + '</b> ' : '') + 'Fonte: relatório de instrução do TCE-SP sobre a Prefeitura, posição de ' + esc(ix.mes) + '. <a href="' + ix.doc + '" rel="noopener">Ver documento</a>.';
    } else {
      $('#kpis-tce').hidden = true;
      $('#nota-tce').textContent = 'Ainda não incluímos os índices oficiais do TCE para ' + ano + '.';
    }
    var anos = Object.keys(TCE).sort();
    var cel = function (v, m) { return '<td class="r' + (v < m ? ' abaixo' : '') + '">' + pctf(v) + '</td>'; };
    $('#tab-tce').innerHTML = '<thead><tr><th>Ano</th><th class="r">Ensino, liquidado<br><small>mín. 25%</small></th><th class="r">Ensino, pago<br><small>mín. 25%</small></th><th class="r">FUNDEB nos profissionais<br><small>mín. 70%</small></th><th class="r">Saúde, liquidado<br><small>mín. 15%</small></th></tr></thead><tbody>' +
      anos.map(function (a) { var x = TCE[a]; return '<tr><td><a href="' + x.doc + '" rel="noopener">' + a + (x.parcial ? '*' : '') + '</a></td>' + cel(x.ens_liq, 25) + cel(x.ens_pago, 25) + cel(x.fundeb, 70) + cel(x.sau_liq, 15) + '</tr>'; }).join('') +
      '</tbody>';
  }

  // Referências: Brasil e meta nacional (INEP/MEC, Ideb 2023); níveis do SAEB usados pelo Todos Pela Educação, QEdu e Saresp.
  var REF = {
    iniciais: { brasil: 6.3, publica: 6.1, meta: 6.0, serie: '5º ano', lp: [150, 200], mt: [175, 225] },
    finais: { brasil: 5.3, publica: 5.0, meta: 5.5, serie: '9º ano', lp: [200, 275], mt: [225, 300] }
  };
  function nivel(v, faixa) {
    if (v == null) return '';
    return v >= faixa[1] ? 'nv-adequado' : (v >= faixa[0] ? 'nv-basico' : 'nv-insuf');
  }

  function ideb(dados) {
    var nomeBonito = function (n) {
      return n.replace(/^ESCOLA MUNICIPAL /, '').replace(/ EMEIEF$/, '').toLowerCase().replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); })
        .replace(/\b(De|Da|Do|Dos|Das|E)\b/g, function (w) { return w.toLowerCase(); }).replace(/\bProfa?\b|\bProfessora?\b/g, function (w) { return w; });
    };
    var fmt = function (v) { return v == null ? '<span class="sem">—</span>' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); };
    var U = dados.ultimo || 2025, P = U - 2, PP = U - 4, A3 = U - 6;
    function desenhar(e) {
      var et = dados.etapas[e];
      var mun = et.escolas.filter(function (x) { return x.rede === 'Municipal' && (x.ideb[U] != null || x.ideb[P] != null || x.ideb[PP] != null); });
      var est = et.escolas.filter(function (x) { return x.rede === 'Estadual' && x.ideb[U] != null; });
      var media = function (l) { var v = l.map(function (x) { return x.ideb[U]; }).filter(function (v) { return v != null; }); return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : null; };
      var aten = mun.filter(function (x) { var a = x.ideb[U], b = x.ideb[PP]; return a != null && (a < 5.5 || (b != null && b - a >= 0.5)); });
      var comNota = mun.filter(function (x) { return x.ideb[U] != null; });
      var naMeta = comNota.filter(function (x) { return x.ideb[U] >= REF[e].meta; });
      var acimaPub = comNota.filter(function (x) { return x.ideb[U] >= REF[e].publica; });
      var mm = media(mun), me = media(est), r1 = function (v) { return Math.round(v * 10) / 10; };
      $('#kpis-ideb').innerHTML = [
        { nivel: mm != null && mm < REF[e].publica ? 'alerta' : '', v: mm != null ? fmt(r1(mm)) : '—', l: 'IDEB médio das escolas municipais (' + U + ')', s: 'Brasil, rede pública: ' + fmt(REF[e].publica) + ' · Brasil, todas as redes: ' + fmt(REF[e].brasil) + (me != null ? ' · estaduais da cidade: ' + fmt(r1(me)) : '') },
        { v: acimaPub.length + ' de ' + comNota.length, l: 'escolas no nível da rede pública do Brasil ou acima', s: 'IDEB de ' + fmt(REF[e].publica) + ' ou mais em ' + U },
        { v: naMeta.length + ' de ' + comNota.length, l: 'escolas na meta nacional', s: 'meta do PNE: ' + fmt(REF[e].meta) },
        { nivel: aten.length ? 'atencao' : '', v: String(aten.length), l: 'escolas precisam de atenção', s: 'IDEB abaixo de 5,5 ou em queda desde ' + PP }
      ].map(function (k) { k.html = true; return kh(k); }).join('');
      mun.sort(function (a, b) { return (b.ideb[U] || 0) - (a.ideb[U] || 0); });
      $('#tab-ideb').innerHTML = '<thead><tr><th>Escola</th><th class="r">' + A3 + '</th><th class="r">' + PP + '</th><th class="r">' + P + '</th><th class="r">' + U + '</th><th class="r">Meta 2021</th><th class="r">Português<br><small>SAEB ' + U + '</small></th><th class="r">Matemática<br><small>SAEB ' + U + '</small></th><th>Situação</th></tr></thead><tbody>' +
        mun.map(function (x) {
          var a = x.ideb[U], b = x.ideb[P];
          var sit = a == null ? '<span class="sem">sem nota em ' + U + '</span>' : (aten.indexOf(x) >= 0 ? '<span class="tag tag-ruim">Precisa de atenção</span>' : (a >= 6.5 ? '<span class="tag tag-bom">Destaque</span>' : '<span class="tag">Estável</span>'));
          var seta = (a != null && b != null) ? (a - b >= 0.2 ? ' <span class="sobe">▲</span>' : (b - a >= 0.2 ? ' <span class="desce">▼</span>' : '')) : '';
          return '<tr><td><div class="f-nome">' + esc(nomeBonito(x.nome)) + '</div></td><td class="r">' + fmt(x.ideb[A3]) + '</td><td class="r">' + fmt(x.ideb[PP]) + '</td><td class="r">' + fmt(x.ideb[P]) +
            '</td><td class="r"><b>' + fmt(a) + '</b>' + seta + '</td><td class="r">' + fmt(x.meta[2021]) + '</td><td class="r ' + nivel(x.port, REF[e].lp) + '">' + (x.port != null ? Math.round(x.port) : '—') + '</td><td class="r ' + nivel(x.mat, REF[e].mt) + '">' + (x.mat != null ? Math.round(x.mat) : '—') + '</td><td>' + sit + '</td></tr>';
        }).join('') +
        '<tr class="ref"><td>Brasil, rede pública (' + U + ')</td><td></td><td></td><td></td><td class="r"><b>' + fmt(REF[e].publica) + '</b></td><td class="r">' + fmt(REF[e].meta) + '<br><small>meta nacional</small></td><td class="r"><small>adequado: ' + REF[e].lp[1] + '+</small></td><td class="r"><small>adequado: ' + REF[e].mt[1] + '+</small></td><td></td></tr>' +
        '<tr class="ref"><td>Brasil, todas as redes (' + U + ')</td><td></td><td></td><td></td><td class="r"><b>' + fmt(REF[e].brasil) + '</b></td><td></td><td></td><td></td><td></td></tr></tbody>';
      $('#ref-ideb').innerHTML = '<b>Como ler as notas do SAEB (' + REF[e].serie + '):</b> ' +
        '<span class="nv nv-adequado">Adequado</span> português ' + REF[e].lp[1] + '+ e matemática ' + REF[e].mt[1] + '+ · ' +
        '<span class="nv nv-basico">Básico</span> português ' + REF[e].lp[0] + ' a ' + (REF[e].lp[1] - 1) + ', matemática ' + REF[e].mt[0] + ' a ' + (REF[e].mt[1] - 1) + ' · ' +
        '<span class="nv nv-insuf">Insuficiente</span> abaixo disso. A nota é a média dos alunos da escola: "adequado" quer dizer que o aluno médio aprendeu o esperado para a série, não que todos aprenderam.';
    }
    document.querySelectorAll('#abas-ideb [role=tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('#abas-ideb [role=tab]').forEach(function (o) { o.setAttribute('aria-selected', o === b ? 'true' : 'false'); });
        desenhar(b.getAttribute('data-e'));
      });
    });
    desenhar('iniciais');
  }

  function pessoas(p) {
    var MESC = p.competencia.split('/');
    $('#pessoas-comp').textContent = 'Posição de ' + MESES_LONGOS[+MESC[0] - 1] + ' de ' + MESC[1] + '.';
    var prof = p.tipos.filter(function (x) { return /^Professores/.test(x.nome); });
    var nProf = prof.reduce(function (a, x) { return a + x.total; }, 0);
    var nProfT = prof.reduce(function (a, x) { return a + x.temporarios; }, 0);
    var tde = p.tipos.filter(function (x) { return /TDE/.test(x.nome); })[0] || { total: 0, temporarios: 0 };
    var nTde = tde.total;
    $('#kpis-pessoas').innerHTML = [
      { v: p.total.toLocaleString('pt-BR'), l: 'servidores na educação', s: 'em ' + p.escolas.length + ' unidades (escolas, creches e Secretaria)' },
      { v: nProf.toLocaleString('pt-BR'), l: 'professores', s: 'mais ' + nTde + ' TDEs, que têm equivalência a professor: ' + (nProf + nTde) + ' no total' },
      (function () { var pc = 100 * nProfT / nProf, pm = 100 * (nProfT + tde.temporarios) / (nProf + nTde); return { v: Math.round(pc) + '%', l: 'dos professores são temporários (contrato)', s: nProfT + ' de ' + nProf + ' · contando os TDEs: ' + Math.round(pm) + '% · meta do PNE: no máximo 30% sem cargo efetivo até 2031 (Lei 15.388/2026, meta 17.d)', nivel: Math.max(pc, pm) > 30 ? 'alerta' : Math.max(pc, pm) > 25 ? 'atencao' : '' }; })(),
      { v: Math.round(100 * p.temporarios / p.total) + '%', l: 'de todos os servidores são temporários', s: p.temporarios + ' de ' + p.total }
    ].map(kh).join('');
    var cont = $('#barras-pessoas'); cont.innerHTML = '';
    var max = Math.max.apply(null, p.tipos.map(function (x) { return x.total; }));
    p.tipos.forEach(function (x) {
      var row = document.createElement('div'); row.className = 'barra'; row.tabIndex = 0;
      row.innerHTML = '<div class="barra-rot"><strong>' + esc(x.nome) + '</strong></div><div class="barra-trilho"><div class="b-emp" style="width:' + (100 * x.total / max) + '%"></div>' +
        '<div class="b-pago" style="background:#f47230;width:' + (100 * x.temporarios / max) + '%"></div></div><div class="barra-val"><b>' + x.total + '</b><small>' + (/comissão/.test(x.nome) ? 'livre nomeação' : x.temporarios ? x.temporarios + ' temporários' : 'todos efetivos') + '</small></div>';
      ligarTip(row, '<strong>' + esc(x.nome) + '</strong><br>Efetivos: ' + x.efetivos + '<br>Temporários (contrato): ' + x.temporarios);
      cont.appendChild(row);
    });
    $('#tab-funcoes tbody').innerHTML = (p.cargos || []).map(function (c) {
      return '<tr><td>' + esc(c.cargo.charAt(0) + c.cargo.slice(1).toLowerCase()) + '<div class="f-meta">' + esc(c.tipo || '') + '</div></td><td class="r">' + (c.efetivos || 0) + '</td><td class="r">' + (c.temporarios || 0) + '</td><td class="r"><b>' + c.total + '</b></td></tr>';
    }).join('');
    var tb = $('#tab-escolas tbody');
    var nome = function (s) { return s.toLowerCase().replace(/(^|\s|-)\S/g, function (c) { return c.toUpperCase(); }).replace(/\b(De|Da|Do|Dos|Das|E)\b/g, function (w) { return w.toLowerCase(); }); };
    tb.innerHTML = p.escolas.map(function (e, i) {
      var pr = (e.tipos['Professores efetivos'] || 0) + (e.tipos['Professores substitutos (concursados)'] || 0) + (e.tipos['Professores temporários (contrato)'] || 0) + (e.tipos['Professores substitutos e temporários'] || 0);
      var td = e.tipos['Técnicos em Desenvolvimento Escolar (TDE)'] || 0;
      var at = e.tipos['Atendentes de creche'] || 0;
      var ip = e.tipos['Inspetores de alunos'] || 0;
      var det = Object.keys(e.tipos).sort(function (a, b) { return e.tipos[b] - e.tipos[a]; }).map(function (k) { return esc(k) + ': ' + e.tipos[k]; }).join(' · ');
      return '<tr class="esc" data-i="' + i + '" tabindex="0"><td><div class="f-nome">' + esc(nome(e.nome)) + '</div></td><td class="r">' + e.total + '</td><td class="r">' + pr + '</td><td class="r">' + td + '</td><td class="r">' + at + '</td><td class="r">' + ip + '</td><td class="r">' + e.temporarios + '</td></tr>' +
        '<tr class="esc-det" data-d="' + i + '" hidden><td colspan="7">' + det + '</td></tr>';
    }).join('');
    tb.querySelectorAll('tr.esc').forEach(function (tr) {
      var abre = function () { var d = tb.querySelector('[data-d="' + tr.getAttribute('data-i') + '"]'); d.hidden = !d.hidden; };
      tr.addEventListener('click', abre);
      tr.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abre(); } });
    });
  }

  function historico(h, anosIx) {
    var meses = h.meses;
    var grupos = {
      prof: { nome: 'professores', ef: ['Professores efetivos | efet', 'Professores substitutos (concursados) | efet'], tp: ['Professores temporários (contrato) | temp', 'Professores substitutos e temporários | temp', 'Professores efetivos | temp'] },
      tde: { nome: 'TDEs', ef: ['Técnicos em Desenvolvimento Escolar (TDE) | efet'], tp: ['Técnicos em Desenvolvimento Escolar (TDE) | temp'] },
      todos: { nome: 'servidores da educação', ef: null, tp: null }
    };
    function val(m, g) {
      if (!g.ef) return { ef: m.total - m.temporarios, tp: m.temporarios };
      var soma = function (ks) { return ks.reduce(function (a, k) { return a + (m[k] || 0); }, 0); };
      return { ef: soma(g.ef), tp: soma(g.tp) };
    }
    function desenhar(chave) {
      var g = grupos[chave], box = $('#hist-pessoal'); box.innerHTML = '';
      var max = Math.max.apply(null, meses.map(function (m) { var v = val(m, g); return v.ef + v.tp; }));
      var anos = []; meses.forEach(function (m) { var a = m.mes.slice(0, 4); if (anos.indexOf(a) < 0) anos.push(a); });
      anos.forEach(function (a) {
        var ms = meses.filter(function (m) { return m.mes.slice(0, 4) === a; });
        var picos = ms.map(function (m) { var v = val(m, g); return v.ef + v.tp; });
        var card = document.createElement('div'); card.className = 'mult';
        card.innerHTML = '<div class="mult-h"><strong>' + a + '</strong><span>de ' + Math.min.apply(null, picos) + ' a ' + Math.max.apply(null, picos) + ' ' + g.nome + '</span></div><div class="mult-cols"></div><div class="mult-eixo"><span>jan</span><span>dez</span></div>';
        var cols = card.querySelector('.mult-cols');
        for (var i = 1; i <= 12; i++) {
          var m = ms.filter(function (x) { return +x.mes.slice(5) === i; })[0];
          var c = document.createElement('div'); c.className = 'mult-pilha'; c.tabIndex = 0;
          if (m) {
            var v = val(m, g);
            c.innerHTML = '<i class="mp-tp" style="height:' + (100 * v.tp / max) + '%"></i><i class="mp-ef" style="height:' + (100 * v.ef / max) + '%"></i>';
            ligarTip(c, '<strong>' + MESES_LONGOS[i - 1] + '/' + a + '</strong><br>Efetivos: ' + v.ef + '<br>Temporários (contrato): ' + v.tp + '<br>Total: ' + (v.ef + v.tp));
          }
          cols.appendChild(c);
        }
        box.appendChild(card);
      });
    }
    document.querySelectorAll('#abas-hist [role=tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('#abas-hist [role=tab]').forEach(function (o) { o.setAttribute('aria-selected', o === b ? 'true' : 'false'); });
        desenhar(b.getAttribute('data-g'));
      });
    });
    desenhar('prof');
    // Comparação de setembro (meio do ano letivo) entre os anos
    var set = meses.filter(function (m) { return m.mes.slice(5) === '09'; }).map(function (m) { var v = val(m, grupos.prof); return m.mes.slice(0, 4) + ': ' + v.tp; });
    $('#nota-hist').textContent = 'Professores temporários (contrato) em setembro de cada ano: ' + set.join(' · ') + '.';
    if (anosIx) {
      var he = anosIx.anos.filter(function (a) { return a.horas_extras != null; });
      $('#tab-he').innerHTML = '<thead><tr><th>Horas extras pagas na educação</th>' + he.map(function (a) { return '<th class="r">' + a.ano + (a.ate_mes < 12 ? '*' : '') + '</th>'; }).join('') + '</tr></thead><tbody><tr><td>Serviços extraordinários (liquidado)</td>' +
        he.map(function (a) { return '<td class="r">' + curto(a.horas_extras) + '</td>'; }).join('') + '</tr></tbody>';
    }
  }

  function fila(f) {
    var anos = Object.keys(f.periodos).sort();
    var ano = anos.filter(function (a) { return f.periodos[a].aguardando > 0; }).pop() || anos[anos.length - 1];
    var p = f.periodos[ano];
    var dt = f.atualizado.split('-');
    $('#fila-atual').textContent = 'Lista para o ano letivo de ' + ano + ', consultada em ' + dt[2] + '/' + dt[1] + '/' + dt[0] + '.';
    var top = Object.keys(p.por_escola)[0];
    var nome = function (s) { return s.replace(/^C\.M\. (CRECHE )?/, '').toLowerCase().replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); }).replace(/\b(De|Da|Do|Dos|Das)\b/g, function (w) { return w.toLowerCase(); }); };
    $('#kpis-fila').innerHTML = [
      { nivel: p.aguardando > 0 ? 'atencao' : '', v: String(p.aguardando), l: 'crianças esperando vaga', s: 'para ' + ano + (p.prioridade ? ' · ' + p.prioridade + ' com prioridade' : '') },
      { v: p.espera_media_dias != null ? p.espera_media_dias + ' dias' : '—', l: 'de espera em média', s: p.espera_max_dias != null ? 'a mais antiga espera há ' + p.espera_max_dias + ' dias' : '' },
      { v: top ? String(p.por_escola[top]) : '—', l: 'na fila da ' + (top ? nome(top) : ''), s: top ? Math.round(100 * p.por_escola[top] / p.aguardando) + '% de toda a fila' : '' }
    ].map(kh).join('');
    function contagem(sel, obj, max, fmt) {
      var cont = $(sel); cont.innerHTML = ''; cont.classList.add('barras-curtas');
      var ks = Object.keys(obj).slice(0, max || 99), m = Math.max.apply(null, ks.map(function (k) { return obj[k]; }).concat([1]));
      ks.forEach(function (k) {
        var row = document.createElement('div'); row.className = 'barra';
        row.innerHTML = '<div class="barra-rot"><strong>' + esc(fmt ? fmt(k) : k) + '</strong></div><div class="barra-trilho"><div class="b-emp" style="width:' + (100 * obj[k] / m) + '%"></div></div><div class="barra-val"><b>' + obj[k] + '</b></div>';
        cont.appendChild(row);
      });
    }
    contagem('#fila-escola', p.por_escola, 0, nome);
    var ordem = ['Berçário I', 'Berçário II', 'Maternal I', 'Maternal II'], et = {};
    ordem.forEach(function (k) { if (p.por_etapa[k]) et[k] = p.por_etapa[k]; });
    Object.keys(p.por_etapa).forEach(function (k) { if (!(k in et)) et[k] = p.por_etapa[k]; });
    contagem('#fila-etapa', et);
    contagem('#fila-bairro', p.por_bairro, 6);
  }

  function escolas(d) {
    var r = d.rede, c = d.cobertura, nf = function (v) { return v.toLocaleString('pt-BR'); };
    var k = function (l) { return l.map(kh).join(''); };
    $('#kpis-rede').innerHTML = k([
      { v: nf(r.alunos), l: 'alunos na rede municipal', s: 'creche ' + nf(r.creche) + ' · pré-escola ' + nf(r.pre) + ' · anos iniciais ' + nf(r.ai) + ' · anos finais ' + nf(r.af) + (r.eja && r.eja.alunos ? ' · e mais ' + nf(r.eja.alunos) + ' na EJA (noite), contados à parte' : '') },
      { v: nf(r.unidades), l: 'escolas e creches municipais', s: (r.unidades - r.creches) + ' escolas e ' + r.creches + ' creches' },
      { v: (r.alunos / r.turmas).toLocaleString('pt-BR', { maximumFractionDigits: 1 }), l: 'alunos por turma, em média', s: nf(r.turmas) + ' turmas em ' + r.unidades + ' unidades' },
      { v: nf(r.integral), l: 'alunos em tempo integral', s: Math.round(100 * r.integral / r.alunos) + '% da rede · ' + nf(r.especial) + ' alunos da educação especial' }
    ]);
    var da = r.diretor_acesso || {}, totD = Object.keys(da).reduce(function (a, k) { return a + da[k]; }, 0);
    if (totD) $('#nota-diretores').innerHTML = '<b>Como os diretores foram escolhidos:</b> ' + Object.keys(da).sort(function (a, b) { return da[b] - da[a]; }).map(function (k) { return esc(k.toLowerCase()) + ' em ' + da[k]; }).join(', ') + ' das ' + totD + ' unidades, segundo o Censo Escolar de 2025 (situação de maio de 2025). Isso já mudou: a Lei 5.519/2025 transformou Diretor Escolar e Coordenador Pedagógico em cargos efetivos, preenchidos por concurso (29 vagas de cada). No portal da transparência, os 29 diretores escolares atuais foram admitidos em 2026, 22 deles em 19/01/2026. O Censo de 2026 deve mostrar a nova forma de escolha. A lei do FUNDEB (Lei 14.113/2020, art. 14) exige, para o município receber a complementação ligada a resultados (VAAR), que o diretor seja escolhido por critérios técnicos de mérito e desempenho, ou pela comunidade entre candidatos aprovados nesses critérios.';
    if (c && $('#kpis-cobertura')) {
      var meta = Math.ceil(c.pop_0_3 / 2), falta = Math.max(0, meta - c.creche_total);
      $('#cobertura-txt').textContent = 'O Plano Nacional de Educação tem como meta que pelo menos metade das crianças de 0 a 3 anos esteja em creche, somando rede pública e particular. Na pré-escola (4 e 5 anos), o atendimento é obrigatório para todas.';
      $('#kpis-cobertura').innerHTML = k([
        { v: nf(c.pop_0_3), l: 'crianças de 0 a 3 anos', s: 'na cidade, pelo Censo do IBGE de ' + c.pop_ano },
        { nivel: c.creche_total / c.pop_0_3 < 0.5 ? 'atencao' : '', v: Math.round(100 * c.creche_total / c.pop_0_3) + '%', l: 'estão em creche', s: nf(c.creche_total) + ' matrículas: ' + nf(c.creche_municipal) + ' na rede municipal e ' + nf(c.creche_privada) + ' em particulares' },
        { v: falta ? nf(falta) : '0', l: 'vagas faltam para a meta de 50%', s: 'seriam ' + nf(meta) + ' crianças em creche', nivel: falta ? 'alerta' : '' },
        { v: Math.round(100 * Math.min(c.pre_total, c.pop_4_5) / c.pop_4_5) + '%', l: 'das crianças de 4 e 5 anos na pré-escola', s: nf(c.pre_total) + ' matrículas para ' + nf(c.pop_4_5) + ' crianças' }
      ]);
    }
    var nome = function (s) {
      return s.replace(/^(ESCOLA|CRECHE) MUNICIPAL /, '').replace(/ CRECHE MUNICIPAL$/, '').toLowerCase().replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); }).replace(/\b(De|Da|Do|Dos|Das|E)\b/g, function (w) { return w.toLowerCase(); });
    };
    var fmt1 = function (v) { return v == null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }); };
    var NOTAS = (window.__notasEdu && window.__notasEdu.escolas) || {};
    function notasDe(x) {
      var n = NOTAS[x.codigo] || [];
      return n.length ? '<div class="nota-escola"><b>Nota do Observatório:</b> ' + n.map(function (t) { return esc(t.texto) + ' <small>(' + esc(t.data) + ')</small>'; }).join('<br>') + '</div>' : '';
    }
    function ficha(x) {
      var et = [['Creche', x.creche], ['Pré-escola', x.pre], ['Anos iniciais', x.ai], ['Anos finais', x.af]].filter(function (e) { return e[1]; });
      var ej = x.eja && x.eja.alunos ? '<div><h4>EJA – Educação de Jovens e Adultos <small>(noite, contada à parte)</small></h4><ul><li>Alunos: <b>' + x.eja.alunos + '</b> (anos iniciais ' + x.eja.anos_iniciais + ', anos finais ' + x.eja.anos_finais + ')</li><li>Turmas: <b>' + x.eja.turmas + '</b> · alunos por turma: <b>' + fmt1(x.eja.alunos_turma) + '</b></li><li>Professores que dão aula na EJA: <b>' + x.eja.professores + '</b> (muitos também dão aula de dia)</li>' + (x.eja.educacao_especial ? '<li>Educação especial: <b>' + x.eja.educacao_especial + '</b></li>' : '') + '</ul></div>' : '';
      var tn = x.turnos ? '<li>Manhã: <b>' + x.turnos.manha + '</b> · tarde: <b>' + x.turnos.tarde + '</b></li>' : '';
      var inf = Object.keys(x.infra).map(function (k) { return '<li class="' + (x.infra[k] ? 'sim' : 'nao') + '">' + esc(k) + '</li>'; }).join('');
      var p = x.pessoal, pes = p ? Object.keys(p.tipos).sort(function (a, b) { return p.tipos[b] - p.tipos[a]; }).map(function (k) { return '<li>' + esc(k) + ': <b>' + p.tipos[k] + '</b></li>'; }).join('') + '<li>Temporários: <b>' + p.temporarios + '</b> de ' + p.total + '</li>' : '<li>Não encontramos esta unidade no cadastro de pessoal da Prefeitura.</li>';
      var ib = Object.keys(x.ideb || {}).map(function (e) { var i = x.ideb[e]; return '<li>' + (e === 'iniciais' ? 'Anos iniciais' : 'Anos finais') + ': <b>' + fmt1(i['2025']) + '</b> em 2025 (' + fmt1(i['2023']) + ' em 2023)</li>'; }).join('') || '<li>Sem IDEB (creche, pré-escola ou poucos alunos avaliados).</li>';
      return '<div class="ficha"><div><h4>Alunos</h4><ul>' + et.map(function (e) { return '<li>' + e[0] + ': <b>' + e[1] + '</b></li>'; }).join('') +
        tn + '<li>Tempo integral: <b>' + x.integral + '</b></li><li>Educação especial: <b>' + x.especial + '</b></li><li>Alunos por turma: <b>' + fmt1(x.alunos_turma) + '</b></li>' + (x.fila_creche ? '<li>Na fila de espera: <b>' + x.fila_creche + '</b></li>' : '') + '</ul></div>' + ej +
        '<div><h4>Servidores (cadastro da Prefeitura)</h4><ul>' + pes + '</ul></div><div><h4>Aprendizagem</h4><ul>' + ib + '</ul></div><div><h4>Estrutura <small>(informada pela escola ao Censo)</small></h4><ul>' + inf + '</ul></div></div>' + notasDe(x);
    }
    // Referência de alunos por turma: Custo Aluno-Qualidade inicial (Parecer CNE/CEB 8/2010): creche 13, pré-escola 22, anos iniciais 24, anos finais 30.
    function refTurma(x) { return x.tipo === 'Creche' ? 13 : (x.af > x.ai ? 30 : (x.pre > x.ai ? 22 : 24)); }
    function nivelTurma(x) { var v = x.alunos_turma, r = refTurma(x); return v == null ? '' : (v > r * 1.15 ? 'cel-alerta' : (v > r ? 'cel-atencao' : '')); }
    function desenhar() {
      var q = semAcento($('#busca-escola').value), tp = $('#filtro-escola').value, o = $('#ordem-escola').value;
      var l = d.escolas.filter(function (x) { return (!tp || x.tipo === tp) && (!q || semAcento(x.nome).indexOf(q) >= 0); });
      l.sort(function (a, b) { return o === 'nome' ? nome(a.nome).localeCompare(nome(b.nome)) : (b[o] || 0) - (a[o] || 0); });
      var tb = $('#tab-escola-censo tbody');
      tb.innerHTML = l.map(function (x, i) {
        return '<tr class="esc" data-i="' + i + '" tabindex="0"><td><div class="f-nome">' + esc(nome(x.nome)) + ((NOTAS[x.codigo] || []).length ? ' <span class="tag">nota</span>' : '') + '</div><div class="f-meta">' + x.tipo + (x.integral === x.alunos && x.alunos ? ' · tempo integral' : '') + (x.eja && x.eja.alunos ? ' · <span class="tag">+ EJA ' + x.eja.alunos + ' à noite</span>' : '') + '</div></td><td class="r">' + x.alunos + '</td><td class="r">' + x.turmas + '</td><td class="r ' + nivelTurma(x) + '">' + fmt1(x.alunos_turma) + '</td><td class="r">' + x.professores_censo + '</td><td class="r">' + fmt1(x.alunos_professor) + '</td><td class="r">' + x.salas + '</td></tr>' +
          '<tr class="esc-det" data-d="' + i + '" hidden><td colspan="7">' + ficha(x) + '</td></tr>';
      }).join('') || '<tr><td colspan="7">Nenhuma escola encontrada.</td></tr>';
      tb.querySelectorAll('tr.esc').forEach(function (tr) {
        var abre = function () { var e = tb.querySelector('[data-d="' + tr.getAttribute('data-i') + '"]'); e.hidden = !e.hidden; };
        tr.addEventListener('click', abre);
        tr.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abre(); } });
      });
    }
    ['#busca-escola', '#filtro-escola', '#ordem-escola'].forEach(function (s) { $(s).addEventListener(s === '#busca-escola' ? 'input' : 'change', desenhar); });
    desenhar();
  }

  var params = new URLSearchParams(location.search);
  var anoPedido = /^\d{4}$/.test(params.get('ano') || '') ? params.get('ano') : null;
  function json(u) { return fetch(u, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  json('dados/educacao-anos.json').then(function (ix) {
    var anos = ix.anos.map(function (a) { return a.ano; }).sort();
    var ano = anoPedido && anos.indexOf(+anoPedido) >= 0 ? +anoPedido : anos[anos.length - 1];
    var sel = $('#sel-ano');
    sel.innerHTML = anos.slice().reverse().map(function (a) { return '<option value="' + a + '"' + (a === ano ? ' selected' : '') + '>' + a + '</option>'; }).join('');
    sel.addEventListener('change', function () { location.search = '?ano=' + sel.value; });
    return json('dados/educacao-' + ano + '.json');
  }).then(montar).catch(function () { $('#atualizado').textContent = 'Não foi possível carregar os dados. Tente de novo em instantes.'; });

  function montar(d) {
    document.querySelectorAll('[data-ano]').forEach(function (el) { el.textContent = d.ano; });
    var parcial = d.ate_mes < 12;
    $('#atualizado').textContent = 'Dados de janeiro a ' + MESES_LONGOS[d.ate_mes - 1] + ' de ' + d.ano + (parcial ? ' (o TCE publica com cerca de um mês de atraso)' : '') + '.';
    var t = d.total, f = d.fundeb;

    $('#kpis').innerHTML = [
      { v: curto(t.empenhado), l: 'empenhados na educação', s: 'reservados no orçamento' + (parcial ? ' até ' + MESES_LONGOS[d.ate_mes - 1] : ' em ' + d.ano) },
      { v: curto(t.pago), l: 'pagos', s: Math.round(100 * t.pago / t.empenhado) + '% do empenhado já saiu da conta' },
      { v: curto(f.recebido), l: 'recebidos do FUNDEB', s: 'a maior fonte da educação municipal' },
      { v: f.magisterio_liquidado_pct != null ? pctf(f.magisterio_liquidado_pct) : '—', l: 'do FUNDEB nos profissionais', s: 'mínimo de 70%, pela despesa liquidada', nivel: f.magisterio_liquidado_pct != null && f.magisterio_liquidado_pct < 70 ? 'alerta' : '' }
    ].map(kh).join('');

    pizza('#pizza-origem', d.origem, 'Origem do dinheiro da educação');
    function porEtapa(e) {
      var x = e ? d.por_etapa[e] : { tipologia: d.tipologia, total: t };
      pizza('#pizza-tipo', porGrupo(x.tipologia), 'Gasto da educação por grupo');
      barras('#barras-tipo', detalhado(x.tipologia), x.total.empenhado);
    }
    document.querySelectorAll('#abas-etapa [role=tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('#abas-etapa [role=tab]').forEach(function (o) { o.setAttribute('aria-selected', o === b ? 'true' : 'false'); });
        porEtapa(b.getAttribute('data-etapa'));
      });
    });
    porEtapa('');

    // Valorização
    var fol = d.folha || [], totFol = fol.reduce(function (a, i) { return a + i.empenhado; }, 0);
    var soma = function (re) { return d.tipologia.filter(function (i) { return re.test(i.nome); }).reduce(function (a, i) { return { empenhado: a.empenhado + i.empenhado, pago: a.pago + i.pago }; }, { empenhado: 0, pago: 0 }); };
    var form = soma(/^Formação de professores/), didat = soma(/^Material didático/), soft = soma(/^Software/);
    var tempo = (fol.filter(function (i) { return /tempo de serviço/.test(i.nome); })[0] || { empenhado: 0 });
    $('#kpis-valor').innerHTML = [
      { v: curto(totFol), l: 'em salários e encargos', s: Math.round(100 * totFol / t.empenhado) + '% de todo o gasto com educação' },
      { v: curto(tempo.empenhado), l: 'em gratificação por tempo de serviço', s: 'a principal gratificação paga na educação' },
      { nivel: totFol && form.empenhado / totFol < 0.005 ? 'atencao' : '', v: curto(form.empenhado), l: 'em formação de professores', s: (totFol ? 'R$ ' + (100 * form.empenhado / totFol).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' para cada R$ 100 de folha · ' : '') + 'material didático: ' + curto(didat.empenhado) + ' · software: ' + curto(soft.empenhado) }
    ].map(kh).join('');
    barras('#barras-folha', fol, totFol);
    var fg = (fol.filter(function (i) { return /função gratificada/.test(i.nome); })[0] || { empenhado: 0, pago: 0 });
    $('#fg-edu').innerHTML = '<div class="dest-num"><b>' + esc(curto(fg.empenhado)) + '</b><span>empenhados em ' + d.ano + (parcial ? ' (até ' + MESES[d.ate_mes - 1] + ')' : '') + '</span></div><p class="f-meta">Valor extra pago a servidores concursados designados para chefia, coordenação ou liderança de equipe. O portal não informa quantas pessoas recebem nem quem são.</p>';
    comEdu();
    $('#nota-formacao').innerHTML = 'Nos dados de ' + d.ano + ', encontramos <b>' + brl.format(form.empenhado) + '</b> em despesas da educação descritas como cursos, capacitação, treinamento, palestras ou assessoria pedagógica, além de ' + brl.format(didat.empenhado) + ' em material didático, apostilas e livros e ' + brl.format(soft.empenhado) + ' em software e plataformas. ' +
      'Formações oferecidas de graça pelo MEC ou pelo Estado não aparecem nos gastos da Prefeitura. Se a rede tem um contrato de formação que não aparece aqui, ele pode estar descrito de outro jeito: <a href="https://forms.gle/jzcTe2mh9qr9KGqn6" rel="noopener">avise a gente</a>.';
    barras('#barras-etapa', d.etapa, t.empenhado);
    barras('#barras-modal', d.modalidade.map(function (m) { return /^Outros/.test(m.nome) ? Object.assign({}, m, { nome: 'Não se aplica (salários, encargos, repasses)' }) : m; }), t.empenhado, true);

    // FUNDEB
    var folha = (f.tipologia.filter(function (i) { return (i.nome === 'Folha de pagamento' || i.nome === 'Salários e encargos'); })[0] || { empenhado: 0 }).empenhado;
    var totF = f.tipologia.reduce(function (a, i) { return a + i.empenhado; }, 0);
    var cem = totF ? Math.round(100 * folha / totF) : 0;
    $('#fundeb-destaque').innerHTML = '<p>De cada <b>R$ 100</b> do FUNDEB empenhados em ' + d.ano + ', <b>R$ ' + cem + '</b> foram para salários e encargos dos profissionais da educação.</p>' +
      '<div class="dest-num"><b>' + esc(curto(f.recebido)) + '</b><span>recebidos do FUNDEB' + (parcial ? ' até ' + MESES[d.ate_mes - 1] : ' no ano') + '</span></div>';
    pizza('#pizza-fundeb', f.aplicacao, 'FUNDEB por destino');
    var fm = f.meses, maxF = Math.max.apply(null, fm.map(function (m) { return Math.max(m.recebido, m.pago); }).concat([1]));
    var box = $('#fundeb-meses'); box.innerHTML = '';
    fm.forEach(function (m) {
      var col = document.createElement('div'); col.className = 'col'; col.tabIndex = 0;
      col.innerHTML = '<div class="col-area col-par"><div class="col-barra cb-rec" style="height:' + (100 * m.recebido / maxF) + '%"></div><div class="col-barra cb-pago" style="height:' + (100 * m.pago / maxF) + '%"></div></div><span>' + MESES[m.mes - 1] + '</span>';
      ligarTip(col, '<strong>' + MESES_LONGOS[m.mes - 1] + '/' + d.ano + '</strong><br>Recebido do FUNDEB: ' + brl.format(m.recebido) + '<br>Liquidado no FUNDEB: ' + brl.format(m.liquidado) + '<br>Pago com FUNDEB: ' + brl.format(m.pago));
      box.appendChild(col);
    });
    var liqF = f.aplicacao.reduce(function (a, i) { return a + i.liquidado; }, 0);
    var pagoF = f.aplicacao.reduce(function (a, i) { return a + i.pago; }, 0);
    $('#nota-fundeb').innerHTML = 'No período: recebido ' + brl.format(f.recebido) + ' · despesa liquidada no FUNDEB ' + brl.format(liqF) + ' · pago ' + brl.format(pagoF) + '.' +
      (liqF > f.recebido + 1 ? ' <b>A despesa já atestada no FUNDEB supera o que o fundo recebeu em ' + brl.format(liqF - f.recebido) + '.</b> A diferença precisa ser coberta por outras fontes ou pelo FUNDEB dos próximos meses.' : '') +
      ' O percentual dos 70% aqui é calculado por nós (despesa liquidada com profissionais ÷ FUNDEB recebido). O cálculo oficial é o do TCE, na seção "Os índices oficiais".';

    var tx = TCE[d.ano];
    if (tx && tx.fundeb_receita && tx.fundeb < 70) {
      var falta = 0.7 * tx.fundeb_receita - tx.fundeb_prof;
      $('#falta-70').innerHTML = '<b>Em ' + d.ano + ', faltaram ' + brl.format(falta) + '</b> para chegar aos 70%: o município recebeu ' + brl.format(tx.fundeb_receita) + ' do FUNDEB e aplicou ' + brl.format(tx.fundeb_prof) +
        ' na remuneração dos profissionais (' + pctf(tx.fundeb) + '), segundo o TCE. Não encontramos nos dados pagamento de abono ou rateio para cobrir a diferença.';
    } else if (tx) {
      $('#falta-70').textContent = 'Em ' + d.ano + ', segundo o TCE, ' + pctf(tx.fundeb) + ' do FUNDEB foi para os profissionais' + (tx.parcial ? ' até ' + tx.mes : '') + '.';
    }

    // Mês a mês (pago)
    var ms = d.meses, maxM = Math.max.apply(null, ms.map(function (m) { return m.pago; }).concat([1]));
    var mc = $('#meses'); mc.innerHTML = '';
    mc.setAttribute('aria-label', 'Pago por mês: ' + ms.map(function (m) { return MESES[m.mes - 1] + ' ' + curto(m.pago); }).join(', '));
    ms.forEach(function (m) {
      var col = document.createElement('div'); col.className = 'col'; col.tabIndex = 0;
      col.innerHTML = '<div class="col-area"><div class="col-barra" style="height:' + (100 * m.pago / maxM) + '%"></div></div><span>' + MESES[m.mes - 1] + '</span>';
      ligarTip(col, '<strong>' + MESES_LONGOS[m.mes - 1] + '/' + d.ano + '</strong><br>Pago: ' + brl.format(m.pago) + '<br>Empenhado: ' + brl.format(m.empenhado) + '<br>Liquidado: ' + brl.format(m.liquidado));
      mc.appendChild(col);
    });

    // Fornecedores (sem a folha)
    var pf = d.pessoas_fisicas;
    $('#pf-resumo').textContent = pf.quantidade + ' pessoas, ' + brl.format(pf.empenhado) + ' empenhados';
    var forn = d.fornecedores.filter(function (x) { return x.tipo !== 'Folha de pagamento' && x.empenhado > 0.5; });
    var tipos = []; forn.forEach(function (x) { if (tipos.indexOf(x.tipo) < 0) tipos.push(x.tipo); });
    $('#filtro-tipo').innerHTML = '<option value="">Todos</option>' + tipos.sort().map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
    var mostrando = 15, maxV = forn.length ? forn[0].empenhado : 1;
    function desenhar() {
      var q = semAcento($('#busca-forn').value).replace(/[.\/-]/g, ''), tp = $('#filtro-tipo').value;
      var lista = forn.filter(function (x) {
        return (!tp || x.tipo === tp) && (!q || semAcento(x.nome).indexOf(q) >= 0 || x.cnpj.indexOf(q) >= 0);
      });
      $('#tab-forn tbody').innerHTML = lista.slice(0, mostrando).map(function (x) {
        return '<tr><td><div class="f-nome">' + esc(x.nome) + '</div><div class="f-meta">' + esc(cnpj(x.cnpj)) + ' · ' + esc(x.tipo) + ' · ' + esc(x.modalidade) +
          (x.fundeb > 0.5 ? ' · ' + curto(x.fundeb) + ' do FUNDEB' : '') + '</div>' +
          '<div class="mini-trilho"><div style="width:' + (100 * x.empenhado / maxV) + '%"></div></div></td>' +
          '<td class="r">' + brl.format(x.empenhado) + '</td><td class="r">' + brl.format(x.pago) + '</td></tr>';
      }).join('') || '<tr><td colspan="3">Nenhuma empresa encontrada.</td></tr>';
      $('#mais-forn').hidden = lista.length <= mostrando;
    }
    $('#busca-forn').addEventListener('input', function () { mostrando = 15; desenhar(); });
    $('#filtro-tipo').addEventListener('change', function () { mostrando = 15; desenhar(); });
    $('#mais-forn').addEventListener('click', function () { mostrando += 25; desenhar(); });
    desenhar();

    indices(d.ano);
    json('dados/educacao-ideb.json').then(ideb).catch(function () { $('#ideb').hidden = true; });
    Promise.all([json('dados/educacao-pessoal-historico.json'), json('dados/educacao-anos.json')]).then(function (r) { historico(r[0], r[1]); }).catch(function () {});
    json('dados/notas-educacao.json').catch(function () { return {}; }).then(function (n) { window.__notasEdu = n; return json('dados/educacao-escolas.json'); }).then(escolas).catch(function () { $('#escolas').hidden = true; });
    json('dados/creches-fila.json').then(fila).catch(function () { $('#creches').hidden = true; });
    json('dados/educacao-pessoal.json').then(function (p) { window.PESSOAL_EDU = p; comEdu(); return pessoas(p); }).catch(function () { $('#pessoas').hidden = true; });
  }
})();
