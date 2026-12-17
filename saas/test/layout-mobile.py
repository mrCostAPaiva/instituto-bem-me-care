"""Confere o layout mobile (opcional; precisa de Chrome e Playwright: pip install playwright).
Uso: BASE=http://localhost:4173 EMAIL=... SENHA=... python3 test/layout-mobile.py
Falha se o cabecalho colapsar, nao ficar fixo no topo, ou se o botao do atendimento cobrir a barra inferior ou o botao +."""
import json, os, sys
from playwright.sync_api import sync_playwright
BASE = os.environ.get('BASE', 'http://localhost:4173'); EMAIL = os.environ['EMAIL']; SENHA = os.environ['SENHA']
ROTAS = ['#/painel/inicio', '#/painel/contatos', '#/admin/resumo']
JS = """() => { const q = s => document.querySelector(s), R = e => e && e.getBoundingClientRect();
  const inter = (a, b) => a && b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
  const bar = R(q('header.topbar,header.bar')), nav = R(q('.nav')), fab = R(q('.bmc-open')), mais = R(q('.fab'));
  return { bar_h: bar && bar.height, bar_top: bar && bar.top, fab_nav: inter(fab, nav), fab_mais: inter(fab, mais) } }"""
erros = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    for w, h in [(390, 844), (360, 640)]:
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=True, has_touch=True, service_workers='block')
        ctx.request.post(BASE + '/api/auth/login', data=json.dumps({'email': EMAIL, 'senha': SENHA}), headers={'x-requested-with': 'fetch', 'content-type': 'application/json'})
        pg = ctx.new_page()
        for rota in ROTAS:
            pg.goto(BASE + '/' + rota); pg.reload(); pg.wait_for_timeout(1000)
            if not pg.query_selector('header.topbar,header.bar'): continue
            for y in (0, 400):
                pg.evaluate(f'window.scrollTo(0,{y})'); pg.wait_for_timeout(200); r = pg.evaluate(JS)
                if r['bar_h'] < 40: erros.append((w, rota, y, 'cabecalho colapsado', r))
                if r['bar_top'] != 0 and y > 0: erros.append((w, rota, y, 'cabecalho nao fixo', r))
                if r['fab_nav'] or r['fab_mais']: erros.append((w, rota, y, 'atendimento sobre nav ou +', r))
        ctx.close()
    b.close()
print('OK' if not erros else json.dumps(erros, ensure_ascii=False, indent=1)); sys.exit(1 if erros else 0)
