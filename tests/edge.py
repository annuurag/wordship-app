from playwright.sync_api import sync_playwright
import sys
url=sys.argv[1]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 t=b.new_page(); t.set_default_timeout(15000);errors=[];t.on('pageerror',lambda e:errors.append(str(e)))
 t.goto(url);click=t.click;ev=t.evaluate;l=t.locator;wait=t.wait_for_timeout
 click('#choose-line');t.fill('#draft','Raat raat hai');t.fill('#thought','secret');click('#theme')
 click('#focus-mode');t.fill('#draft','Raat raat hai yahaan');t.keyboard.press('Escape');assert ev("document.activeElement.id")=='focus-mode'
 t.reload();l('#draft').wait_for();assert t.input_value('#draft').endswith('yahaan') and ev("document.documentElement.dataset.theme")=='night'
 assert ev("Array.from(document.querySelectorAll('.rail details[open]'),d=>d.id)")==['thought-panel']
 for width in (320,375,430):
  t.set_viewport_size({'width':width,'height':760})
  def check():
   dim=ev('document.documentElement.scrollWidth')
   print(width,dim)
   assert dim<=width
  check();click('#direct-tests');l('#testDraftInput').wait_for();check()
  click('[data-practice=kaafiya]');t.fill('#kfInput','रात');click('[data-kf-suggest]');check();assert l('#kfResults').inner_text()
  click('#return-desk');click('[data-view=paper]');check();click('[data-view=write]')
 t.set_viewport_size(dict(width=1200,height=850))
 print('mobile done')
 ev("Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('blocked')}}})")
 l('#draft').select_text();click('#ai-picker summary');wait(100)
 assert l('#ai-task-list button').filter(has_text='Ginni').count()==0
 t.fill('#draft','Raat raat hai yahaan\nChand mera');l('#draft').select_text()
 l('#ai-task-list button').filter(has_text='Ginni').first.click()
 assert ev("document.activeElement.tagName")=='INPUT'
 packet=t.input_value('#prompt-text');assert 'secret' not in packet
 t.get_by_text('Packet Copy karein',exact=False).click();l('#reply-text').wait_for()
 assert t.input_value('#prompt-text')==packet and ev("document.activeElement.id")=='prompt-text'
 for q in ['{"quote":"Fake","observation":"test"}','{"request":"bad","quote":"Raat","observation":"test"}','{"quote":"Raat","observation":"test"}']:
  t.fill('#reply-text',q);t.get_by_text('Jawaab dekhein',exact=True).click()
  assert t.get_by_text('Rai isi version par rakhein',exact=True).is_visible()==(q.startswith('{"quote":"Raat'))
  assert t.input_value('#reply-text')==q
 t.keyboard.press('Escape');assert t.input_value('#draft')=='Raat raat hai yahaan\nChand mera'
 print('clipboard and verification OK')
 ev("""()=>{window.getMic=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async()=>{throw Error('denied')}}""")
 click('#record-voice');assert 'ijaazat' in l('#voice-status').inner_text()
 ev("""()=>{navigator.mediaDevices.getUserMedia=getMic;window.realStart=MediaRecorder.prototype.start;MediaRecorder.prototype.start=function(){window.failedStream=this.stream;throw Error('start')}}""")
 click('#record-voice');t.wait_for_function('window.failedStream && !failedStream.active')
 ev("""()=>{MediaRecorder.prototype.start=realStart;window.calls=0;navigator.mediaDevices.getUserMedia=async()=>{calls++;await new Promise(r=>setTimeout(r,300));return getMic({audio:true})};document.querySelector('#record-voice').click();document.querySelector('#record-voice').click()}""")
 wait(1300);assert ev('calls')==1;click('#record-voice');l('#voice-list audio').wait_for();wait(500)
 ev("""()=>{window.put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(this.name==='songs')throw Error('simulated quota');return put.apply(this,a)}}""")
 click('#record-voice');wait(1250);click('#record-voice');l('#retry-save').wait_for();assert l('#voice-list audio').count()==2
 ev("()=>{IDBObjectStore.prototype.put=put}");click('#retry-save');wait(550);t.reload();l('#voice-list audio').first.wait_for();assert l('#voice-list audio').count()==2
 ev('''()=>{
   const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   navigator.mediaDevices.getUserMedia=async()=>{
    await new Promise(r=>setTimeout(r,800));
    return window.late=await original({audio:true});
   };
 }''')
 click('#record-voice');click('#new-song');click('#choose-line');t.fill('#draft','Second');t.wait_for_function('window.late && !late.active')
 assert l('#voice-list audio').count()==0
 click('[data-view=paper]');l('#song-list audio').first.wait_for();assert l('#song-list audio').count()==2
 assert not errors,errors
 print('mic, switch and save retry OK')
