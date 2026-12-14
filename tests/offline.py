"""python tests/offline.py [path to baseline checkout]"""
from playwright.sync_api import sync_playwright
import sys,shutil,threading,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
src=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
 def end_headers(self):
  self.send_header('Cache-Control','no-store')
  super().end_headers()
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 root=Path(tmp)/'wordship-app'
 server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=tmp))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{server.server_port}/wordship-app/'
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 for mode in ['update','fresh','missing','noindex']:
  if mode=='update' and len(sys.argv)<2:continue
  root.mkdir(exist_ok=True)
  def publish(folder):
   for f in [src/name for name in ['index.html','sw.js','drive.js','manifest.json','icon-192.png','icon-512.png']]:
    if (Path(folder)/f.name).exists():shutil.copy(Path(folder)/f.name,root/f.name)
  publish(sys.argv[1] if mode=='update' else src)
  if mode=='missing':(root/'icon-512.png').unlink()
  if mode=='noindex':(root/'index.html').unlink()
  c=b.new_context();t=c.new_page();t.set_default_timeout(18000)
  if mode=='noindex':
   t.goto(url)
   assert t.evaluate("""async()=>{const r=await navigator.serviceWorker.register('./sw.js');const w=r.installing;return await new Promise(done=>{w.onstatechange=()=>{if(['activated','redundant'].includes(w.state))done(w.state)}})}""")=='redundant'
   print('index mandatory');continue
  t.goto(url);t.click('#choose-line');t.fill('#draft','Offline गीत '+mode)
  t.wait_for_function("navigator.serviceWorker.controller && document.querySelector('#save-status').textContent.includes('Browser')")
  t.evaluate("caches.open('outside-app')")
  if mode=='update':
   t.click('#keep-version');t.fill('#modal-body input','KeptVersion')
   t.get_by_role('button',name='Version rakhein',exact=True).click()
   t.click('#record-voice');t.locator('#record-voice[aria-pressed=true]').wait_for();t.wait_for_timeout(750);t.click('#record-voice')
   memo=t.locator('#voice-list audio').get_attribute('src')
   t.click('#direct-tests');t.locator('[data-test-set]').first.click();t.click('#return-desk')
   t.click('[data-view=words]');t.click('#add-word')
   t.locator('#modal-body input').first.fill('ShabdFixture');t.locator('#modal-body textarea').first.fill('TestMeaning')
   t.get_by_role('button',name='Lafz save karein').click();t.locator('#modal').wait_for(state='hidden')
   t.click('[data-view=write]')
   publish(src)
   t.evaluate('navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)')
   with t.expect_navigation():t.click('#sw-refresh-now')
   assert 'outside-app' in t.evaluate('caches.keys()')
  assert '2.4' in t.locator('.sidebar-footer').text_content()
  c.set_offline(True);t.reload();t.wait_for_function("document.querySelector('#draft').value.startsWith('Offline')")
  assert t.input_value('#draft')=='Offline गीत '+mode
  if mode=='update':
   assert t.locator('#voice-list audio').get_attribute('src')==memo
   t.click('#open-versions');assert 'KeptVersion' in t.locator('#modal-body').text_content();t.keyboard.press('Escape')
   t.click('#direct-tests');t.locator('.test-card.is-pass').wait_for();t.click('#return-desk')
   t.click('[data-view=words]');t.fill('#word-search','ShabdFixture');assert 'TestMeaning' in t.locator('#word-list').inner_text()
   print('upgrade preserved words, marks, version and memo')
  for path in ['missing.js','missing.png']+(['icon-512.png'] if mode=='missing' else []):
   assert t.evaluate("name=>fetch(name).then(r=>r.status).catch(()=>0)",path)==0
  t.goto(url+'index.html');t.wait_for_function("document.querySelector('#draft').value.startsWith('Offline')")
  assert t.evaluate("fetch('./manifest.json').then(r=>r.json()).then(m=>m.scope==='./'&&m.start_url==='./index.html')")
  print(mode,'offline OK');c.close()
 server.shutdown()
