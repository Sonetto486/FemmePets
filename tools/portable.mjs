import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
const require=createRequire(import.meta.url)
const name='FemmePets'
if(process.platform!=='win32'||process.arch!=='x64')throw Error('Windows x64 only')
const runtime=path.dirname(require('electron'))
const release=process.argv.includes('--release')
const output=path.resolve(release?'release':'portable',name+'-'+require('../desktop/package.json').version)
const target=path.join(output,'resources','app')
const copy=(src,dst)=>{
  fs.mkdirSync(path.dirname(dst),{recursive:true})
  fs.cpSync(src,dst,{recursive:true,filter:f=>!release||path.basename(f)!=='check.cjs'})
}
for(const f of fs.readdirSync(runtime)){
  if(f.endsWith('.log')||f==='resources'||f==='electron.d.ts')continue
  copy(path.join(runtime,f),path.join(output,f==='electron.exe'?name+'.exe':f))
}
for(const f of ['package.json','preload.cjs','policy.cjs','windows.cjs','main.cjs','check.cjs','web','panel'])copy('desktop/'+f,path.join(target,f))
for(const f of ['koffi/package.json','koffi/index.cjs','koffi/LICENSE.txt','koffi/src/koffi/index.cjs',
  'koffi/src/koffi/src/static.cjs','@koromix/koffi-win32-x64'])copy('node_modules/'+f,path.join(target,'node_modules',f))
copy('desktop/使用说明.txt',path.join(output,'使用说明.txt'))
if(release)execFileSync('python.exe',['tools/brand050.py',output],{stdio:'inherit'})
const hash=f=>createHash('sha256').update(fs.readFileSync(path.join(output,f))).digest('hex')
const list=fs.readdirSync(output,{recursive:true}).sort().filter(f=>fs.statSync(path.join(output,f)).isFile())
fs.writeFileSync(output+'.sha256',list.map(f=>hash(f)+'  '+f.replaceAll('\\','/')).join('\n')+'\n')
console.log(output,list.length+' files',hash(name+'.exe'))

