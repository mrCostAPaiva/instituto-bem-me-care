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
    d.innerHTML = '<style>#ibmc-cookies{position:fixed;left:10px;right:10px;bottom:10px;z-index:2147483000;display:flex;flex-wrap:wrap;align-items:center;gap:12px 24px;max-width:920px;margin:0 auto;padding:16px 18px;background:#0B2338;color:#fff;border-radius:16px;box-shadow:0 10px 34px rgba(11,35,56,.35);font:14px/1.45 "Open Sans",system-ui,sans-serif;text-align:left}#ibmc-cookies p{flex:1 1 300px;margin:0;color:#D5E3F0}#ibmc-cookies b{display:block;margin-bottom:2px;color:#fff;font-size:15px}#ibmc-cookies div{display:flex;gap:8px;flex:1 0 100%}#ibmc-cookies button{flex:1;min-height:42px;padding:8px 22px;border-radius:999px;border:1.5px solid rgba(255,255,255,.55);background:transparent;color:#fff;font:700 14px "Open Sans",system-ui,sans-serif;cursor:pointer;white-space:nowrap}#ibmc-cookies button.ibmc-sim{background:#DCB164;border-color:#DCB164;color:#0B2338}@media(min-width:720px){#ibmc-cookies{flex-wrap:nowrap}#ibmc-cookies div{flex:0 0 auto}}</style><p><b>Cookies</b>Com sua permissão, usamos cookies da Meta para medir nossos anúncios e levar esta causa a mais pessoas.</p><div></div>';
    [['nao', 'Recusar'], ['sim', 'Aceitar']].forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = o[1];
      b.className = o[0] === 'sim' ? 'ibmc-sim' : '';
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
