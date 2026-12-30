import {defineConfig} from 'vite'
import fs from 'node:fs'
import {bank,packet} from './tools/bank.mjs'
export default defineConfig(({mode})=>{
 const pet=mode==='pet',we=mode==='workshop'||pet,lib=bank()
 return {
  resolve:{preserveSymlinks:true},base:'./', define:{__PET__:JSON.stringify(pet),__WE__:JSON.stringify(we),__BANK__:JSON.stringify(lib.rows),__PREVIEW__:JSON.stringify(lib.preview)},
  build:{copyPublicDir:false,outDir:pet?'desktop/web':we?'wallpaper':'dist',modulePreload:false, rollupOptions:{output:{
    entryFileNames:'darling.js',assetFileNames:'[name][extname]',inlineDynamicImports:true,format:'es'}}},
  plugins:[{name:'voice-assets',
    configureServer(server){
      server.middlewares.use((req,res,next)=>{
        const id=/^\/voices\/([A-Z0-9-]+)\.js$/.exec(req.url)?.[1]
        if(!lib.files.has(id))return next()
        res.setHeader('Content-Type','application/javascript')
        res.end(packet(lib.files.get(id)))
      })
    },
    generateBundle(){
      const emit=(fileName,source)=>this.emitFile({type:'asset',fileName,source})
      for(const [id,wav] of lib.files)emit('voices/'+id+'.js',packet(wav))
      emit('voices/manifest.json',JSON.stringify({preview:lib.preview,runs:lib.runs,clips:lib.rows},null,2))
      for(const file of fs.readdirSync('public/sprites'))emit('sprites/'+file,fs.readFileSync('public/sprites/'+file))
      for(const file of fs.readdirSync('public/expressions'))emit('expressions/'+file,fs.readFileSync('public/expressions/'+file))
      emit('assets/duo.png',fs.readFileSync('public/assets/duo.png'))
    }
  },{name:'offline-html',enforce:'post',transformIndexHtml(html){
    if(pet)html=html.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'">`)
    return html.replace('type="module" crossorigin','defer').replace('stylesheet" crossorigin','stylesheet"')
  },closeBundle(){if(pet)return;if(!we&&fs.existsSync('dist/index.html'))fs.copyFileSync('dist/index.html','dist/settings.html');if(we&&fs.existsSync('wallpaper/darling.js'))fs.copyFileSync('tools/project.json','wallpaper/project.json')}}]
 }
})

