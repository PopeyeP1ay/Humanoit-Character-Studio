const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const hash=s=>crypto.createHash('sha256').update(s.replace(/\r\n/g,'\n')).digest('hex')
const read=p=>fs.readFileSync(p,'utf8')
const manifest=require('./manifest.json')
function install(root){
  const app=path.join(root,'src','app')
  if(!fs.existsSync(path.join(root,'package.json'))||!fs.existsSync(path.join(app,'play-face-map.js')))throw Error('Expected Humanoit 2.9 in '+root)
  const plan=[]
  function change(file,after){
    const target=path.join(root,file)
    const before=fs.existsSync(target)?read(target):null
    if(before===after)return
    plan.push({file,target,before,after})
  }
  for(const [file,entry] of Object.entries(manifest)){
    const after=read(path.join(__dirname,file))
    const target=path.join(root,file)
    const current=fs.existsSync(target)?hash(read(target)):null
    if(hash(after)!==entry.after)throw Error('Damaged update file '+file)
    if(current===entry.after)continue
    if(file!=='humanoit.bat'&&current!==entry.before)throw Error('Unexpected version or local edits in '+file+'. Nothing changed.')
    change(file,after)
  }
  const editor=read(path.join(app,'editor.js'))
  const marker='  switchTab(id,preserve=false,sub){'
  const guard="    if(ctx.tab==='Animation'&&ctx.sub==='Play'&&(id!=='Animation'||(sub&&sub!=='Play')))ctx.motion.stop()"
  if(!editor.includes('stopMotionOnTabChange(')&&!editor.includes(guard)){
    if(!editor.includes(marker))throw Error('Unknown editor version. No files changed.')
    change('src/app/editor.js',editor.replace(marker,marker+'\n'+guard))
  }
  if(!plan.length)return console.log('Already installed.')
  const backup=fs.mkdtempSync(path.join(path.dirname(root),'Humanoit-head-backup-'))
  for(const item of plan){
    if(item.before===null)continue
    const dest=path.join(backup,item.file)
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    fs.copyFileSync(item.target,dest)
  }
  fs.writeFileSync(path.join(backup,'new-files.json'),JSON.stringify(plan.filter(i=>i.before===null).map(i=>i.file)))
  console.log('Backup:',backup)
  const written=[]
  try{
    for(const item of plan){
      written.push(item)
      fs.writeFileSync(item.target,item.after)
      if(read(item.target)!==item.after)throw Error('Verification failed: '+item.file)
    }
  }catch(error){
    for(const i of written.reverse()){
      if(i.before===null)fs.rmSync(i.target,{force:true})
      else fs.copyFileSync(path.join(backup,i.file),i.target)
    }
    throw error
  }
  console.log('Installed. Choose Play, Face only / still body, Start face camera, then Calibrate neutral face.')
}
if(require.main===module)install('D:\\humanoit-main')
module.exports=install
