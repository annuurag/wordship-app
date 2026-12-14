"""Use isolated profiles and simulated Google/FSA endpoints. No Google account used."""
import sys,json,io
from playwright.sync_api import sync_playwright
from PIL import Image
import zxingcpp

url=sys.argv[1]
fixture="""()=>{
 window.calls=[];window.snapshots=[];window.folderFiles=[];
 window.showDirectoryPicker=async()=>({name:'Test Folder',getFileHandle:async name=>{
  let saved;
  return {createWritable:async()=>({write:async file=>saved=file,close:async()=>folderFiles.push(saved.name)}),getFile:async()=>saved}
 }});
 const real=window.fetch;
 window.fetch=async (url,opts)=>{
  if (!String(url).startsWith('https://www.googleapis.com/')) return real(url,opts);
  if (opts.headers.Authorization!=='Bearer test-token') throw Error('bad auth');
  calls.push([url,opts.method||'GET']);
  if (window.expired) return new Response(null,{status:401});
  if (opts.method==='POST') {
   window.meta=JSON.parse(opts.body);
   return new Response(null,{headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'}});
  }
  if (opts.method==='PUT') {
   const entry={...meta,id:'file'+snapshots.length,size:String(opts.body.size),sha256Checksum:meta.appProperties.sha};
   snapshots.unshift({entry,body:await opts.body.text()});return Response.json(entry);
  }
  if (url.endsWith('alt=media')) return new Response(window.corrupt?'{}':snapshots[0].body);
  return Response.json({files:snapshots.map(s=>s.entry)});
 };
}"""
gis="""window.google={accounts:{oauth2:{initTokenClient(opts){
 if(opts.scope!=='https://www.googleapis.com/auth/drive.file') throw Error('scope');
 return {requestAccessToken(){opts.callback({scope:opts.scope,access_token:'test-token',expires_in:3600})}}
}}}}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 c=b.new_context(service_workers='block');t=c.new_page();t.set_default_timeout(25000)
 errors=[];external=[]
 t.on('pageerror',lambda e:errors.append(str(e)))
 t.route('https://accounts.google.com/gsi/client',lambda r:r.fulfill(content_type='application/javascript',body=gis))
 t.on('request',lambda r:external.append(r.url) if r.url.startswith('https://') else None)
 t.goto(url+'?draft=private#secret');click=t.click;ev=t.evaluate;l=t.locator;wf=t.wait_for_function
 click('#choose-line');t.fill('#draft','मेरी पहली पंक्ति');ev(fixture)
 click('#devices-open')
 with t.expect_download() as d:t.get_by_text('QR image lein').click()
 assert zxingcpp.read_barcode(Image.open(d.value.path())).text=='https://annuurag.github.io/wordship-app/'
 for pane in ['mobile','backup']:
  click('#'+pane+'-tab')
  for w in (320,375,430,768,1150):
   t.set_viewport_size(dict(width=w,height=760));assert ev("document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth")
 with t.expect_download() as copy:click('#device-share')
 backup=copy.value.path().read_bytes()
 assert json.loads(backup)['songs'][0]['draft']=='मेरी पहली पंक्ति'
 ev("()=>{navigator.canShare=()=>true;navigator.share=async data=>window.shared=await data.files[0].text()}")
 click('#device-share');wf("window.shared");assert json.loads(ev('shared'))['songs'][0]['draft']=='मेरी पहली पंक्ति'
 click('#pick-directory');click('#save-device');wf('folderFiles.length===1')
 click('#auto-device');click('#close-modal');t.fill('#draft','दूसरी पंक्ति')
 assert not external
 print('QR, layout, share, folder and network isolation passed')
 click('#devices-open');t.get_by_text('Connection band karein',exact=True).click()
 click('#drive-setup summary');t.fill('#drive-client','123456789-example.apps.googleusercontent.com')
 click('#connect-drive');wf("document.querySelector('#connect-drive').textContent.includes('account')")
 click('#connect-drive');l('#save-device').wait_for()
 assert not ev('snapshots.length')
 click('#auto-device');click('#close-modal');t.fill('#draft','Third line')
 wf('snapshots.length===1',timeout=40000)
 assert ev("JSON.parse(snapshots[0].body).songs[0].draft")=='Third line'
 click('#devices-open');click('#auto-device');click('#close-modal');t.fill('#draft','Fourth line')
 click('#devices-open');click('#save-device');wf('snapshots.length===2')
 assert ev('snapshots[0].entry.name!==snapshots[1].entry.name')
 assert 'test-token' not in ev('JSON.stringify([localStorage,sessionStorage,snapshots])')
 print('Optional Drive login, automatic and manual immutable snapshots passed')
 l('#remote-list button').first.wait_for();ev('window.corrupt=true');l('#remote-list button').first.click()
 wf("document.querySelector('#device-status').textContent.includes('adhoori')")
 ev('window.corrupt=false');click('#close-modal');t.fill('#draft','Local edit');click('#devices-open')
 for i in range(2):
  l('#remote-list button').first.click()
  t.get_by_text('Kaagaz mein laayein',exact=True).wait_for()
  print(l('#modal-body').inner_text()[:250])
  assert 'Fourth line' in l('#modal-body').inner_text()
  t.get_by_text('Kaagaz mein laayein',exact=True).click();l('#modal').wait_for(state='hidden')
  wf("document.querySelectorAll('#song-list article').length===2")
  click('#devices-open')
 ev('window.expired=true');click('#reload-drive');l('#drive-setup').wait_for()
 assert 'session' in l('#device-status').inner_text()
 assert not errors,errors
 print('Corruption rejected, restore preview, conflict recovery, repeat import and expiry passed')
