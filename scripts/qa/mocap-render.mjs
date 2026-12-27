// Render known motions of the open character to private test videos in
// output/qa/mocap, with the true joints beside them. Needs ffmpeg.
import {chromium} from 'playwright-core'
import {spawnSync} from 'node:child_process'
import {mkdirSync,rmSync,writeFileSync} from 'node:fs'
const out='output/qa/mocap/',cdp=process.env.HUMANOIT_CDP,only=process.argv.slice(2)
const browser=cdp?await chromium.connectOverCDP(cdp):await chromium.launch({channel:'chrome'})
const page=await (browser.contexts()[0]??await browser.newContext()).newPage()
await page.setViewportSize({width:1600,height:950})
page.on('pageerror',e=>console.log('PAGE',e.message))
await page.goto(process.env.HUMANOIT_URL??'http://127.0.0.1:5850/editor.html')
await page.waitForFunction(()=>window.humanoit&&!humanoit.loading&&document.documentElement.dataset.ready==='true',null,{timeout:60000})
await page.evaluate(async()=>{
  window.qa=await (await import('/scripts/qa/mocap-motions.mjs')).known()
  qa.frame=(await import('/src/motion/frame.js')).animateIdentity
  const {camera,orbit}=humanoit.stage
  const back=1.35/Math.tan(camera.fov*Math.PI/360)
  window.qa.view=turn=>{orbit.maxDistance=50;orbit.target.set(0,1,0);camera.position.set(Math.sin(turn)*back,1.15,Math.cos(turn)*back);orbit.update()}
  // Steadily larger in the picture, from the whole body to head and shoulders.
  window.qa.close=t=>{const k=Math.min(1,t/2.4),near=back*Math.pow(.22,k),y=1+.52*k;orbit.minDistance=.1;orbit.target.set(0,y,0);camera.position.set(0,y+.1*(1-k),near);orbit.update()}
})
// name@35 films from 35 degrees to the side.
for(const full of only.length?only:await page.evaluate(()=>qa.names)){
  const [motion,turn=0]=full.split('@'),name=full.replace('@','-')
  await page.evaluate(turn=>qa.view(turn*Math.PI/180),+turn)
  const dir=out+name;rmSync(dir,{recursive:true,force:true});mkdirSync(dir,{recursive:true})
  const truth=[]
  await page.evaluate(name=>{const c=qa.clip(name);let t=0;qa.t=0;qa.player=qa.frame(humanoit.runtime.root,humanoit.model,humanoit.s,c,{ground:true,faceTrack:false,previewLift:()=>c.lift(qa.t)})},motion)
  for(let i=0;i<90;i++){
    const {image,joints,rotations}=await page.evaluate(([i,near])=>{
      qa.t=i/30
      if(near)qa.close(qa.t)
      const m=qa.player.pose(qa.t,i===0),{stage}=humanoit
      stage.update(m,{...humanoit.s.look,clothing:true},false);stage.render()
      const c=document.createElement('canvas'),src=stage.renderer.domElement
      c.height=720;c.width=Math.round(720*src.width/src.height/2)*2
      c.getContext('2d').drawImage(src,0,0,c.width,c.height)
      return {image:c.toDataURL('image/jpeg',.92),joints:Array.from(m.joints),rotations:Array.from(m.rotations)}
    },[i,motion==='approach'])
    writeFileSync(dir+'/'+String(i).padStart(3,'0')+'.jpg',Buffer.from(image.split(',')[1],'base64'))
    truth.push({joints:joints.map(v=>+v.toFixed(5)),rotations:rotations.map(v=>+v.toFixed(5))})
  }
  writeFileSync(out+name+'.json',JSON.stringify(truth))
  const r=spawnSync('ffmpeg',['-v','error','-y','-framerate','30','-i',dir+'/%03d.jpg','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-g','1',out+name+'.mp4'])
  if(r.status)throw Error(String(r.stderr))
  console.log(name)
}
await page.close();process.exit()
