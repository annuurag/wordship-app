"""Exercise a real backup larger than the prior 25 MiB rejection threshold."""
import sys, json, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p, tempfile.TemporaryDirectory() as temp:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 t=b.new_page();t.set_default_timeout(60000)
 alerts=[]
 def accept(d):
  alerts.append(d.message);d.accept()
 t.on('dialog',accept)
 f=Path(temp)/'large.json'
 audio='data:audio/webm;base64,'+'QUJD'*(26*1024*256)
 f.write_text(json.dumps(dict(app='WORDSHIP',format='wordship-2',kind='library',songs=[dict(id='heavy',draft='Fixture',voiceMemos=[dict(audio=audio)])])))
 for url in [sys.argv[1],sys.argv[1].replace('localhost','127.0.0.1')]:
  t.goto(url);t.click('#nav-aur-tools');t.click('[data-view=paper]');t.click('.backup-panel summary')
  t.set_input_files('#file-input',f);t.get_by_text('Kaagaz mein laayein',exact=True).click()
  t.locator('#song-list audio').wait_for()
  with t.expect_download() as d:t.click('#export-library')
  f=d.value.path()
  assert json.loads(f.read_bytes())['songs'][0]['voiceMemos'][0]['audio']==audio
  print(f.stat().st_size,alerts[-1])
 assert len(alerts)==4
