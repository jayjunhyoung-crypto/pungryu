"""Build 풍류. python3 build.py -> dist/index.html (debug). PROD=1 also writes the phone app into ../pungryu."""
import os, sys
root = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(root, 'src')
js = open(os.path.join(src, 'game.js'), encoding='utf-8').read()
spr = open(os.path.join(src, 'pack.json'), encoding='utf-8').read()
shell = open(os.path.join(src, 'shell.html'), encoding='utf-8').read()
def make(code, head=''):
    out = shell.replace('{{SPR}}', spr).replace('{{JS}}', code)
    if head: out = out.replace('<title>', head + '<title>', 1)
    return out
os.makedirs(os.path.join(root, 'dist'), exist_ok=True)
open(os.path.join(root, 'dist', 'index.html'), 'w', encoding='utf-8').write(make(js))
print('debug build', len(js) // 1024, 'KB js')
if os.environ.get('PROD'):
    pjs = '\n'.join(l for l in js.split('\n') if 'window.__dbg' not in l)
    head = '''<link rel="manifest" href="manifest.json">
<meta name="theme-color" content="#1b1726">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="풍류">
<link rel="apple-touch-icon" href="icon-192.png">
<script>if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));</script>
'''
    dest = os.environ.get('DEST', root)
    open(os.path.join(dest, 'index.html'), 'w', encoding='utf-8').write(make(pjs, head))
    print('prod build ->', dest)
