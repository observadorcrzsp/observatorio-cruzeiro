// Página de detalhe de uma emenda: emenda.html?n=<número>. Lê dados/emendas-resumo.json (para achar o arquivo)
// e dados/emendas/<id>.json (o objeto completo gerado pelo coletor). As funções que montam o texto não usam a tela,
// para poderem ser testadas com `node --test testes/`.
(function (raiz) {
  var CONF = raiz.EmendasConf || (typeof require !== 'undefined' ? require('./emendas-conferencia.js') : null);
  var MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function brl(v) { return typeof v === 'number' ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'; }
  function mesAno(m) { return m ? MES[+m.slice(5, 7) - 1] + '/' + m.slice(0, 4) : '—'; }
  function dia(d) { return /^\d{4}-\d{2}-\d{2}/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : (d ? mesAno(d) : '—'); }
  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function sinal(sit) { return CONF && sit ? CONF.selo(sit === 'portal_parcial' ? 'so_no_tce' : sit) : ''; }
  function motivo(c, motivos) { return c && c.motivo ? ((motivos || {})[c.motivo] || c.motivo) : ''; }
  // Só endereços https entram como link (os do objeto são de fontes oficiais; a checagem é uma segunda barreira).
  function link(url, texto) { return /^https:\/\//.test(url || '') ? '<a href="' + esc(url) + '" rel="noopener" target="_blank">' + esc(texto) + '</a>' : esc(texto); }
  function ancora(e) { return 'empenho-' + String(e.numero).replace(/[^0-9a-zA-Z]/g, '') + '-' + e.ano; }
  function ancoraProc(p) { return 'processo-' + String(p.numero).replace(/[^0-9a-zA-Z]+/g, '-'); }

  // Qual arquivo de detalhe abrir. Pelo número exato da emenda; `id` serve para as emendas sem número.
  function achar(resumo, n, id) {
    var L = (resumo && resumo.emendas) || [];
    if (id) { var porId = L.filter(function (e) { return e.id === id; }); return porId.length === 1 ? porId[0] : null; }
    if (!n) return null;
    var porN = L.filter(function (e) { return e.numero === n; });
    return porN.length === 1 ? porN[0] : null;
  }
  // Endereço da página de detalhe a partir da linha do resumo.
  function endereco(r) { return 'emenda.html?' + (r.numero ? 'n=' + encodeURIComponent(r.numero) : 'id=' + encodeURIComponent(r.id)); }

  function credor(c) {
    if (!c) return '—';
    if (c.tipo !== 'empresa') return 'Pessoa física (nome não publicado)';
    return esc(c.nome) + (c.cnpj ? ' <small>· CNPJ ' + esc(c.cnpj) + '</small>' : '');
  }
  // Valor do empenho mostrado no título: o do módulo de emendas do portal; se não houver, o do TCE.
  function valorEmpenhado(e) { var v = e.empenhado || {}; return v.portal != null ? v.portal : v.tce; }
  function valorPago(e) { var v = e.pago || {}; return v.portal_empenhos != null ? v.portal_empenhos : (v.tce != null ? v.tce : v.portal_emendas); }
  function pagos(e) { return (e.pagamentos || []).filter(function (p) { return p.tipo !== 'estorno' && !p.estornado; }); }

  // Linha do tempo, mês a mês: chegada do dinheiro, homologação de licitação, empenhos e pagamentos.
  function linhaDoTempo(o) {
    var M = {};
    function mes(m) { return M[m] || (M[m] = { mes: m, chegou: 0, homologacoes: [], empenhos: 0, empenhado: 0, pagamentos: 0, pago: 0 }); }
    (((o.chegada || {}).tce || {}).parcelas || []).forEach(function (p) { if (p.mes) mes(p.mes).chegou += p.valor || 0; });
    (o.processos || []).forEach(function (p) { if (p.homologacao) mes(p.homologacao.slice(0, 7)).homologacoes.push(p); });
    (o.empenhos || []).forEach(function (e) {
      if (e.data) { var m = mes(e.data.slice(0, 7)); m.empenhos += 1; m.empenhado += valorEmpenhado(e) || 0; }
      pagos(e).forEach(function (p) { if (p.data) { var x = mes(p.data.slice(0, 7)); x.pagamentos += 1; x.pago += p.valor || 0; } });
    });
    return Object.keys(M).sort().map(function (k) { return M[k]; });
  }

  // ---------------------------------------------------------------- blocos da página (texto HTML)

  function linhaFonte(rotulo, portal, tce, conf, motivos, extra) {
    return '<tr><th scope="row">' + rotulo + '</th><td class="r">' + portal + '</td><td class="r">' + tce + '</td><td>' +
      (conf ? sinal(conf.situacao) + (motivo(conf, motivos) ? ' <small>' + esc(motivo(conf, motivos)) + '</small>' : '') : '<small>sem dado para conferir</small>') + (extra || '') + '</td></tr>';
  }
  function blocoConferencia(o, motivos) {
    var ch = o.chegada || {}, re = o.rendimento || {}, cl = o.classificacao || {}, t = o.totais || {}, pg = t.pago || {}, c = o.conferencia || {};
    var s = CONF ? CONF.sinais(c) : {};
    function contagem(k) {
      var d = c[k] || {}, n = Object.keys(d).reduce(function (a, x) { return a + d[x]; }, 0);
      return n ? ' <small>' + Object.keys(d).map(function (x) { return d[x] + ' ' + ((CONF && CONF.SINAL[x] && CONF.SINAL[x].nome) || x).toLowerCase(); }).join(', ') + ' (de ' + plural(n, 'empenho', 'empenhos') + ')</small>' : '';
    }
    return '<div class="tabela-box"><table class="tabela ed-conf"><thead><tr><th>Dado</th><th class="r">Portal da Prefeitura</th><th class="r">TCE</th><th>Conferência</th></tr></thead><tbody>' +
      linhaFonte('Tipo da emenda', esc((cl.fontes || {}).portal || '—'), esc(((cl.fontes || {}).tce || {}).tipo || '—'), cl.conferencia, motivos) +
      linhaFonte('Valor que chegou', brl((ch.portal || {}).repassado), brl((ch.tce || {}).recebido), ch.conferencia, motivos) +
      linhaFonte('Rendimento', brl(re.portal), brl((re.tce || {}).total), re.conferencia && re.conferencia.situacao !== 'igual' ? re.conferencia : null, motivos,
        re.conferencia && re.conferencia.situacao === 'igual' ? '' : '') +
      '<tr><th scope="row">Empenhado</th><td class="r">' + brl(t.empenhado) + '</td><td class="r"><small>por empenho, abaixo</small></td><td>' + sinal(s.empenhado) + contagem('empenhado') + '</td></tr>' +
      '<tr><th scope="row">Pago</th><td class="r">' + brl(pg.portal_emendas) + ' <small>módulo de emendas</small><br>' + brl(pg.portal_empenhos) + ' <small>módulo de empenhos</small></td><td class="r">' + brl(pg.tce) + '</td><td>' + sinal(s.pago) + contagem('pagamentos') + '</td></tr>' +
      '</tbody></table></div>';
  }

  function blocoVinculo(o, motivos) {
    var v = o.vinculo_tce;
    if (!v) return o.fontes && o.fontes.tce ? '' : '<p class="nota-mini">Esta emenda não tem registro nos arquivos do TCE.</p>';
    if (v.situacao === 'ambiguo') return '<p class="em-aviso">' + esc(CONF ? CONF.avisoVinculo(v, motivos) : v.motivo) + '</p>';
    return '<p class="nota-mini">Como esta emenda foi ligada ao registro do TCE: pelo ' + (v.por === 'proposta' ? 'número da proposta' : 'número da emenda') + ' (' + esc(v.criterio || '') + ')' +
      (o.proposta_no_tce ? '. No TCE ela aparece como proposta ' + esc(o.proposta_no_tce) : '') + '.</p>';
  }

  function blocoTempo(o) {
    var L = linhaDoTempo(o);
    if (!L.length) return '<p class="nota-mini">Nenhuma data registrada nas fontes para esta emenda.</p>';
    return '<ol class="ed-tempo">' + L.map(function (m) {
      var itens = [];
      if (m.chegou) itens.push('<li><b>Chegou à Prefeitura:</b> ' + brl(m.chegou) + ' <small>(TCE)</small></li>');
      m.homologacoes.forEach(function (p) {
        itens.push('<li><b>Licitação homologada</b> em ' + dia(p.homologacao) + ': <a href="#' + ancoraProc(p) + '">' + esc([p.modalidade, p.edital].filter(Boolean).join(' ')) + '</a>' +
          (p.homologada_antes_da_chegada === true ? ' <small>· antes da chegada do dinheiro</small>' : p.homologada_antes_da_chegada === false ? ' <small>· depois da chegada do dinheiro</small>' : '') + '</li>');
      });
      if (m.empenhos) itens.push('<li><b>' + plural(m.empenhos, 'empenho', 'empenhos') + ':</b> ' + brl(m.empenhado) + '</li>');
      if (m.pagamentos) itens.push('<li><b>' + plural(m.pagamentos, 'pagamento', 'pagamentos') + ':</b> ' + brl(m.pago) + '</li>');
      return '<li><span class="ed-mes">' + mesAno(m.mes) + '</span><ul>' + itens.join('') + '</ul></li>';
    }).join('') + '</ol>';
  }

  function blocoEmpresas(o) {
    var L = o.empresas || [];
    if (!L.length) return '';
    return '<h2 id="empresas">Empresas</h2><div class="tabela-box"><table class="tabela"><thead><tr><th>Empresa</th><th class="r">Empenhos</th><th class="r">Empenhado</th><th class="r">Pago</th></tr></thead><tbody>' +
      L.map(function (x) { return '<tr><td>' + credor(x) + '</td><td class="r">' + x.empenhos + '</td><td class="r">' + brl(x.empenhado) + '</td><td class="r">' + brl(x.pago) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }

  function fonteSimNao(v) { return v === true ? 'sim' : v === false ? 'não' : '—'; }
  function blocoEmpenho(e, motivos) {
    var emp = e.empenhado || {}, pg = e.pago || {}, proc = e.processo, rp = e.restos_a_pagar, pz = e.prazos || {};
    var ce = emp.conferencia, cp = pg.conferencia, cm = pg.modulo_emendas;
    var h = '<details class="ed-emp" id="' + ancora(e) + '"><summary><b>Empenho ' + esc(e.numero) + '/' + e.ano + '</b> · ' + dia(e.data) + ' · ' + credor(e.credor) +
      '<span class="ed-val">empenhado ' + brl(valorEmpenhado(e)) + ' ' + sinal(ce && ce.situacao) + ' · pago ' + brl(valorPago(e)) + ' ' + sinal(cp && cp.situacao) + '</span></summary><div class="ed-corpo">';
    if (e.historico) h += '<p>' + esc(e.historico) + '</p>';
    h += '<div class="tabela-box"><table class="tabela ed-conf"><thead><tr><th>Dado</th><th class="r">Portal da Prefeitura</th><th class="r">TCE</th><th>Conferência</th></tr></thead><tbody>' +
      linhaFonte('Empenhado', brl(emp.portal) + (emp.portal_empenhos != null ? '<br>' + brl(emp.portal_empenhos) + ' <small>módulo de empenhos</small>' : ''), brl(emp.tce), ce, motivos) +
      linhaFonte('Pago', brl(pg.portal_empenhos) + ' <small>módulo de empenhos</small><br>' + brl(pg.portal_emendas) + ' <small>módulo de emendas</small>', brl(pg.tce), cp, motivos,
        cm && cm.situacao !== 'igual' ? '<br>' + sinal(cm.situacao) + ' <small>entre os dois módulos do portal: ' + esc(motivo(cm, motivos)) + '</small>' : '') +
      '</tbody></table></div>';
    if ((e.liquidacoes || []).length) {
      h += '<h4>Liquidações e notas fiscais</h4><ul class="lista-caixa">' + e.liquidacoes.map(function (l) {
        var nf = l.nota_fiscal;
        return '<li><b>' + dia(l.data) + '</b> · liquidação ' + esc(l.numero) + ' · ' + brl(l.valor) + (l.vencimento ? ' · vencimento ' + dia(l.vencimento) : '') +
          (nf ? '<br><span>Nota fiscal ' + esc(nf.numero) + (nf.emissao ? ', emitida em ' + dia(nf.emissao) : '') + (nf.valor != null ? ', ' + brl(nf.valor) : '') + '</span>' : '') + '</li>';
      }).join('') + '</ul>';
    }
    if ((e.pagamentos || []).length) {
      h += '<h4>Pagamentos</h4><div class="tabela-box"><table class="tabela"><thead><tr><th>Data</th><th>Tipo</th><th class="r">Valor</th><th>No portal</th><th>No TCE</th></tr></thead><tbody>' + e.pagamentos.map(function (p) {
        return '<tr' + (p.tipo === 'estorno' || p.estornado ? ' class="ed-estorno"' : '') + '><td>' + dia(p.data) + '</td><td>' + esc(p.tipo) + (p.estornado ? ' <small>(estornado)</small>' : '') + (p.lancamento ? ' <small>· lançamento ' + esc(p.lancamento) + '</small>' : '') +
          '</td><td class="r">' + brl(p.valor) + '</td><td>' + fonteSimNao(p.portal) + '</td><td>' + fonteSimNao(p.tce) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    } else h += '<p class="nota-mini">Nenhum pagamento registrado para este empenho.</p>';
    var fatos = [];
    if (rp) fatos.push('Restos a pagar (TCE): inscrito ' + brl(rp.inscrito) + ', pago ' + brl(rp.pago) + ', cancelado ' + brl(rp.cancelado));
    if (pz.dias_empenho_ate_1o_pagamento != null) fatos.push(plural(pz.dias_empenho_ate_1o_pagamento, 'dia', 'dias') + ' do empenho ao 1º pagamento' +
      (pz.dias_empenho_ate_ultimo_pagamento != null && pz.dias_empenho_ate_ultimo_pagamento !== pz.dias_empenho_ate_1o_pagamento ? ' e ' + pz.dias_empenho_ate_ultimo_pagamento + ' até o último' : ''));
    if (pz.dias_1o_vencimento_nf_ate_1o_pagamento != null) fatos.push(plural(pz.dias_1o_vencimento_nf_ate_1o_pagamento, 'dia', 'dias') + ' do 1º vencimento de nota fiscal ao 1º pagamento');
    if (fatos.length) h += '<ul class="ed-fatos">' + fatos.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>';
    if (proc) {
      h += '<p><b>Processo de compra:</b> ' + esc(proc.tipo || '') + (proc.numero ? ' ' + (proc.vinculo ? '<a href="#' + ancoraProc(proc) + '">' + esc(proc.numero) + '</a>' : esc(proc.numero)) : '') +
        (proc.modalidade ? ' · ' + esc(proc.modalidade) + (proc.numero_modalidade ? ' ' + esc(proc.numero_modalidade) : '') : '') +
        (proc.vinculo ? ' <small>· ligado à licitação ' + (proc.vinculo === 'edital' ? 'pelo número do edital' : 'pelo número do processo e pelo credor') + '</small>' : '') +
        (proc.credor_consta_entre_vencedores === true ? ' <small>· o credor consta entre os vencedores</small>' : proc.credor_consta_entre_vencedores === false ? ' <small>· o credor não consta entre os vencedores coletados</small>' : '') + '</p>';
    }
    return h + '</div></details>';
  }

  function blocoProcesso(p) {
    var linhas = [];
    if (p.situacao) linhas.push('Situação: ' + esc(p.situacao));
    if (p.forma) linhas.push('Forma: ' + esc(p.forma));
    if (p.valor_estimado != null) linhas.push('Valor estimado: ' + brl(p.valor_estimado));
    if (p.valor_homologado != null) linhas.push('Valor homologado: ' + brl(p.valor_homologado));
    if (p.homologacao) linhas.push('Homologada em ' + dia(p.homologacao) + (p.homologada_antes_da_chegada === true ? ', antes da chegada do dinheiro da emenda' : p.homologada_antes_da_chegada === false ? ', depois da chegada do dinheiro da emenda' : ''));
    return '<article class="em-card" id="' + ancoraProc(p) + '"><p class="ctrl-meta">' + esc([p.tipo, p.modalidade].filter(Boolean).join(' · ')) + '</p><h3>Processo ' + esc(p.numero) + (p.edital ? ' <small>· edital ' + esc(p.edital) + '</small>' : '') + '</h3>' +
      (p.objeto ? '<p>' + esc(p.objeto) + '</p>' : '') + '<ul class="ed-fatos">' + linhas.map(function (l) { return '<li>' + l + '</li>'; }).join('') + '</ul>' +
      ((p.vencedores || []).length ? '<h4>Vencedores</h4><ul class="lista-caixa">' + p.vencedores.map(function (v) { return '<li>' + credor(v) + (v.valor != null ? ' · ' + brl(v.valor) : '') + '</li>'; }).join('') + '</ul>' : '') +
      ((p.documentos || []).length ? '<details class="fc-detalhes"><summary>' + plural(p.documentos.length, 'documento oficial', 'documentos oficiais') + '</summary><ul class="lista-caixa">' + p.documentos.map(function (d) { return '<li>' + link(d.url, d.nome || 'documento') + '</li>'; }).join('') + '</ul></details>' : '') + '</article>';
  }

  function blocoCadastro(o) {
    var i = o.indicacao || {}, ch = o.chegada || {}, itens = [];
    function par(rot, v) { if (v && String(v).trim() && String(v).trim() !== '.') itens.push('<dt>' + rot + '</dt><dd>' + esc(v) + '</dd>'); }
    par('Área', i.area); par('Subfunção', i.subfuncao); par('Destinação', i.destinacao); par('Lei', i.lei); par('Exercício', i.exercicio); par('Prazo', i.prazo);
    par('Órgão repassador', i.orgao_repassador); par('Origem do recurso', i.origem_recurso); par('Beneficiário', i.beneficiario);
    (ch.contas || []).forEach(function (c) { par('Conta da emenda', [c.banco, c.descricao].filter(Boolean).join(' · ')); });
    var h = itens.length ? '<dl class="ed-dl">' + itens.join('') + '</dl>' : '';
    if ((i.contratos || []).length) h += '<h4>Contratos informados no portal</h4><ul class="lista-caixa">' + i.contratos.map(function (c) { return '<li>' + esc([c.tipo, c.numero].filter(Boolean).join(' ')) + (c.processo ? ' · processo ' + esc(c.processo) : '') + (c.contratado ? ' · ' + esc(c.contratado) + (c.cnpj ? ' <small>· CNPJ ' + esc(c.cnpj) + '</small>' : '') : '') + '</li>'; }).join('') + '</ul>';
    if ((o.dotacao || []).length) h += '<h4>Dotação orçamentária</h4><ul class="lista-caixa">' + o.dotacao.map(function (d) { return '<li>' + [d.secretaria, d.programa, d.acao, d.natureza, d.fonte_recurso].filter(Boolean).map(esc).join('<br>') + (d.ficha ? '<br><small>ficha ' + esc(d.ficha) + '</small>' : '') + '</li>'; }).join('') + '</ul>';
    if ((o.documentos || []).length) h += '<h4>Documentos oficiais</h4><ul class="lista-caixa">' + o.documentos.map(function (d) { return '<li>' + link(d.url, d.nome || 'documento') + '</li>'; }).join('') + '</ul>';
    return h ? '<h2 id="cadastro">Cadastro da emenda</h2>' + h : '';
  }

  function blocoFontes(o, coleta) {
    var g = o.origem || {}, L = [];
    if (g.portal_emendas) L.push('<li>' + link(g.portal_emendas.url, 'Esta emenda no Portal da Transparência da Prefeitura') + '</li>');
    if (g.portal_empenhos) L.push('<li>' + link(g.portal_empenhos.url, 'Portal da Transparência da Prefeitura') + ' <small>· ' + esc(g.portal_empenhos.consulta || '') + '</small></li>');
    if (g.tce) {
      L.push('<li>' + link(g.tce.url, 'Tribunal de Contas do Estado: página de Cruzeiro') + (g.tce.publicado_ate ? ' <small>· publicado até ' + mesAno(g.tce.publicado_ate) + '</small>' : '') +
        ((g.tce.arquivos || []).length ? '<ul>' + g.tce.arquivos.map(function (u) { return '<li>' + link(u, String(u).split('/').pop()) + '</li>'; }).join('') + '</ul>' : '') + '</li>');
    }
    if (g.transferegov) L.push('<li>' + link(g.transferegov.url, 'Plano de trabalho no Transferegov') + '</li>');
    if (o.fontes && o.fontes.documento_oficial) L.push('<li>' + esc(o.fontes.documento_oficial) + '</li>');
    var c = coleta || {}, datas = [c.portal && c.portal.coletado_em ? 'portal coletado em ' + dia(c.portal.coletado_em) : '', c.tce && c.tce.coletado_em ? 'TCE coletado em ' + dia(c.tce.coletado_em) : ''].filter(Boolean).join(' · ');
    return '<h2 id="fontes">Fontes</h2><ul class="ed-fontes">' + L.join('') + '</ul>' + (datas ? '<p class="nota-mini">' + datas + '.</p>' : '');
  }

  // A página inteira. `ctx`: { motivos, fontes } (do cabeçalho do resumo).
  function render(o, ctx) {
    ctx = ctx || {};
    var mot = ctx.motivos || {}, i = o.indicacao || {}, cl = o.classificacao || {}, t = o.totais || {}, pg = t.pago || {}, ch = o.chegada || {};
    var s = CONF ? CONF.sinais(o.conferencia) : {};
    var chegou = (ch.tce || {}).recebido != null ? ch.tce.recebido : (ch.portal || {}).repassado;
    var pago = pg.portal_empenhos != null ? pg.portal_empenhos : (pg.tce != null ? pg.tce : pg.portal_emendas);
    function et(rot, v, sit, sub) { return '<div class="et ' + (v > 0.5 ? 'et-ok' : 'et-nd') + '"><span class="et-rot">' + rot + (sit ? ' ' + sinal(sit) : '') + '</span><b>' + (v > 0.5 ? brl(v) : '—') + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>'; }
    var emps = o.empenhos || [], procs = o.processos || [];
    var h = '<p class="ctrl-meta">' + [o.esfera ? 'Emenda ' + o.esfera : '', (cl.fontes || {}).portal || ((cl.fontes || {}).tce || {}).tipo, i.area].filter(Boolean).map(esc).join(' · ') + '</p>' +
      '<h1 class="ed-titulo">' + (o.autor ? esc(o.autor) : 'Autor não informado no registro') + ' <small>· ' + (o.numero ? 'nº ' + esc(o.numero) : 'sem número') + (o.ano ? ' · ' + o.ano : '') + '</small></h1>' +
      '<p>' + (i.situacao ? '<span class="selo selo-atencao">' + esc(i.situacao) + '</span> ' : '') + (cl.pix ? '<span class="selo selo-pix">Emenda Pix</span>' : '') + '</p>' +
      (i.objeto ? '<p class="em-obj"><b>' + esc(i.objeto) + '</b></p>' : '') +
      (o.aviso ? '<p class="em-aviso">' + esc(o.aviso) + '</p>' : '') +
      '<div class="etapas">' + et('Indicado', t.indicado, null, i.lei ? esc(i.lei) : '') +
      et('Chegou à Prefeitura', chegou, s.chegada, (ch.tce || {}).primeiro_mes ? 'em ' + mesAno(ch.tce.primeiro_mes) : '') +
      et('Empenhado', t.empenhado, s.empenhado, emps.length ? plural(emps.length, 'empenho', 'empenhos') : '') +
      et('Pago', pago, s.pago, (o.empresas || []).length ? plural(o.empresas.length, 'empresa', 'empresas') : '') + '</div>' +
      (t.rendendo ? '<p class="nota-mini">' + (t.rendendo.situacao === 'rendendo' ? 'O dinheiro está na conta, rendendo, desde ' : 'O dinheiro ficou na conta, rendendo, a partir de ') + mesAno(t.rendendo.desde) + '.</p>' : '') +
      '<h2 id="conferencia">Conferência entre as fontes</h2>' + blocoConferencia(o, mot) + blocoVinculo(o, mot) +
      '<h2 id="tempo">Linha do tempo</h2>' + blocoTempo(o) +
      blocoEmpresas(o) +
      (emps.length ? '<h2 id="empenhos">Empenhos <small>(' + emps.length + ')</small></h2>' + emps.map(function (e) { return blocoEmpenho(e, mot); }).join('') : '<h2 id="empenhos">Empenhos</h2><p class="nota-mini">Nenhum empenho ligado a esta emenda nas fontes.</p>') +
      (procs.length ? '<h2 id="processos">Processos de compra <small>(' + procs.length + ')</small></h2>' + procs.map(blocoProcesso).join('') : '') +
      blocoCadastro(o) + blocoFontes(o, ctx.fontes);
    return h;
  }

  var api = { achar: achar, endereco: endereco, linhaDoTempo: linhaDoTempo, render: render, ancora: ancora };
  raiz.EmendaDet = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  // ---------------------------------------------------------------- a tela
  if (typeof document === 'undefined' || !document.querySelector('#ed-conteudo')) return;
  var alvo = document.querySelector('#ed-conteudo'), u = new URLSearchParams(location.search), v = '?v=' + Date.now();
  function falha(txt) { alvo.innerHTML = '<p class="em-aviso">' + esc(txt) + '</p><p><a href="emendas.html">Voltar para a lista de emendas</a></p>'; }
  fetch('dados/emendas-resumo.json' + v).then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (R) {
    var linha = achar(R, u.get('n'), u.get('id'));
    if (!linha || !/^[a-z0-9-]+$/.test(linha.id)) return falha('Emenda não encontrada. Confira o número no endereço.');
    return fetch('dados/emendas/' + linha.id + '.json' + v).then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (o) {
      document.title = 'Emenda ' + (o.numero || '') + ' · Observatório Cidadão de Cruzeiro';
      alvo.innerHTML = render(o, R);
      // Endereço com #empenho-<número>-<ano> abre o empenho.
      var a = location.hash && /^#[a-z0-9-]+$/.test(location.hash) ? document.querySelector(location.hash) : null;
      if (a) { if (a.tagName === 'DETAILS') a.open = true; a.scrollIntoView(); }
    });
  }).catch(function () { falha('Não foi possível carregar os dados desta emenda agora.'); });
})(typeof globalThis !== 'undefined' ? globalThis : this);
