/* Meta Pixel do Instituto Bem Me Care (site institucional). */
(function () {
  /* leva o identificador do clique no anuncio ate o sistema de doacao, que fica em outro dominio */
  var clique = new URLSearchParams(location.search).get('fbclid');
  if (clique) document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="https://amigosbemmecare.com.br"]');
    if (!a) return;
    var u = new URL(a.href); u.searchParams.set('fbclid', clique); a.href = u.toString();
  }, true);

  /* so mede no dominio oficial: previas e testes nao contam */
  if (!/(^|\.)institutobemmecare\.com\.br$/.test(location.hostname)) return;
  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  'https://connect.facebook.net/en_US/fbevents.js');
  /* sem coleta automatica de botoes e campos de formulario */
  fbq('set', 'autoConfig', false, '1564780565469227');
  fbq('init', '1564780565469227');
  fbq('track', 'PageView');
})();
