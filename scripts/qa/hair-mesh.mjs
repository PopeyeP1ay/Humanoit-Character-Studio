// Converts green-skin GLB heads to strands in the editor and applies the result.
// node scripts/qa/hair-mesh.mjs <file.glb> …   needs Chrome on port 9333 and the dev editor
import {chromium} from 'playwright-core'
import {basename} from 'node:path'
import {capturePage} from './mocap-page.mjs'
const files=process.argv.slice(2)
if(!files.length)throw Error('Pass one or more GLB heads.')
const out=process.env.QA_OUT??'output/qa',b=await chromium.connectOverCDP(process.env.CDP_URL??'http://127.0.0.1:9333')
const click=(p,text)=>p.evaluate(text=>{
  const hit=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()===text).at(-1)
  if(!hit||hit.disabled)throw Error('No active button: '+text)
  hit.click()
},text)
let failed=0
for(const file of files){
  const p=await capturePage(b),name=basename(file,'.glb').replace(/\W+/g,'-'),errors=[]
  p.on('pageerror',e=>errors.push(e.message));await p.bringToFront()
  try{
    await p.evaluate(()=>humanoit.switchTab('Hair'));await p.waitForTimeout(500)
    await click(p,'Generate');await p.waitForTimeout(700)
    const [chooser]=await Promise.all([p.waitForEvent('filechooser',{timeout:8000}),click(p,'Open a 3D head')])
    await chooser.setFiles(file);await p.locator('dialog.groom-clean').waitFor({timeout:20000})
    await p.waitForTimeout(400);await p.screenshot({path:`${out}/hair-${name}-0.png`})
    if(process.env.FACE)await p.locator('dialog.groom-clean select').nth(1).selectOption(process.env.FACE)
    const start=Date.now();await click(p,'Convert')
    await p.getByText('Review hairstyle').waitFor({timeout:60000});const ms=Date.now()-start
    await p.waitForTimeout(2500)
    for(const [i,view] of ['front','three quarter','side','back'].entries()){
      await p.evaluate(a=>{const {camera,orbit}=humanoit.stage,t=orbit.target,d=camera.position.distanceTo(t);camera.position.set(t.x+Math.sin(a)*d,t.y,t.z+Math.cos(a)*d);orbit.update();humanoit.draw?.()},[0,.75,1.57,3.14][i])
      await p.waitForTimeout(900);await p.screenshot({path:`${out}/hair-${name}-${i+1}.png`,clip:{x:292,y:98,width:810,height:800}})
    }
    await click(p,'Apply hairstyle');await p.waitForTimeout(1500)
    console.log(errors.length?'FAIL':'ok',name,ms+' ms',await p.evaluate(()=>{const {hairColor,groom:g}=humanoit.s.look;return JSON.stringify({color:hairColor,accent:g.accent,groups:g.lockGroups.map(x=>x.name+' '+x.guides.length)})}),errors.join(' '))
  }catch(e){failed++;console.log('FAIL',name,e.message.slice(0,300),await p.locator('dialog.groom-clean').innerText().catch(()=>''));await p.screenshot({path:`${out}/hair-${name}-fail.png`})}
  failed+=errors.length;await p.close()
}
process.exit(failed?1:0)
