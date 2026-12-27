// Drives the MoCap page the way a person does, with the ground-truth videos from
// mocap-render.mjs. Usage: node scripts/qa/mocap.mjs [video.mp4]
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync} from 'node:fs'
import {capturePage} from './mocap-page.mjs'
if(!process.env.HUMANOIT_HAND_MODEL)console.log('HUMANOIT_HAND_MODEL is not set. Tracking stops at the hand package prompt unless it is installed.')
const out='output/qa/mocap',file=process.argv[2]??out+'/squat-sound.mp4'
mkdirSync(out,{recursive:true})
const browser=await chromium.connectOverCDP(process.env.HUMANOIT_CDP??'http://127.0.0.1:9333')
const page=await capturePage(browser),errors=[],started=Date.now()
page.setDefaultTimeout(8000)
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('INFO:'))errors.push(m.text().slice(0,300))})
const step=async(name,fn)=>{const t=Date.now();const note=await fn();console.log('ok',name,note??'',(Date.now()-t)+' ms')}
const status=()=>page.locator('.mocap-status').innerText()
const joint=n=>page.evaluate(n=>humanoit.motion.joint(n),n)
const at=async t=>{await page.locator('.mocap-time').evaluate((el,t)=>{el.value=t;el.oninput()},t);await page.waitForTimeout(350)}
const pick=async(button,path)=>{const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:button}).click()]);await chooser.setFiles(path)}
// Set one slider the way a drag does.
const drag=(name,v)=>page.getByRole('slider',{name,exact:true}).evaluate((el,v)=>{el.value=v;el.oninput();el.onchange?.()},v)
let failed
try{
  await step('open page',()=>page.evaluate(()=>humanoit.switchTab('Animation',true,'MoCap')))
  await step('import video',async()=>{await pick('Import video',file);await page.getByText('is ready. Track it').waitFor()})
  await step('track',async()=>{
    await page.getByRole('button',{name:'Track performance'}).click()
    await page.waitForFunction(()=>{if(document.querySelector('dialog[open]'))throw Error('A package prompt is open.');return humanoit.motion.performing},null,{timeout:45000});await page.waitForTimeout(500)
    const s=await status();assert.match(s,/90 frames\. Usable: body 100%/);return s
  })
  await step('overlay lands on the performer',async()=>{
    await at(1.5)
    const drawn=await page.locator('.mocap-overlay').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]>100)n++;return n})
    assert.ok(drawn>500,'overlay pixels '+drawn)
    await page.screenshot({path:out+'/page-1.png'})
  })
  await step('character follows the video',async()=>{
    await at(0);const high=(await joint('pelvis'))[1];await at(1.5);const low=(await joint('pelvis'))[1]
    assert.ok(high-low>.2,'sank '+(high-low).toFixed(2));return 'hips sink '+(100*(high-low)).toFixed(0)+' cm'
  })
  await step('playback stays in step',async()=>{
    await at(0);await page.locator('.mocap-buttons .primary').click();await page.waitForTimeout(1200)
    const [video,body]=await page.evaluate(()=>[document.querySelector('.mocap-screen video').currentTime,humanoit.motion.time])
    await page.locator('.mocap-buttons .primary').click();await page.waitForTimeout(200)
    assert.ok(video>.5&&Math.abs(video-body)<.2,video+' vs '+body);return 'video '+video.toFixed(2)+' s, character '+body.toFixed(2)+' s'
  })
  await step('correction, undo and redo',async()=>{
    await at(1);const before=await joint('hand_l')
    await page.getByLabel('Part to correct').selectOption('upperarm_l');await drag('Tilt',60);await page.waitForTimeout(300)
    const after=await joint('hand_l'),moved=Math.hypot(...before.map((v,i)=>v-after[i]));assert.ok(moved>.15,'moved '+moved)
    await page.getByRole('button',{name:'Undo correction'}).click();await page.waitForTimeout(300)
    const back=await joint('hand_l');assert.ok(Math.hypot(...before.map((v,i)=>v-back[i]))<.005)
    await page.getByRole('button',{name:'Redo correction'}).click();await page.waitForTimeout(300)
    const again=await joint('hand_l');assert.ok(Math.hypot(...after.map((v,i)=>v-again[i]))<.005);return 'hand moved '+(100*moved).toFixed(0)+' cm'
  })
  await step('turning a track off leaves the rest',async()=>{
    await at(1.5);await page.locator('.mocap-toggles label',{hasText:'Legs and travel'}).click();await page.waitForTimeout(400)
    assert.ok((await joint('pelvis'))[1]>.85);await page.locator('.mocap-toggles label',{hasText:'Legs and travel'}).click();await page.waitForTimeout(400);assert.ok((await joint('pelvis'))[1]<.75)
  })
  await step('raw comparison',async()=>{const a=await joint('hand_r');await page.locator('label',{hasText:'Compare with raw tracking'}).click();await page.waitForTimeout(400);const b=await joint('hand_r');assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))>.01);await page.locator('label',{hasText:'Compare with raw tracking'}).click();await page.waitForTimeout(300)})
  if(/sound/.test(file))await step('sound',async()=>{assert.ok(await page.locator('.mocap-wave').isVisible());assert.ok(await page.evaluate(()=>[...humanoit.cast.takes.values()].at(-1).take.sound.wav.length>50000))})
  await step('save and reopen',async()=>{
    const [d]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save .uhtake'}).click()]);await d.saveAs(out+'/saved.uhtake')
    const text=readFileSync(out+'/saved.uhtake','utf8');assert.ok(!/faceImage|wav"/.test(text))
    await at(1.5);const a=await joint('hand_l')
    await pick('Open recording',out+'/saved.uhtake');await page.waitForTimeout(900);await at(1.5);const b=await joint('hand_l')
    assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<.02);return (text.length/1e6).toFixed(1)+' MB'
  })
  await page.screenshot({path:out+'/page-2.png'})
}catch(e){failed=e;await page.screenshot({path:out+'/failed.png'}).catch(()=>{});console.log('FAILED',e.message,'| status:',await status().catch(()=>'-'))}
console.log('page errors:',errors.length?[...new Set(errors)].join('\n'):'none',Math.round((Date.now()-started)/1000)+' s')
await page.close();process.exit(failed||errors.length?1:0)
