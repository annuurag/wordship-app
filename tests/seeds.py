"""Offline deterministic seed-song flow. No external AI or Google account."""
from playwright.sync_api import sync_playwright
import json,sys
url=sys.argv[1]
seeds='aas-paas, kaanse ka rang, toota hua patta, kaala badal, roshni ki baat'
lines=['Bheegi chhat pe kaala badal, tu mere aas-paas','Ek hi pyaali, aadhi chai aur aadhi pyaas',
       'Tune hatheli par ek sooraj kheench diya','Bina kahe hi ho gayi roshni ki baat',
       'Aangan ke paani mein ghul gaya kaanse ka rang','Ek toota hua patta chala dhaar ke sang',
       'Naali ke munh par tune ungli rakh di','Thodi der aur tairti rahi apni naav']
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context()
 c.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
 if(window.blockCopy)throw Error('blocked');window.copied=text;}}})""")
 t=c.new_page(); t.set_default_timeout(6000); errors=[];t.on('pageerror',lambda e:errors.append(str(e)))
 l=t.locator;click=t.click;wait=t.wait_for_timeout;ev=t.evaluate
 btn=lambda name:t.get_by_role('button',name=name,exact=True).click()
 def requests():
  return ev("""async()=>{const db=await new Promise(r=>{const q=indexedDB.open('wordship-writing-2');q.onsuccess=()=>r(q.result)});
  return new Promise(r=>{const q=db.transaction('songs').objectStore('songs').getAll();q.onsuccess=()=>{r(q.result.flatMap(s=>s.reviewRequests));db.close()}})}""")
 t.goto(url);click('#choose-line')
 for width in [320,390,430,1366]:
  t.set_viewport_size({'width':width,'height':768})
  assert ev("document.querySelector('#ai-start').getBoundingClientRect().bottom<innerHeight")
  click('#ai-start');assert l('#seed-copy').is_disabled()
  t.fill('#seed-input',seeds)
  assert l('.seed-chips button').count()==5
  assert ev("document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth+1")
  t.keyboard.press('Escape');btn('Chhod dein');wait(150)
  assert ev('document.activeElement.id')=='ai-start'
 assert not requests()
 print('Initial viewport, five phrases, dirty cancel and focus OK',flush=True)
 click('#ai-start');t.fill('#seed-input',seeds)
 t.go_back();btn('Vaapas')
 click('[data-level="3"]')
 click('.seed-panel details.item summary')
 t.fill('#seed-template','{kind} {requestId}');assert l('#seed-copy').is_disabled()
 btn('Mool template')
 t.fill('#seed-private','kaanse')
 packet=t.input_value('#prompt-text')
 assert 'kaanse' not in packet and '[NAAM1]' in packet
 ev('window.blockCopy=true');click('#seed-copy')
 btn2=t.get_by_role('button',name='Maine copy kar liya')
 btn2.wait_for();assert not requests()
 btn2.click();l('#reply-text').wait_for()
 req=requests()[0];assert req['packet']==packet and req['versionId']==None and 'redactionMap' not in req
 assert req['payload']['level']==3 and len(req['payload']['seeds'])==5
 data=dict(request=req['id'],kind='seed-song',ideas=[
   dict(direction='Mukhda',fragment='\n'.join(lines[:4])),
   dict(direction='Antara',fragment='\n'.join(lines[4:]).replace('kaanse','[NAAM1]'))])
 for invalid in ['song',json.dumps({**data,'request':'bad'}),json.dumps({'ideas':data['ideas']})]:
  t.fill('#reply-text',invalid);click('#seed-check');assert l('#seed-add').count()==0
 for val,blocked in [('आ'*16666+'x',False),('आ'*16666+'xx',False),('आ'*16667,True)]:
  t.fill('#reply-text',val);assert l('#seed-check').is_disabled()==blocked
 wait(400);assert len(requests()[0]['rawReply'].encode())==50000
 raw=json.dumps(data,ensure_ascii=False)
 t.fill('#reply-text',raw);click('#seed-check');assert l('.seed-line').count()==8
 assert l('#seed-add').is_disabled()
 l('.seed-line input').nth(1).check();l('.seed-line input').nth(4).check();click('#seed-add')
 btn('Undo · pehle waala draft');wait(200);assert not t.input_value('#draft')
 print('Manual copy, strict identifiers, UTF-8 limit and Undo OK',flush=True)
 t.reload();click('#ai-start');t.locator('.seed-panel details').first.locator('summary').click()
 btn('Pichhle jawaab');btn('Preview ya jawaab kholein');click('#seed-check')
 btn('Sabhi panktiyaan chunein');click('#seed-add');btn('Draft kholein');wait(200)
 assert t.input_value('#draft')=='\n'.join(lines[:4])+'\n\n'+'\n'.join(lines[4:])
 assert len(requests())==1
 click('#ai-start');t.fill('#seed-input','ravi, raat')
 for i in [1,2]:
  packet=t.input_value('#prompt-text');click('#seed-copy');l('#reply-text').wait_for()
  assert ev('window.copied')==packet
  req=requests()[-1]
  assert req['payload']['level']==i
  if i==1:
   btn('Shabd ya level badlein')
   assert t.input_value('#prompt-text')==packet
   click('#seed-copy');l('#reply-text').wait_for()
   assert len(requests())==2
  field='direction' if i==1 else 'fragment'
  t.fill('#reply-text',json.dumps(dict(request=req['id'],kind=req['kind'],ideas=[{field:field+str(j)} for j in range(3)])))
  click('#seed-check');l('.seed-panel').get_by_text('Yeh disha chunein' if i==1 else 'Yeh hook chunein',exact=True).first.click()
 assert all(value in t.input_value('#prompt-text') for value in ['direction0','fragment0','LEVEL: 3'])
 assert len(requests())==3
 click('#close-modal');btn('Khayaal mein jodein');wait(200);assert 'ravi' in t.input_value('#thought')
 click('#toggle-ai');wait(200);t.reload();l('#draft').wait_for()
 assert not l('#ai-start').is_visible() and not l('#ai-picker').is_visible()
 click('#toggle-ai');click('#ai-start');assert l('#seed-input').is_visible()
 assert not errors,errors
 print('History, restored names, eight lines, level progression, Khayaal and AI off reload OK')
