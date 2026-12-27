// Frame rate with 1, 2, 4 and 8 performing characters. The open character runs
// the full body solver. The rest are skinned copies. Run alone on an idle machine.
import {chromium} from 'playwright-core'
import {readFileSync} from 'node:fs'
import {capturePage} from './mocap-page.mjs'
const browser=await chromium.connectOverCDP(process.env.HUMANOIT_CDP??'http://127.0.0.1:9333'),page=await capturePage(browser)
await page.bringToFront()
console.log(await page.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL)}))
await page.evaluate(async take=>{
  const {readTake}=await import('/src/app/mocap/take.js'),{cast}=humanoit
  humanoit.switchTab('Scene',true);cast.setTake('qa',{label:'QA',take:readTake(new TextEncoder().encode(take))})
  await cast.addCharacter('male');for(const i of cast.scene.all())cast.applyTake('qa',i)
},readFileSync(process.argv[2]??'output/qa/mocap/saved.uhtake','utf8'))
for(const count of [1,2,4,8])console.log(count,'characters',JSON.stringify(await page.evaluate(async count=>{
  const {cast}=humanoit
  if(count===1)cast.edit(()=>{cast.scene.items[0].a.visible=false})
  else{
    cast.edit(()=>{cast.scene.items[0].a.visible=true})
    while(cast.scene.all().length<count){cast.select(cast.scene.items[0]);await cast.duplicate()}
    cast.edit(()=>cast.scene.all().forEach((i,k)=>{i.a.x=(k-count/2)*.9}))
  }
  cast.frame(cast.scene.all());cast.seek(0);cast.play();await new Promise(r=>setTimeout(r,800))
  const gaps=[];let last=performance.now()
  await new Promise(done=>{const end=last+4000,f=()=>{const n=performance.now();gaps.push(n-last);last=n;n>end?done():requestAnimationFrame(f)};requestAnimationFrame(f)})
  cast.pause();gaps.sort((a,b)=>a-b)
  return {performing:cast.scene.all().filter(i=>i.a.take&&i.a.visible).length,fps:Math.round(1000*gaps.length/gaps.reduce((a,b)=>a+b)),p95ms:Math.round(gaps[Math.floor(.95*gaps.length)]),heapMB:Math.round(performance.memory.usedJSHeapSize/1e6)}
},count)))
await page.screenshot({path:'output/qa/mocap/eight.png'});await page.close();process.exit()
