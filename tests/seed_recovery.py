from playwright.sync_api import sync_playwright
import json,sys
url=sys.argv[1]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844})
 t=c.new_page();t.set_default_timeout(15000);errors=[];t.on('pageerror',lambda e:errors.append(str(e)))
 click=t.click;ev=t.evaluate
 t.goto(url);click('#choose-line')
 t.fill('#draft','Pehla geet\nDoosri pankti')
 t.locator('#draft').select_text()
 click('#ai-start');t.get_by_text('Chayan se shabd lein',exact=True).click()
 assert t.input_value('#seed-input')=='Pehla geet\nDoosri pankti'
 t.fill('#seed-input','aas-paas, kaanse ka rang, toota hua patta, kaala badal, roshni ki baat')
 click('[data-level="3"]')
 packet=t.input_value('#prompt-text')
 assert 'Pehla geet' not in packet
 t.wait_for_timeout(700)
 ev("""()=>{window.put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(this.name==='songs')throw Error('simulated quota');return put.apply(this,a)};
 Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}})}""")
 click('#seed-copy');retry=t.get_by_text('Dobara save karein',exact=True);retry.wait_for()
 assert ev('window.copied')==packet
 ev('()=>{IDBObjectStore.prototype.put=put}')
 retry.click();retry.wait_for(state='hidden')
 t.keyboard.press('Escape'); t.wait_for_timeout(300)
 click('[data-view=paper]');click('.backup-panel summary')
 with t.expect_download() as d:click('#export-library')
 data=json.loads(d.value.path().read_text());song=data['songs'][0]
 assert len(song['reviewRequests'])==1 and 'redactionMap' not in json.dumps(data)
 assert song['draft']=='Pehla geet\nDoosri pankti'
 print('Selected seeds, copy despite storage failure, one request after retry and correct backup OK',flush=True)
 click('[data-view=write]');click('#ai-start');t.fill('#seed-input','rain')
 t2=c.new_page();t2.goto(url); t2.locator('#draft').wait_for();t2.click('#toggle-ai')
 t.locator('#seed-discard').wait_for()
 t.get_by_role('button',name='Chhod dein',exact=True).click()
 assert not t.locator('#ai-start').is_visible()
 assert not errors,errors
 print('Cross-tab AI off interrupted unsent prompt OK')
