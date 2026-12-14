const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const dir=__dirname;
const hash=crypto.createHash('sha256');
for(const name of ['index.html','manifest.json','icon-192.png','icon-512.png','drive.js']){
  hash.update(fs.readFileSync(path.join(dir,name)));
}
const revision=hash.digest('hex').slice(0,12);
const file=path.join(dir,'sw.js');
const source=fs.readFileSync(file,'utf8');
if(!source.includes("const REVISION = '"+revision+"';")){
  if(!process.argv.includes('--write')) throw Error('Run node revision.js --write');
  fs.writeFileSync(file,source.replace(/const REVISION = '[a-f0-9]+';/,"const REVISION = '"+revision+"';"));
}
console.log('WORDSHIP',revision);
