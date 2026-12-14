from playwright.sync_api import sync_playwright
import sys,json,fitz
from PIL import Image
url=sys.argv[1]
base='/app/' in url
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 c=b.new_context(); t=c.new_page();t.set_default_timeout(30000)
 errors=[]; t.on('pageerror',lambda e:errors.append(str(e)))
 t.on('console',lambda m:print(m.text[:120]) if m.type=='error' else None)
 t.add_init_script("""window.drawn=[];window.coords=[];const paint=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(s,...args){drawn.push(s);coords.push([s,args[1]]);return paint.call(this,s,...args)}; window.print=()=>window.printed=true""")
 l=t.locator; click=t.click;wait=t.wait_for_timeout
 t.goto(url);click('#choose-line');draft='Raat raat है\nचाँद की बात'
 t.fill('#draft',draft);wait(1200);t.reload();t.wait_for_function("document.querySelector('#draft').value.length");assert t.input_value('#draft')==draft
 print('reload',t.evaluate('[document.querySelectorAll("[id]").length,new Set([...document.querySelectorAll("[id]")].map(x=>x.id)).size,document.querySelectorAll("iframe,template").length]'))
 click('#focus-mode');assert l('#exit-focus').is_visible() and l('#draft').is_visible();print('focus',l('#exit-focus').is_visible(),l('#draft').is_visible());t.keyboard.press('Escape')
 click('#direct-tests');l('#testDraftInput').wait_for();assert t.input_value('#testDraftInput')==draft
 l('[data-test-set]').first.click();t.fill('#testDraftInput','Naya geet');wait(300);assert l('.is-pass').count()==0;print('marks',l('.is-pass').count());click('#app-back');l('#draft').wait_for();assert t.input_value('#draft')=='Naya geet'
 click('[data-view=words]');l('#word-search').wait_for();click('[data-view=write]')
 click('#revision-panel > summary' if base else '#rhyme-panel > summary')
 for word in ['raat','रात']:
  t.fill('#rhyme-a',word);click('#suggest-rhyme');assert 'baat' in l('#rhyme-output').inner_text();print(word,l('#rhyme-output').inner_text()[:40])
 t.fill('#draft',draft);l('#draft').select_text();wait(400)
 print('AI',l('#ai-picker').is_visible(),l('#ai-task-list').text_content())
 if l('#ai-picker').is_visible():
  click('#ai-picker summary');l('#ai-task-list button').first.click();l('#modal textarea').last.wait_for();print('preview',l('#modal textarea').last.input_value()[:80]);t.keyboard.press('Escape')
 for i in range(2):
  click('#record-voice');l('#record-voice[aria-pressed=true]').wait_for();wait(750);click('#record-voice');l('#voice-list audio').nth(i).wait_for();wait(500);print('memos',l('#voice-list audio').count(),l('#voice-status').text_content())
 lines=[f'P{i:03} चाँद aur raat' for i in range(115)]
 t.fill('#song-title','मेरी Raat')
 if not base:click('#toggle-ai')
 t.fill('#draft','\n'.join(lines)+'\n\n'+'दीप'*100+'\nAntim raat');wait(850)
 with t.expect_download() as d:click('#export-txt')
 assert 'P114' in d.value.path().read_text()
 click('#print-song');wait(300);print('print',t.evaluate('window.printed'))
 if not base:
  pdf=fitz.open(stream=t.pdf(format='A4'),filetype='pdf')
  text=''.join(page.get_text() for page in pdf);print('PDF',len(pdf),'pages')
  assert 'P000' in text and 'P114' in text
 click('[data-view=paper]');l('#song-list article').first.wait_for()
 def btn(name):return t.get_by_role('button',name=name,exact=True).first
 downloads=[];t.on('download',lambda d:downloads.append(d))
 if base:
  with t.expect_download() as one:btn('Share Image').click()
  one.value.path()
 else:
  btn('Share Image').click();l('#modal [data-page]').first.wait_for()
 if not base:
  for el in l('#modal [data-page]').all():
   with t.expect_download() as page: el.click()
   page.value.path()
  t.keyboard.press('Escape')
 if not base:
  assert len(downloads)==3
  rows=[(x,y) for x,y in t.evaluate('coords') if x in lines]
  assert [x for x,y in rows]==lines
  assert ''.join(x for x in t.evaluate('drawn') if x.startswith('दीप'))=='दीप'*100
 for n,d in enumerate(downloads):
  im=Image.open(d.path());im.load();print(d.suggested_filename,im.size)
  if not base:
   for line,y in rows[n*42:(n+1)*42]:
    assert y<im.height-110
    assert im.crop((112,y-32,340,y+5)).convert('L').getextrema()[0]<100,line
 painted=t.evaluate('drawn');print('lines',sum(x in painted for x in lines),errors)
 if not base:assert all(x in painted for x in lines) and len(downloads)>=3
 click('.backup-panel summary')
 with t.expect_download() as d:click('#export-library')
 data=d.value.path().read_bytes();print('backup',len(data),[len(m['audio']) for m in json.loads(data)['songs'][0]['voiceMemos']])
 def restore(data):
  t.set_input_files('#file-input',dict(name='test.json',mimeType='application/json',buffer=data));btn('Kaagaz mein laayein').click();wait(400)
 restore(json.dumps(dict(app='WORDSHIP',kind='likho',songs=[dict(text='old',audioMemo='data:audio/webm;base64,QQ==')])).encode())
 print('legacy',l('#song-list').inner_text()[-160:])
 if not base:
  assert not errors and l('#song-list audio').count()==3
  with t.expect_download() as light:click('#export-light')
  assert b'data:audio' not in light.value.path().read_bytes()
  print('light backup',light.value.path().stat().st_size)
  t.goto(url.replace('localhost','127.0.0.1'));click('#nav-aur-tools');click('[data-view=paper]');click('.backup-panel summary')
  restore(data);restore(data)
  assert l('#song-list article').count()==1 and l('#song-list audio').count()==2
  assert l('#song-list audio').evaluate_all('(aa)=>aa.map(a=>a.src)')==[m['audio'] for m in json.loads(data)['songs'][0]['voiceMemos']]
  l('#song-list audio').first.evaluate('a=>a.play()')
  btn('Likho mein kholein').click();l('#draft').wait_for();assert 'P114' in t.input_value('#draft')
  l('#voice-list button').first.click();wait(500);t.reload();l('#voice-list audio').first.wait_for()
  assert l('#voice-list audio').count()==1
  print('cross-origin, playback, delete, reload passed')
