// Rebuild the generic camera references without opening a character or a project.
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const {build}=await import('esbuild')
  const js=await build({stdin:{contents:"import * as T from 'three';import {mannequin} from './src/hair-studio/mannequin.js';window.bust={T,mannequin}",resolveDir:process.cwd()},bundle:true,write:false})
  await page.route('**/*',r=>r.abort())
  await page.addScriptTag({content:js.outputFiles[0].text})
  const images=await page.evaluate(async()=>{
    const {T,mannequin}=window.bust
    const scene=new T.Scene(),camera=new T.OrthographicCamera(-340,340,340,-340,1,2000)
    scene.background=new T.Color(0xdddddd)
    const renderer=new T.WebGLRenderer({antialias:true})
    renderer.setSize(1024,1024)
    const mat=new T.MeshLambertMaterial({side:T.DoubleSide})

    scene.add(mannequin(mat))
    const light=new T.DirectionalLight(0xffffff,2.0)
    scene.add(new T.AmbientLight(0xffffff,1.72),light)
    const results={}
    for(const [key,color] of [['lime',0x62f533],['magenta',0xf329c5]]){
      mat.color.setHex(color)
      for(const [name,x,z] of [['front',0,1],['wearerLeft',1,0],['back',0,-1],['wearerRight',-1,0]]){
        camera.position.set(x*1000,268,z*1000);camera.lookAt(0,268,0)
        light.position.set(x-z*.5,1.2,z+x*.5)
        renderer.render(scene,camera)
        results[key+'-'+name]=renderer.domElement.toDataURL().split(',')[1]
      }
    }
    renderer.dispose()
    return results
  })
  mkdirSync((process.env.ART_OUTPUT||'public')+'/hair-bust',{recursive:true})
  for(const [name,data] of Object.entries(images))writeFileSync((process.env.ART_OUTPUT||'public')+'/hair-bust/'+name+'.png',Buffer.from(data,'base64'))
}finally{await browser.close()}
