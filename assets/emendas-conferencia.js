// Conferência entre o portal da Prefeitura e o TCE, calculada pelo coletor e gravada em dados/emendas-resumo.json.
// Aqui ficam só as contas, sem tela, para poderem ser testadas com `node --test testes/`.
(function (raiz) {
  function soConfere(contagem) {
    var k = Object.keys(contagem || {});
    return k.length > 0 && k.every(function (x) { return x === 'confere'; });
  }

  // O resumo só vale se foi calculado sobre os mesmos arquivos que a página está mostrando.
  function resumoValido(R, tceAtualizado, portalAtualizado) {
    var f = R && R.fontes;
    return !!(f && Array.isArray(R.emendas) && f.tce && f.portal && f.tce.coletado_em === tceAtualizado && f.portal.coletado_em === portalAtualizado);
  }

  // Sinal de cada etapa do cartão, pela pior situação entre os dados dela.
  //  confere:        o valor mostrado é igual nas duas fontes;
  //  explicada:      há diferença, com explicação conhecida (ex.: o módulo de emendas mostra o pagamento sem a retenção);
  //  tce_aguardando: o TCE ainda não publicou o mês;
  //  so_no_tce:      só o TCE tem o dado (ou o portal mostra só parte dele);
  //  diverge:        as fontes dizem coisas diferentes, sem explicação nos dados.
  // O rendimento nunca recebe "confere": o portal só o mostra para parte das emendas e do período.
  var ORDEM = ['diverge', 'so_no_tce', 'tce_aguardando', 'explicada', 'confere'];
  function norm(s) { return s === 'portal_parcial' ? 'so_no_tce' : s; }
  function pior(lista) {
    lista = lista.map(norm);
    for (var i = 0; i < ORDEM.length; i++) if (lista.indexOf(ORDEM[i]) >= 0) return ORDEM[i];
    return null;
  }
  function sinais(conf) {
    conf = conf || {};
    var pag = Object.keys(conf.pagamentos || {}), mod = Object.keys(conf.modulo_emendas || {}).filter(function (x) { return x !== 'igual'; });
    var rend = conf.rendimento && conf.rendimento.situacao;
    return {
      chegada: conf.chegada && conf.chegada.situacao ? pior([conf.chegada.situacao]) : null,
      rendimento: rend && rend !== 'igual' && rend !== 'confere' ? pior([rend]) : null,
      empenhado: pior(Object.keys(conf.empenhado || {})),
      // O cartão mostra o pago do módulo de emendas: o sinal junta a conferência dos pagamentos com a desse módulo.
      pago: pag.length ? pior(pag.concat(mod)) : (mod.indexOf('diverge') >= 0 ? 'diverge' : null)
    };
  }
  // Em que etapas o valor mostrado está comprovado pelo TCE (o carimbo "TCE ✓").
  function carimbos(conf) {
    var s = sinais(conf);
    return { chegada: s.chegada === 'confere', empenhado: s.empenhado === 'confere', pago: s.pago === 'confere' };
  }

  var SINAL = {
    confere: { classe: '', texto: 'TCE ✓', nome: 'Confere', titulo: 'Valor igual ao que a Prefeitura informou ao Tribunal de Contas do Estado' },
    explicada: { classe: 'car-exp', texto: 'TCE ✓ ⓘ', nome: 'Diferença explicada', titulo: 'Há diferença entre o portal e o TCE, com explicação conhecida' },
    so_no_tce: { classe: 'car-so', texto: 'TCE ●', nome: 'Só no TCE', titulo: 'O dado só aparece nos arquivos do TCE; o portal da Prefeitura não mostra, ou mostra só parte' },
    tce_aguardando: { classe: 'car-ag', texto: 'TCE …', nome: 'TCE aguardando', titulo: 'O TCE ainda não publicou o mês deste dado' },
    diverge: { classe: 'car-div', texto: '⚠ diverge', nome: 'Divergência', titulo: 'O portal e o TCE informam coisas diferentes, sem explicação nos dados' }
  };
  function selo(sit) {
    var s = SINAL[sit];
    return s ? '<span class="carimbo' + (s.classe ? ' ' + s.classe : '') + '" title="' + s.titulo + '">' + s.texto + '</span>' : '';
  }

  // Explicações que acompanham os sinais: uma linha por situação e motivo, com os números de cada fonte.
  var DADO = { chegada: 'valor que chegou', rendimento: 'rendimento', classificacao: 'tipo da emenda', empenhado: 'valor empenhado', pago: 'valor pago', modulo_emendas: 'valor pago no módulo de emendas' };
  var SEM_MOTIVO = { portal_parcial: 'o portal mostra só parte do rendimento; o total está no TCE', diverge: 'não há explicação nos dados' };
  function dinheiro(v) { return typeof v === 'number' ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : (v == null || v === '' ? 'sem registro' : String(v)); }
  function valores(x) {
    if (x.dado === 'modulo_emendas') return 'módulo de emendas ' + dinheiro(x.portal_emendas) + ', módulo de empenhos ' + dinheiro(x.portal_empenhos);
    return 'portal ' + dinheiro(x.portal) + (x.portal_empenhos != null ? ', módulo de empenhos do portal ' + dinheiro(x.portal_empenhos) : '') + ', TCE ' + dinheiro(x.tce);
  }
  function explicacoes(excecoes, motivos, maximo) {
    var grupos = {}, chaves = [];
    maximo = maximo || 3;
    (excecoes || []).forEach(function (x) {
      var k = norm(x.situacao) + '|' + (x.motivo || x.situacao);
      if (!grupos[k]) { grupos[k] = { situacao: norm(x.situacao), motivo: x.motivo, bruta: x.situacao, itens: [] }; chaves.push(k); }
      grupos[k].itens.push(x);
    });
    chaves.sort(function (a, b) { return ORDEM.indexOf(grupos[a].situacao) - ORDEM.indexOf(grupos[b].situacao); });
    return chaves.map(function (k) {
      var g = grupos[k], dados = [], qtd = {};
      g.itens.forEach(function (x) { if (dados.indexOf(x.dado) < 0) dados.push(x.dado); if (x.empenho) qtd[x.dado] = (qtd[x.dado] || 0) + 1; });
      var oQue = dados.map(function (d) { return DADO[d] + (qtd[d] ? ' (' + qtd[d] + (qtd[d] === 1 ? ' empenho' : ' empenhos') + ')' : ''); }).join(', ');
      var porque = (g.motivo && ((motivos || {})[g.motivo] || g.motivo)) || SEM_MOTIVO[g.bruta] || '';
      if (g.situacao === 'diverge' && g.motivo === 'valores_diferentes') porque += '; ' + SEM_MOTIVO.diverge;
      // Os números: sempre nos dados da emenda; nos empenhos, só onde há diferença de valor (o mês não publicado não tem o que comparar).
      var comNumero = g.itens.filter(function (x) { return !x.empenho || g.situacao === 'diverge' || g.situacao === 'explicada'; });
      var maiuscula = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
      var numeros = comNumero.slice(0, maximo).map(function (x) {
        if (!x.empenho && comNumero.length === 1) return maiuscula(valores(x));   // um dado só: o nome já está no começo da linha
        return (x.empenho ? 'Empenho ' + x.empenho : maiuscula(DADO[x.dado])) + ': ' + valores(x);
      }).join('; ');
      if (comNumero.length > maximo) numeros += '; e mais ' + (comNumero.length - maximo);
      return { situacao: g.situacao, texto: maiuscula(oQue) + (porque ? ': ' + porque : '') + '.' + (numeros ? ' ' + numeros + '.' : '') };
    });
  }

  // Filtro "Conferência com o TCE": a emenda entra numa opção quando qualquer dado dela está naquela situação;
  // "confere" exige tudo conferido; "sem" é a emenda sem nenhum dado que dê para conferir.
  var OPCOES = ['diverge', 'so_no_tce', 'tce_aguardando', 'explicada', 'confere', 'sem'];
  function naConferencia(conf, opcao) {
    var sits = ((conf || {}).situacoes || []).map(norm);
    if (opcao === 'confere') return !!(conf && conf.tudo_confere);
    if (opcao === 'sem') return sits.length === 0;
    return sits.indexOf(opcao) >= 0;
  }
  function contarConferencia(confs) {
    var n = {};
    OPCOES.forEach(function (o) { n[o] = confs.filter(function (c) { return naConferencia(c, o); }).length; });
    return n;
  }

  // Quem é par de quem. O coletor decide (pelo número, pela proposta, ou nenhum, se for ambíguo) e a página só segue.
  // Devolve, para cada emenda do portal, a linha do resumo e a emenda do TCE; e as emendas que só existem no TCE.
  function parear(P, T, R) {
    var linha = {}, tcePorId = {}, usados = {}, porPortal = {}, soTce = [];
    R.emendas.forEach(function (r) { linha[r.id] = r; });
    T.forEach(function (t) { tcePorId[t.id] = t; });
    P.forEach(function (p) {
      var r = linha['p' + p.id] || null, t = r && r.tce_id ? tcePorId[r.tce_id] || null : null;
      if (t) usados[t.id] = 1;
      porPortal[p.id] = { resumo: r, tce: t };
    });
    R.emendas.forEach(function (r) {
      if (r.fontes && r.fontes.tce && !r.fontes.portal && r.tce_id && tcePorId[r.tce_id] && !usados[r.tce_id]) { usados[r.tce_id] = 1; soTce.push({ resumo: r, tce: tcePorId[r.tce_id] }); }
    });
    return { porPortal: porPortal, soTce: soTce };
  }

  // Texto que explica, no cartão, por que a emenda não tem uma proposta do TCE atribuída.
  function avisoVinculo(v, motivos) {
    if (!v || v.situacao !== 'ambiguo') return '';
    var cands = (v.candidatas || []).map(function (c) { return c.proposta; }).filter(Boolean);
    var outras = (v.emendas_do_portal || []);
    return 'Sem proposta do TCE atribuída: ' + ((motivos || {})[v.motivo] || v.motivo) + '.' +
      (cands.length ? ' Propostas possíveis: ' + cands.join(' e ') + '.' : '') +
      (outras.length > 1 ? ' Emendas do portal na mesma situação: ' + outras.join(' e ') + '.' : '') +
      ' O valor que chegou é igual nas propostas e por isso é mostrado; o rendimento informado ao TCE é diferente em cada uma e não é atribuído a esta emenda.';
  }

  // Em que valores o portal e o TCE dizem coisas diferentes, sem explicação conhecida.
  // Só valores em dinheiro: chegada, rendimento, empenhado e pago. Classificação e vínculo ambíguo não entram;
  // diferença com explicação conhecida ("explicada") e mês que o TCE ainda não publicou também não.
  function divergencias(conf) {
    conf = conf || {};
    var d = [];
    ['chegada', 'rendimento'].forEach(function (k) {
      if (conf[k] && conf[k].situacao === 'diverge') d.push({ etapa: k, motivo: conf[k].motivo || null });
    });
    [['empenhado', 'empenhado'], ['pagamentos', 'pago']].forEach(function (x) {
      var c = conf[x[0]] || {}, total = Object.keys(c).reduce(function (s, k) { return s + c[k]; }, 0);
      if (c.diverge > 0) d.push({ etapa: x[1], empenhos: c.diverge, de: total });
    });
    return d;
  }

  var api = { sinais: sinais, selo: selo, SINAL: SINAL, explicacoes: explicacoes, naConferencia: naConferencia, contarConferencia: contarConferencia, divergencias: divergencias, carimbos: carimbos, parear: parear, resumoValido: resumoValido, avisoVinculo: avisoVinculo };
  raiz.EmendasConf = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
