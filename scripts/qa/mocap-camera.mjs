// Camera recording and Live Motion, with a rendered video standing in for the
// camera. A real webcam still needs a person. Usage: node scripts/qa/mocap-camera.mjs
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {capturePage} from './mocap-page.mjs'
const browser=await chromium.connectOverCDP(process.env.HUMANOIT_CDP??'http://127.0.0.1:9333')
const page=await capturePage(browser),errors=[],started=Date.now(),out='output/qa/mocap'
page.setDefaultTimeout(9000);await page.bringToFront()
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('INFO:'))errors.push(m.text().slice(0,300))})
const step=async(name,fn)=>{const t=Date.now();const note=await fn();console.log('ok',name,note??'',(Date.now()-t)+' ms')}
const joint=n=>page.evaluate(n=>humanoit.motion.joint(n),n)
let failed
try{
  await page.evaluate(async data=>{
    navigator.mediaDevices.getUserMedia=async()=>{
      const v=window.standIn=document.createElement('video');v.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'video/mp4'}));v.muted=v.loop=true;await v.play()
      window.stream=v.captureStream();return stream
    }
    humanoit.switchTab('Animation',true,'MoCap')
  },readFileSync(out+'/arms.mp4').toString('base64'))
  await step('record from camera',async()=>{
    await page.getByLabel('Capture mode').selectOption('body');await page.getByRole('button',{name:'Record',exact:true}).click();await page.getByText('Recording. Stand').waitFor();await page.waitForTimeout(2500)
    await page.getByRole('button',{name:'Stop recording'}).click();await page.getByText('is ready. Track it').waitFor()
    await page.waitForTimeout(600);assert.ok(await page.evaluate(()=>stream.getTracks().every(t=>t.readyState==='ended')),'camera released')
    return (await page.locator('.mocap-clock').innerText())
  })
  await step('track the recording',async()=>{
    await page.getByRole('radiogroup').count();await page.getByRole('button',{name:'15',exact:true}).click();await page.getByRole('button',{name:'Track performance'}).click()
    await page.waitForFunction(()=>humanoit.motion.performing,null,{timeout:25000});return page.locator('.mocap-status').innerText()
  })
  await step('cancel leaves the page usable',async()=>{
    await page.getByRole('button',{name:'Track again'}).click();await page.waitForTimeout(700);await page.getByRole('button',{name:'Cancel',exact:true}).click()
    await page.getByText('Tracking cancelled.').waitFor();assert.ok(await page.getByRole('button',{name:'Track performance'}).isEnabled())
  })
  await step('live motion follows the camera',async()=>{
    await page.getByRole('button',{name:'Live Motion',exact:true}).click()
    await page.getByLabel('Motion',{exact:true}).selectOption('face').catch(()=>{});await page.locator('label',{hasText:'Track body with pose model'}).click()
    await page.evaluate(()=>{window.long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.duration>400)long.push(Math.round(e.duration))}).observe({entryTypes:['longtask']});setTimeout(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Start camera').click())})
    await page.waitForFunction(()=>/Live face|Face not visible/.test(document.querySelector('.live-motion-status')?.textContent??''),null,{timeout:40000});console.log('   long tasks ms',await page.evaluate(()=>long.join(' ')))
    const ys=[];for(let i=0;i<14;i++){await page.waitForTimeout(220);ys.push((await joint('hand_l'))?.[1]??0)}
    const span=Math.max(...ys)-Math.min(...ys);await page.screenshot({path:out+'/live.png'});assert.ok(span>.2,'hand moved '+span);return 'hand travels '+(100*span).toFixed(0)+' cm · '+await page.locator('.live-motion-status').innerText()
  })
  await step('record live take and edit it',async()=>{
    await page.getByRole('button',{name:'Record motion'}).click();await page.waitForTimeout(1500);await page.getByRole('button',{name:/^Stop recording/}).click();await page.waitForTimeout(300)
    await page.getByRole('button',{name:'Stop camera'}).click();assert.ok(await page.evaluate(()=>stream.getTracks().every(t=>t.readyState==='ended')))
    const r=await page.evaluate(()=>{const [id,e]=[...humanoit.cast.takes].at(-1);return [id,e.label,e.take.frames.length,!!e.take.body]});assert.match(r[0],/^live-/);assert.ok(r[2]>20);return JSON.stringify(r)
  })
  await step('library plays it',async()=>{
    await page.evaluate(()=>humanoit.switchTab('Animation',true,'Library'));await page.getByRole('button',{name:/Live take 1/}).first().click();await page.waitForTimeout(2500)
    await page.getByRole('button',{name:'Edit in MoCap'}).click();await page.waitForTimeout(700);assert.match(await page.locator('.mocap-status').innerText(),/frames\. Usable: body/);return page.locator('.mocap-status').innerText()
  })
}catch(e){failed=e;await page.screenshot({path:out+'/failed-camera.png'}).catch(()=>{});console.log('FAILED',e.message)}
console.log('page errors:',errors.length?[...new Set(errors)].join('\n'):'none',Math.round((Date.now()-started)/1000)+' s')
await page.close();process.exit(failed||errors.length?1:0)
