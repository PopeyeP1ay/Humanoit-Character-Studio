// Face accuracy: play known expressions on the character, film a close-up, track
// the film through the MoCap page and compare. Needs ffmpeg.
import {chromium} from 'playwright-core'
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {capturePage} from './mocap-page.mjs'
const out='output/qa/mocap',n=60,fps=30
const up=(i,a,b)=>i<=a||i>=b?0:Math.sin(Math.PI*(i-a)/(b-a))
const truth=Array.from({length:n},(_,i)=>({jawOpen:.8*up(i,4,24),eyeBlinkLeft:up(i,26,34),eyeBlinkRight:up(i,26,34),mouthSmileLeft:.9*up(i,34,58),mouthSmileRight:.9*up(i,34,58),yaw:.4*Math.sin(2*Math.PI*i/n)}))
const browser=await chromium.connectOverCDP(process.env.HUMANOIT_CDP??'http://127.0.0.1:9333'),page=await capturePage(browser)
page.setDefaultTimeout(9000);await page.bringToFront()
await page.evaluate(([truth,fps])=>{
  const frames=truth.map(({yaw,...scores})=>({scores,head:[0,Math.sin(yaw/2),0,Math.cos(yaw/2)]}))
  window.known={label:'Known',take:{fps,length:frames.length/fps,body:false,face:true,head:true,hands:false,frames,settings:{smoothing:0}}}
  humanoit.switchTab('Animation',true,'MoCap');humanoit.focus('head',false);return humanoit.motion.perform('known',known,0)
},[truth,fps])
await page.waitForTimeout(900)
const dir=out+'/face-frames';rmSync(dir,{recursive:true,force:true});mkdirSync(dir,{recursive:true})
for(let i=0;i<n;i++){
  const data=await page.evaluate(t=>{humanoit.motion.perform('known',known,t);humanoit.stage.render();return humanoit.stage.renderer.domElement.toDataURL('image/jpeg',.92)},i/fps)
  writeFileSync(dir+'/'+String(i).padStart(3,'0')+'.jpg',Buffer.from(data.split(',')[1],'base64'))
}
execFileSync('ffmpeg',['-v','error','-y','-framerate',String(fps),'-i',dir+'/%03d.jpg','-vf','crop=trunc(iw/2)*2:trunc(ih/2)*2','-pix_fmt','yuv420p',out+'/face.mp4']);rmSync(dir,{recursive:true})
await page.getByLabel('Capture mode').selectOption('headFace')
const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Import video'}).click()]);await chooser.setFiles(out+'/face.mp4')
await page.getByText('is ready. Track it').waitFor();await page.getByRole('button',{name:'Track performance'}).click()
await page.waitForFunction(()=>humanoit.motion.performing?.startsWith('video-'),null,{timeout:30000})
const got=await page.evaluate(async()=>{const {solveFace,headTurn}=await import('/src/app/mocap/performance.js'),{take}=[...humanoit.cast.takes.values()].at(-1),f=solveFace(take,{smoothing:.4});return take.frames.map((r,i)=>{const q=headTurn(r);return {...f.at(i/take.fps),yaw:q?2*Math.atan2(q[1],q[3]):0}})})
console.log(await page.locator('.mocap-status').innerText())
for(const k of Object.keys(truth[0])){
  const a=truth.map(r=>r[k]),b=got.map(r=>r[k]??0),m=l=>l.reduce((x,y)=>x+y)/l.length,ma=m(a),mb=m(b)
  const cov=a.reduce((s,v,i)=>s+(v-ma)*((b[i]??0)-mb),0),r=cov/Math.sqrt(a.reduce((s,v)=>s+(v-ma)**2,0)*b.reduce((s,v)=>s+(v-mb)**2,0)||1)
  console.log(k.padEnd(16),'follows',r.toFixed(2),'peak',Math.max(...a).toFixed(2),'->',Math.max(...b).toFixed(2),'rest',Math.min(...b).toFixed(2))
}
await page.evaluate(()=>{const s=document.querySelector('.mocap-time');s.value=14/30;s.oninput()});await page.waitForTimeout(600);await page.screenshot({path:out+'/face.png'})
await page.close();process.exit()
