/* Botões de compartilhar no WhatsApp: um fixo para a página e um em cada seção com título. */
(function () {
  var ICONE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>';
  function url(hash) {
    var u = location.origin + location.pathname + location.search + (hash ? '#' + hash : '');
    return u;
  }
  function wa(texto, link) {
    return 'https://wa.me/?text=' + encodeURIComponent(texto + '\n' + link);
  }
  var titulo = (document.querySelector('h1') || {}).textContent || document.title;
  titulo = titulo.replace(/\s+/g, ' ').trim();
  var fixo = document.createElement('a');
  fixo.className = 'wa-fixo';
  fixo.target = '_blank';
  fixo.rel = 'noopener';
  fixo.setAttribute('aria-label', 'Compartilhar esta página no WhatsApp');
  fixo.innerHTML = ICONE + '<span>Compartilhar</span>';
  fixo.addEventListener('click', function () { fixo.href = wa('Observatório Cidadão de Cruzeiro: ' + titulo, url(location.hash.slice(1))); });
  fixo.href = wa('Observatório Cidadão de Cruzeiro: ' + titulo, url());
  document.body.appendChild(fixo);
  document.querySelectorAll('section[id] > h2, section[id] .wrap > h2').forEach(function (h) {
    var sec = h.closest('section[id]');
    if (!sec || h.querySelector('.wa-sec')) return;
    var nome = h.cloneNode(true);
    nome.querySelectorAll('.selo-ano, .selo').forEach(function (x) { x.remove(); });
    var t = nome.textContent.replace(/\s+/g, ' ').trim();
    var a = document.createElement('a');
    a.className = 'wa-sec';
    a.target = '_blank';
    a.rel = 'noopener';
    a.title = 'Compartilhar esta parte no WhatsApp';
    a.setAttribute('aria-label', 'Compartilhar "' + t + '" no WhatsApp');
    a.innerHTML = ICONE;
    a.href = wa(t + ' — Observatório Cidadão de Cruzeiro', url(sec.id));
    h.appendChild(a);
  });
})();
