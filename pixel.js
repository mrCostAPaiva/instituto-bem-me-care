/* Meta Pixel do Instituto Bem Me Care (site institucional). So carrega depois de "Aceitar". */
(function () {
  var ID = '1564780565469227', CHAVE = 'ibmc_cookies';

  /* leva o identificador do clique no anuncio ate o sistema de doacao, que fica em outro dominio */
  var clique = new URLSearchParams(location.search).get('fbclid');
  if (clique) document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="https://amigosbemmecare.com.br"]');
    if (!a) return;
    var u = new URL(a.href); u.searchParams.set('fbclid', clique); a.href = u.toString();
  }, true);

  function escolha() { try { return localStorage.getItem(CHAVE); } catch (e) { return null; } }

  function carregar() {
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
    fbq('set', 'autoConfig', false, ID);
    fbq('init', ID);
    fbq('track', 'PageView');
  }

  function apagarCookies() {
    var raiz = location.hostname.replace(/^www\./, '');
    ['_fbp', '_fbc'].forEach(function (c) {
      document.cookie = c + '=; max-age=0; path=/';
      document.cookie = c + '=; max-age=0; path=/; domain=.' + raiz;
    });
  }

  function aviso() {
    if (document.getElementById('ibmc-cookies')) return;
    var d = document.createElement('div');
    d.id = 'ibmc-cookies'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Aviso de cookies');
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483000;max-width:560px;margin:0 auto;background:#fff;color:#0E2233;border:1px solid #DCE6F0;border-radius:18px;padding:16px;box-shadow:0 12px 40px rgba(11,35,56,.28);font:14px/1.5 "Open Sans",system-ui,sans-serif';
    d.innerHTML = '<p style="margin:0 0 12px;color:#0E2233">Usamos o Pixel da Meta para medir o resultado dos nossos anúncios. Ele envia à Meta dados sobre sua navegação. Você decide.</p><div style="display:flex;gap:10px"></div>';
    [['nao', 'Recusar'], ['sim', 'Aceitar']].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = o[1];
      b.style.cssText = 'flex:1;min-height:44px;border-radius:999px;border:2px solid #2E4E75;background:#fff;color:#2E4E75;font:700 14px "Open Sans",system-ui,sans-serif;cursor:pointer';
      b.onclick = function () {
        var antes = escolha();
        try { localStorage.setItem(CHAVE, o[0]); } catch (e) { /* ignora */ }
        d.remove();
        if (o[0] === 'sim') { if (antes !== 'sim') carregar(); }
        else { apagarCookies(); if (antes === 'sim') location.reload(); }
      };
      d.lastChild.appendChild(b);
    });
    document.body.appendChild(d);
  }

  /* links com data-cookies reabrem o aviso, para mudar a escolha */
  document.addEventListener('click', function (e) {
    var l = e.target.closest && e.target.closest('[data-cookies]');
    if (l) { e.preventDefault(); aviso(); }
  });

  if (escolha() === 'sim') carregar();
  else if (!escolha()) document.addEventListener('DOMContentLoaded', aviso);
})();
