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
  var CONF = typeof EmendasConf !== 'undefined' ? EmendasConf : null;   // assets/emendas-conferencia.js

  function etapa(ok, rot, val, sub, extra) {
    return '<div class="et ' + (ok === true ? 'et-ok' : ok === false ? 'et-nao' : 'et-nd') + '"><span class="et-rot">' + rot + '</span><b>' + val + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + (extra || '') + '</div>';
  }
  function rendeu(e) {
    var t = parado(e), r = '';
    if (e.rendimentos > 1) r = rendimento(e);
    return r || t ? '<small class="et-extra">' + (r ? '<span class="et-rend">' + r + '</span>' : '') + (t ? '<span>' + t + '</span>' : '') + '</small>' : '';
  }
  function rendimento(e) {
    var pct = e.recebido > 0.5 ? e.rendimentos / e.recebido * 100 : 0;
    return 'rendeu +' + brl.format(e.rendimentos) + (pct ? ' (' + (pct < 0.01 ? 'menos de 0,01' : pct.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + '%)' : '');
  }
  function linhaEmp(i) {
    return '<li><b>' + esc(i.data) + '</b> · ' + esc(i.credor) + ' · empenhado ' + brl.format(i.empenhado) + (i.pago ? ' · pago ' + brl.format(i.pago) : ' · <span class="tc-sem">ainda não pago no ano</span>') +
      '<br><span>' + esc(i.historico || i.acao) + '</span></li>';
  }
  function duracao(n) { var a = Math.floor(n / 12), m = n % 12, t = []; if (a) t.push(a + (a === 1 ? ' ano' : ' anos')); if (m) t.push(m + (m === 1 ? ' mês' : ' meses')); return t.join(' e '); }
  function mesesEntre(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }
  // Tempo parado: sem nada pago, conta da chegada até a última atualização; com pagamento, só se sabe a data do empenho (o TCE e o portal não informam a data do pagamento).
  function parado(e) {
    if (!e.primeiro_recebimento || !(e.recebido > 0.5)) return '';
    if (!(e.pago > 0.5)) {
      // Só afirma "sem pagamento" quando o portal da Prefeitura acompanha a emenda: nas que vêm só do TCE o empenho pode existir sem estar ligado a ela.
      if (e.fonte !== 'portal' || /Finalizada|Cancel/.test(e.situacao || '')) return '';
      var n = mesesEntre(e.primeiro_recebimento, D.atualizado || new Date().toISOString());
      return n >= 1 ? 'há ' + duracao(n) + ' na conta, sem nenhum pagamento' : '';
    }
    var datas = (e.empenhos || []).map(function (i) { return String(i.data || '').split('/').reverse().join('-'); }).filter(function (x) { return /^\d{4}-\d{2}/.test(x); }).sort();
    var k = datas.length ? mesesEntre(e.primeiro_recebimento, datas[0]) : 0;
    return k >= 1 ? duracao(k) + ' entre a chegada e o 1º empenho' : '';
  }
  function cartao(e) {
    var emp = e.empenhos || [], mun = e.esfera === 'municipal';
    var tit = (e.autor ? esc(e.autor) : '<span class="nd">Autor não informado no registro</span>') + (e.numero ? ' <small>· nº ' + (e.detalhe ? '<a href="' + esc(e.detalhe) + '">' + esc(e.numero) + '</a>' : esc(e.numero)) + (e.proposta ? ' (proposta ' + esc(e.proposta) + ' no TCE)' : '') + (mun && e.ano ? ' · indicada em ' + e.ano + (e.exercicio ? ', orçamento de ' + esc(e.exercicio) : '') : (e.ano ? ' · ' + e.ano : '')) + '</small>' : '');
    var sit = e.situacao ? '<span class="selo ' + (/Finalizada/.test(e.situacao) ? '' : /Cancel/.test(e.situacao) ? 'selo-sem' : 'selo-atencao') + '">' + esc(e.situacao) + '</span>' : '';
    var nPag = e.pago > 0.5, parcial = nPag && e.pago < e.empenhado * 0.98;
    var pix = e.pix ? ' <span class="selo selo-pix" title="Transferência especial: o dinheiro vai direto para a conta da Prefeitura, sem convênio">Emenda Pix</span>' : '';
    return '<article class="em-card"><p class="ctrl-meta">' + [e.tipo, e.area, e.natureza, e.destino].filter(Boolean).map(esc).join(' · ') + '</p><h3>' + tit + ' ' + sit + pix + '</h3>' +
      (e.objeto ? '<p class="em-obj"><b>' + esc(e.objeto) + '</b>' + (e.beneficiario ? '<br><small>Beneficiário: ' + esc(e.beneficiario) + '</small>' : '') + '</p>' : '') +
      (e.docs && e.docs.length ? '<p class="em-docs">' + e.docs.map(function (x) { return '<a href="' + esc(x.url) + '" rel="noopener" target="_blank">📄 ' + esc(x.nome) + '</a>'; }).join('<br>') + '</p>' : '') +
      '<div class="etapas">' +
      etapa(e.indicado > 0 ? true : null, '1. Indicada', e.indicado > 0 ? curto(e.indicado) : '—', e.indicado > 0 ? (e.lei ? esc(e.lei) : (e.ano ? 'emenda de ' + e.ano : '')) : 'sem registro no portal') +
      (e.doacao ? etapa(null, '2. Bens doados', '?', 'sem registro público') + etapa(null, '3. Empenhada', 'não se aplica', 'compra feita pelo Ministério') + etapa(null, '4. Paga', 'não se aplica', '') : (
      (mun ? etapa(null, '2. Recurso', 'do próprio orçamento', 'não há repasse de fora') :
        etapa(e.recebido > 0.5 ? true : (e.indicado > 0 ? false : null), '2. Chegou à Prefeitura', e.recebido > 0.5 ? curto(e.recebido) : 'ainda não', e.primeiro_recebimento ? 'em ' + mesAno(e.primeiro_recebimento) + ((e.recebimentos || []).length > 1 ? ' (' + e.recebimentos.length + ' parcelas)' : '') : (e.recebido > 0.5 && e.fonte === 'portal' ? 'segundo o portal; o TCE ainda não registrou a entrada' : ''), rendeu(e))) +
      etapa(e.empenhado > 0.5 ? true : (e.indicado > 0 || e.recebido > 0 ? false : null), '3. Empenhada', e.empenhado > 0.5 ? curto(e.empenhado) : 'ainda não', emp.length ? emp.length + (emp.length === 1 ? ' empenho' : ' empenhos') : '') +
      etapa(nPag ? (parcial ? false : true) : (e.empenhado > 0.5 ? false : null), '4. Paga', nPag ? curto(e.pago) : (e.empenhado > 0.5 ? 'ainda não' : '—'), parcial ? 'falta pagar ' + curto(e.empenhado - e.pago) + ' do empenhado' : (e.visto_pago ? 'pagamento visto pelo Observatório em ' + e.visto_pago.split('-').reverse().join('/') : '')))) +
      (e.fotos && e.fotos.length ? etapa(true, '5. Entregue', 'com foto', e.fotos.length + (e.fotos.length === 1 ? ' foto' : ' fotos')) : etapa(null, '5. Entregue', '?', '<a href="#fotos">mande uma foto</a>')) +
      '</div>' + (e.fotos && e.fotos.length ? '<div class="em-fotos">' + e.fotos.map(function (f) { return '<figure><a href="' + esc(f.arquivo) + '" rel="noopener"><img src="' + esc(f.arquivo) + '" alt="' + esc(f.legenda || 'Foto do objeto da emenda') + '" loading="lazy"></a><figcaption>' + esc(f.legenda || '') + (f.data ? ' · ' + esc(f.data) : '') + (f.enviada_por ? ' · enviada por ' + esc(f.enviada_por) : '') + '</figcaption></figure>'; }).join('') + '</div>' : '') + (emp.length ? '<details class="fc-detalhes"><summary>Ver os empenhos</summary><ul class="lista-caixa">' + emp.map(linhaEmp).join('') + '</ul></details>' : '') +
      (e.aviso_vinculo ? '<p class="em-aviso">' + esc(e.aviso_vinculo) + '</p>' : '') +
      (e.detalhe ? '<p class="nota-mini"><a href="' + esc(e.detalhe) + '">Ver a emenda completa e a conferência com o TCE</a></p>' : '') +
      (e.aviso ? '<p class="em-aviso">' + esc(e.aviso) + (e.fonte_doc ? '<br><small>Fonte: ' + esc(e.fonte_doc) + '</small>' : '') + '</p>' : '') +
      (e.fonte === 'tce' ? '<p class="nota-mini">Esta emenda está nos arquivos enviados ao TCE, mas não aparece no módulo de emendas do portal da Prefeitura. Registro: ' + esc(e.descricao) + '</p>' : '') + '</article>';
  }
  // Ordena por: recentes (padrão), antigos, valores (indicado; sem indicação, o que chegou) ou rendimentos.
  function ordenar(L, ano, val, rend) {
    var o = $('#em-ordem').value;
    return L.slice().sort(function (a, b) {
      if (o === 'antigos') return (ano(a) || 9999) - (ano(b) || 9999);
      if (o === 'valores') return val(b) - val(a);
      if (o === 'rendimentos') return rend(b) - rend(a);
      return 0;
    });
  }
  function resumo() {
    var r = {};
    D.lista.forEach(function (e) { if (e.esfera !== ESF || !e.ano) return; var x = r[e.ano] || (r[e.ano] = { n: 0, ind: 0, rec: 0, rend: 0, emp: 0, pg: 0 }); x.n++; x.rend += e.rendimentos || 0; x.ind += e.indicado || 0; x.rec += e.recebido || 0; x.emp += e.empenhado || 0; x.pg += e.pago || 0; });
    var anos = Object.keys(r).sort().reverse(); if (!anos.length) return '';
    var mun = ESF === 'municipal';
    return '<div class="tabela-box"><table class="tabela"><thead><tr><th>' + (mun ? 'Indicadas em' : 'Emendas de') + '</th><th class="r">Quantas</th><th class="r">Indicado</th>' + (mun ? '' : '<th class="r">Chegou</th><th class="r">Rendeu</th>') + '<th class="r">Empenhado</th><th class="r">Pago</th><th class="r">Falta pagar</th></tr></thead><tbody>' +
      anos.map(function (a) { var x = r[a], falta = Math.max(0, x.ind - x.pg); return '<tr><td><b>' + a + '</b></td><td class="r">' + x.n + '</td><td class="r">' + curto(x.ind) + '</td>' + (mun ? '' : '<td class="r">' + curto(x.rec) + '</td><td class="r">' + (x.rend >= 1 && x.rend < 1000 ? brl.format(x.rend) : curto(x.rend)) + '</td>') + '<td class="r">' + curto(x.emp) + '</td><td class="r">' + curto(x.pg) + '</td><td class="r ' + (falta > 1 && (mun ? +a + 1 : +a) < new Date().getFullYear() ? 'cel-atencao' : '') + '">' + curto(falta) + '</td></tr>'; }).join('') +
      '</tbody></table></div><p class="nota-mini">"Falta pagar" = valor indicado menos o já pago, pelo portal da Prefeitura. Em laranja, emendas de orçamentos já encerrados com dinheiro ainda não pago.' + (mun ? '' : ' "Rendeu" = juros que o dinheiro da emenda ganhou aplicado na conta da Prefeitura enquanto não foi gasto. Esse valor continua reservado para a mesma emenda.') + '</p>';
  }
  function desenhar() {
    document.querySelectorAll('#abas-esf button').forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-esf') === ESF); });
    $('#em-explica').innerHTML = $('#explica-' + ESF).innerHTML;
    $('#em-resumo').innerHTML = resumo();
    var q = semAcento($('#em-busca').value).trim(), ano = $('#em-ano').value, aut = $('#em-autor').value, sit = $('#em-sit').value, tipo = $('#em-tipo').value;
    var E = D.lista.filter(function (e) {
      if (e.esfera !== ESF) return false;
      if (tipo === 'pix' && !e.pix) return false;
      if (ano && String(e.ano) !== ano) return false;
      if (aut && (e.autor || '(sem autor)') !== aut) return false;
      if (sit === 'pendente' && !(e.indicado > 0 && e.pago < e.indicado * 0.98)) return false;
      if (sit === 'zero' && !(e.pago < 0.5)) return false;
      if (sit === 'diverge' && !(e.diverge && e.diverge.length)) return false;
      if (sit === 'rendeu' && !(e.rendimentos > 1)) return false;
      if (q && !(/^[\d.\s-]{6,}$/.test(q) && (dig(e.numero).indexOf(dig(q)) >= 0 || dig(e.proposta).indexOf(dig(q)) >= 0)) && semAcento([e.autor, e.numero, e.objeto, e.beneficiario, e.descricao, e.destino].join(' ') + (e.empenhos || []).map(function (i) { return i.historico + i.credor; }).join(' ')).indexOf(q) < 0) return false;
      return true;
    });
    E = ordenar(E, function (e) { return e.ano; }, function (e) { return e.indicado || e.recebido || 0; }, function (e) { return e.rendimentos || 0; });
    var ind = E.reduce(function (a, e) { return a + (e.indicado || 0); }, 0), pg = E.reduce(function (a, e) { return a + (e.pago || 0); }, 0), rend = E.reduce(function (a, e) { return a + (e.rendimentos || 0); }, 0);
    $('#em-qtd').textContent = E.length + (E.length === 1 ? ' emenda' : ' emendas') + ' · ' + curto(ind) + ' indicados · ' + curto(pg) + ' pagos' + (rend >= 1 ? ' · ' + (rend < 1000 ? brl.format(rend) : curto(rend)) + ' de rendimento' : '');
    if (ESF === 'municipal') {
      var G = {};
      E.forEach(function (e) { var k = e.ano + '|' + (e.autor || '(sem autor)'); (G[k] = G[k] || []).push(e); });
      var chaves = Object.keys(G).sort(function (a, b) { var A = a.split('|'), B = b.split('|'); return B[0] - A[0] || A[1].localeCompare(B[1], 'pt'); });
      function somaG(c) { return function (k) { return G[k].reduce(function (a, e) { return a + (e[c] || 0); }, 0); }; }
      chaves = ordenar(chaves, function (k) { return +k.split('|')[0]; }, somaG('indicado'), somaG('rendimentos'));
      $('#em-lista').innerHTML = chaves.slice(0, MOSTRA).map(function (k) {
        var L = G[k], ano = k.split('|')[0], aut = k.split('|')[1];
        var ind = L.reduce(function (a, e) { return a + (e.indicado || 0); }, 0), emp = L.reduce(function (a, e) { return a + (e.empenhado || 0); }, 0), pg = L.reduce(function (a, e) { return a + (e.pago || 0); }, 0);
        var semPg = L.filter(function (e) { return e.pago < 0.5; }).length;
        return '<details class="em-grupo"><summary><div class="eg-cab"><span class="ctrl-meta">Indicadas em ' + ano + ' · orçamento de ' + (+ano + 1) + '</span><h3>' + esc(aut) + '</h3><span class="eg-n">' + L.length + (L.length === 1 ? ' indicação' : ' indicações') + (semPg ? ' · ' + semPg + ' sem nenhum pagamento' : '') + '</span></div>' +
          '<div class="etapas eg-et">' + etapa(true, 'Indicado', curto(ind), '') + etapa(emp > 0.5 ? true : false, 'Empenhado', curto(emp), '') + etapa(pg >= ind * 0.98 ? true : (pg > 0.5 ? false : false), 'Pago', curto(pg), ind - pg > 1 ? 'falta ' + curto(ind - pg) : '') + '</div>' +
          '<span class="eg-abrir">' + (L.length === 1 ? 'Ver a indicação' : 'Ver as ' + L.length + ' indicações') + '</span></summary>' + L.map(cartao).join('') + '</details>';
      }).join('') || '<p>Nenhuma emenda com esses filtros.</p>';
      $('#em-mais').hidden = chaves.length <= MOSTRA; $('#em-mais').textContent = 'Ver mais (' + (chaves.length - MOSTRA) + ' restantes)';
      $('#em-qtd').textContent = chaves.length + ' cartões (vereador por ano) · ' + $('#em-qtd').textContent;
    } else {
      $('#em-lista').innerHTML = E.slice(0, MOSTRA).map(cartao).join('') || '<p>Nenhuma emenda com esses filtros.</p>';
      $('#em-mais').hidden = E.length <= MOSTRA; $('#em-mais').textContent = 'Ver mais (' + (E.length - MOSTRA) + ' restantes)';
    }
  }
  function opcoes() {
    var anos = {}, autores = {};
    D.lista.forEach(function (e) { if (e.esfera === ESF) { if (e.ano) anos[e.ano] = 1; autores[e.autor || '(sem autor)'] = 1; } });
    $('#em-ano').innerHTML = '<option value="">Todos</option>' + Object.keys(anos).sort().reverse().map(function (a) { return '<option>' + a + '</option>'; }).join('');
    // O filtro de tipo só aparece na esfera que tem Emenda Pix (transferência especial é federal).
    var temPix = D.lista.some(function (e) { return e.esfera === ESF && e.pix; }), ft = $('#em-tipo');
    if (!temPix) ft.value = '';
    if (ft.parentNode) ft.parentNode.hidden = !temPix;
    $('#em-autor').innerHTML = '<option value="">Todos</option>' + Object.keys(autores).sort(function (a, b) { return a.localeCompare(b, 'pt'); }).map(function (a) { return '<option>' + esc(a) + '</option>'; }).join('');
  }
  function dig(t) { return String(t || '').replace(/\D/g, ''); }
  function titulo(n) { n = String(n || ''); if (n !== n.toUpperCase()) return n; return n.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Da|Do|Dos|Das) /g, function (m) { return m.toLowerCase(); }); }
  Promise.all([fetch('dados/emendas.json?' + Date.now()).then(function (r) { return r.json(); }),
    fetch('dados/emendas-portal.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { emendas: [] }; }).catch(function () { return { emendas: [] }; }),
    fetch('dados/emendas-fotos.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { fotos: {} }; }).catch(function () { return { fotos: {} }; }),
    fetch('dados/emendas-manuais.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { emendas: [] }; }).catch(function () { return { emendas: [] }; }),
    fetch('dados/emendas-transferegov.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : { planos: {} }; }).catch(function () { return { planos: {} }; }),
    fetch('dados/emendas-resumo.json?' + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })]).then(function (res) {
    var FOTOS = (res[2] && res[2].fotos) || {};
    var d = res[0], P = res[1].emendas || [], porNum = {}, usados = {};
    // O rendimento do TCE passou de número para { total, meses }: a página usa o total, nos dois formatos.
    d.emendas.forEach(function (e) { if (e.rendimentos && typeof e.rendimentos === 'object') e.rendimentos = e.rendimentos.total || 0; });
    d.emendas.forEach(function (e) { if (e.numero) porNum[dig(e.numero)] = e; });
    // Com o resumo do coletor (calculado sobre estes mesmos arquivos), é ele que diz qual emenda do TCE é par de qual
    // emenda do portal, e traz a conferência e a classificação. Sem ele, a página junta pelo número, como antes, sem carimbo.
    var R = CONF && CONF.resumoValido(res[5], d.atualizado, res[1].atualizado) ? res[5] : null;
    var PAR = R ? CONF.parear(P, d.emendas, R) : null;
    // Sem o resumo da mesma coleta não há conferência: a opção de valores divergentes sai do filtro.
    var oDiv = PAR ? null : $('#em-sit option[value="diverge"]'); if (oDiv && oDiv.remove) oDiv.remove();
    var lista = P.map(function (p) {
      var par = PAR ? PAR.porPortal[p.id] : null, r = par && par.resumo;
      var t = PAR ? par.tce : (p.esfera !== 'municipal' ? porNum[dig(p.numero)] : null); if (t) usados[t.id] = 1;
      var amb = r && r.vinculo_tce && r.vinculo_tce.situacao === 'ambiguo';
      var mAno = p.esfera === 'municipal' && /^(\d{4})\./.exec(p.numero || '');
      return { esfera: p.esfera, fonte: 'portal', ano: mAno ? +mAno[1] : p.ano, exercicio: p.exercicio, numero: p.numero, autor: titulo(p.autor), tipo: p.tipo || (t && t.tipo), situacao: p.situacao,
        indicado: p.indicado, objeto: p.objeto, beneficiario: p.beneficiario, area: p.area, lei: p.lei, prazo: p.prazo,
        recebido: t ? t.recebido : p.repassado, recebimentos: t ? t.recebimentos : [], primeiro_recebimento: t ? t.primeiro_recebimento : (amb ? r.primeiro_recebimento : null),
        proposta: r ? r.proposta_no_tce : null, pix: !!(r && r.pix), detalhe: r ? 'emenda.html?' + (r.numero ? 'n=' + encodeURIComponent(r.numero) : 'id=' + encodeURIComponent(r.id)) : '', diverge: r ? CONF.divergencias(r.conferencia) : [], aviso_vinculo: amb ? CONF.avisoVinculo(r.vinculo_tce, R.motivos) : '',
        rendimentos: t ? t.rendimentos : p.rendimento, docs: (Array.isArray(p.anexos) ? p.anexos : []).map(function (a) { return { nome: /^EMENDA VEREADOR/i.test(a.nome) ? 'Documento da emenda na Câmara (todas as indicações do vereador)' : a.nome, url: 'https://pmcruzeiro.geosiap.net.br/portal-transparencia/api/emendas_parlamentares/anexo?id_anexo=' + a.id }; }), empenhado: p.empenhado, pago: p.pago, visto_pago: p.visto_pago, fotos: FOTOS[p.numero] || [],
        empenhos: (p.empenhos || []).map(function (i) { return { data: i.data, credor: i.credor, historico: i.historico, empenhado: i.empenhado, pago: i.pago, empenho: i.empenho }; }),
        destino: t ? t.destino : null, natureza: t ? t.natureza : null, descricao: t ? t.descricao : '', _t: !!t || !!PAR };
    });
    // Com o resumo, as propostas de um vínculo ambíguo não viram emendas "só no TCE": o dinheiro seria contado duas vezes.
    if (PAR) {
      d.emendas.forEach(function (t) { usados[t.id] = 1; });
      PAR.soTce.forEach(function (x) { delete usados[x.tce.id]; });
    }
    // 2ª passada: o TCE registra emendas do Fundo Nacional de Saúde pelo nº da proposta, e o portal pelo nº da emenda.
    // Junta quando batem esfera, ano, valor (centavo a centavo) e autor (ou o tipo, nas de bancada e comissão).
    function toks(a) { return semAcento(a).split(/[^a-z]+/).filter(function (w) { return w.length > 3; }); }
    function coletiva(x) { var m = /bancada|comiss/.exec(semAcento(x || '')); return m ? m[0] : ''; }
    d.emendas.forEach(function (t) {
      if (usados[t.id] || !(t.recebido > 0.5) || !t.primeiro_recebimento) return;
      var ano = +t.primeiro_recebimento.slice(0, 4), ct = coletiva(t.autor), tt = toks(t.autor);
      var p = lista.filter(function (e) {
        if (e.fonte !== 'portal' || e._t || e.esfera !== t.esfera || +e.ano !== ano || Math.abs((e.indicado || 0) - t.recebido) > 0.5) return false;
        if (ct) return coletiva(e.tipo + ' ' + e.autor) === ct;
        var te = toks(e.autor); return tt.some(function (w) { return te.indexOf(w) >= 0; });
      })[0];
      if (!p) return;
      usados[t.id] = 1; p._t = true;
      p.recebido = t.recebido; p.recebimentos = t.recebimentos; p.primeiro_recebimento = t.primeiro_recebimento; p.rendimentos = t.rendimentos;
      p.destino = t.destino; p.natureza = t.natureza; p.descricao = t.descricao; p.proposta = t.numero;
    });
    var resumoSoTce = {};
    if (PAR) PAR.soTce.forEach(function (x) { resumoSoTce[x.tce.id] = x.resumo; });
    d.emendas.forEach(function (t) {
      if (usados[t.id]) return;
      var emp = t.empenhos || [], rt = resumoSoTce[t.id] || null;
      lista.push({ esfera: t.esfera, fonte: 'tce', ano: t.primeiro_recebimento ? +t.primeiro_recebimento.slice(0, 4) : null, numero: t.numero, autor: t.autor, tipo: t.tipo,
        indicado: 0, objeto: '', recebido: t.recebido, recebimentos: t.recebimentos, primeiro_recebimento: t.primeiro_recebimento, rendimentos: t.rendimentos,
        empenhado: emp.reduce(function (a, i) { return a + i.empenhado; }, 0), pago: emp.reduce(function (a, i) { return a + i.pago; }, 0), empenhos: emp, destino: t.destino, natureza: t.natureza, descricao: t.descricao,
        detalhe: rt ? 'emenda.html?' + (rt.numero ? 'n=' + encodeURIComponent(rt.numero) : 'id=' + encodeURIComponent(rt.id)) : '', diverge: [] });
    });
    ((res[3] && res[3].emendas) || []).forEach(function (m) {
      if (lista.some(function (e) { return dig(e.numero) === dig(m.numero); })) return;
      lista.push({ esfera: m.esfera, fonte: 'manual', ano: m.ano, numero: m.numero, autor: m.autor, tipo: m.tipo, area: m.area, indicado: m.indicado, objeto: m.objeto, beneficiario: m.beneficiario,
        recebido: 0, recebimentos: [], empenhado: 0, pago: 0, empenhos: [], fotos: FOTOS[m.numero] || [], doacao: /doa/i.test(m.tipo || ''), fonte_doc: m.fonte_doc, aviso: m.aviso, docs: m.docs || [], empenhado: m.empenhado || 0 });
    });
    var TG = (res[4] && res[4].planos) || {};
    lista.forEach(function (e) {
      var t = TG[dig(e.numero)];
      if (!t) return;
      e.docs = (e.docs || []).concat(t.docs);
      if (!e.objeto) e.objeto = t.objeto;
      if (t.aviso && !e.aviso) e.aviso = t.aviso;
    });
    lista.sort(function (a, b) { return (b.ano || 0) - (a.ano || 0) || String(b.numero).localeCompare(String(a.numero)); });
    d.lista = lista;
    D = d;
    var h = (location.hash || '').slice(1); if (NOMES[h]) ESF = h;
    document.querySelectorAll('#abas-esf button').forEach(function (b) {
      b.addEventListener('click', function () { ESF = b.getAttribute('data-esf'); MOSTRA = 20; history.replaceState(null, '', '#' + ESF); opcoes(); desenhar(); });
    });
    ['#em-busca', '#em-ano', '#em-autor', '#em-sit', '#em-tipo', '#em-ordem'].forEach(function (s) { $(s).addEventListener('input', function () { MOSTRA = 20; desenhar(); }); });
    $('#em-mais').addEventListener('click', function () { MOSTRA += 20; desenhar(); });
    opcoes();
    var u = new URLSearchParams(location.search);
    if (u.get('autor')) { var a = semAcento(u.get('autor')); Array.from($('#em-autor').options).forEach(function (o) { if (a && semAcento(o.value).indexOf(a) >= 0) $('#em-autor').value = o.value; }); }
    if (u.get('busca')) $('#em-busca').value = u.get('busca');
    if (u.get('situacao') === 'diverge' && $('#em-sit option[value="diverge"]')) $('#em-sit').value = 'diverge';
    if (u.get('tipo') === 'pix' && !$('#em-tipo').parentNode.hidden) $('#em-tipo').value = 'pix';
    desenhar();
  });
})();
