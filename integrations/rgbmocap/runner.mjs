// Local operator tool. No web endpoint accepts paths or commands.
import {spawn} from 'node:child_process'
import {access,mkdir,mkdtemp,stat,realpath} from 'node:fs/promises'
import {join,resolve,win32} from 'node:path'
import {pathToFileURL} from 'node:url'

export function plan(model,source,dir){
  if(!['flowhmr','exmr','gvhmr'].includes(model))throw Error('Expected flowhmr, exmr or gvhmr.')
  const project=join(dir,'project')
  return [
    ['check','--model',model,'--json'],
    ['reconstruct',source,'--model',model,'--project',project],
    ['export',project,'--model',model,'--output',join(dir,'motion.fbx')]
  ]
}
async function run(){
  const [model,file]=process.argv.slice(2)
  const home=process.env.HUMANOIT_RGBMOCAP
  if(!home||!/^E:\\/i.test(home)||process.platform!=='win32')throw Error('Set HUMANOIT_RGBMOCAP to an existing authorized Windows installation on E:.')
  const root=await realpath(home)
  if(win32.parse(root).root.toLowerCase()!=='e:\\')throw Error('Runtime must be on E:.')
  const python=join(root,'runtime','python.exe'),boot=join(root,'cli_boot.py')
  await Promise.all([access(python),access(boot)])
  const base='E:\\Humanoit-Motion'
  const env={...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}
  for(const key of ['TEMP','TMP','HF_HOME','TORCH_HOME','XDG_CACHE_HOME','CUDA_CACHE_PATH','PIP_CACHE_DIR','TRITON_CACHE_DIR','TORCHINDUCTOR_CACHE_DIR']){
    env[key]=join(base,'cache',key)
    await mkdir(env[key],{recursive:true})
  }
  const source=file?resolve(file):''
  if(file&&(!(await stat(source)).isFile()||!/\.(mp4|mov|mkv|avi|webm)$/i.test(file)))throw Error('Select a local video file.')
  const dir=await mkdtemp(join(base,'take-'))
  const commands=plan(model,source,dir)
  for(const args of file?commands:[commands[0],['models','list','--workflow',model,'--json']]){
    console.log('RGB MoCap · '+args[0])
    await new Promise((done,fail)=>{
      const child=spawn(python,['-I','-X','utf8','-u','-B',boot,...args],{env,cwd:root,stdio:'inherit',shell:false})
      child.once('error',fail)
      child.once('exit',code=>code===0?done():fail(Error(args[0]+' exited with '+code)))
    })
  }
  if(file){
    const output=join(dir,'motion.fbx')
    if(!(await stat(output)).size)throw Error('Empty FBX output.')
    console.log('Import via Animation → Library · '+output)
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  run().catch(e=>{console.error(e.message);process.exitCode=1})
