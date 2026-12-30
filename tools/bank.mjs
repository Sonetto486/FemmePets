import fs from 'node:fs'
import path from 'node:path'

const catalog=JSON.parse(fs.readFileSync('tools/catalog.json','utf8'))
export const packet=buf=>'document.currentScript.dataset.wav="'+buf.toString('base64')+'"'

export function bank({selection=null}={}){
  const files=new Map(),runs={'02':[],Femme:[]}
  const rows=catalog.clips.filter(t=>{
    if(!t.triple)return true
    const role=t.role?'Femme':'02',first=t.members[0]
    if(!(selection??catalog.runs)[role]?.includes(first))return false
    runs[role].push(first)
    return true
  })
  for(const row of rows){
    if(!/^[A-Z0-9-]+$/.test(row.id)||files.has(row.id))throw Error('Invalid ID '+row.id)
    const file=path.join('public','voices',row.id+'.wav')
    const wav=fs.readFileSync(file)
    if(wav.toString('ascii',0,4)!=='RIFF'||wav.toString('ascii',8,12)!=='WAVE')throw Error('Expected a WAV: '+file)
    files.set(row.id,wav)
  }
  return {rows,files,runs,preview:false}
}
