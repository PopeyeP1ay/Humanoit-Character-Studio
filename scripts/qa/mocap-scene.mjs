// Several characters perform one tracked take at once. Needs a take file made by
// mocap.mjs. Usage: node scripts/qa/mocap-scene.mjs [take.uhtake]
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {capturePage} from './mocap-page.mjs'
import {mannequin} from './scene-models.mjs'
const out='output/qa/mocap',file=process.argv[2]??out+'/saved.uhtake',take=readFileSync(file,'utf8')
const model=(await mannequin()).toString('base64')
const browser=await chromium.connectOverCDP(process.env.HUMANOIT_CDP??'http://127.0.0.1:9333')
const page=await capturePage(browser),errors=[],started=Date.now()
page.setDefaultTimeout(20000)
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
page.on('dialog',d=>d.accept())
const step=async(name,fn)=>{const t=Date.now();const note=await fn();console.log('ok',name,note??'',(Date.now()-t)+' ms')}
// World height of each character's hips, in metres.
const hips=()=>page.evaluate(()=>{
  const {cast,motion}=humanoit,V=cast.lead.group.position.constructor
  return cast.scene.all().map(i=>{
    if(i===cast.lead)return motion.joint('pelvis')?.[1]??null
    let b;i.node.traverse(o=>{if(!b&&/^(pelvis|mixamorigHips)$/.test(o.name))b=o});i.group.updateWorldMatrix(true,true)
    return b.getWorldPosition(new V()).y
  })
})
let failed
try{
  await step('build scene',()=>page.evaluate(async([take,model])=>{
    humanoit.switchTab('Scene',true)
    const {readTake}=await import('/src/app/mocap/take.js')
    await humanoit.cast.addCharacter('male')
    await humanoit.cast.importFile(new File([Uint8Array.from(atob(model),c=>c.charCodeAt(0))],'Mannequin.glb'))
    humanoit.cast.setTake('qa',{label:'QA squat',take:readTake(new TextEncoder().encode(take))})
    return humanoit.cast.scene.all().length+' characters'
  },[take,model]))
  await step('apply to everyone',async()=>{
    const reports=await page.evaluate(()=>humanoit.cast.scene.all().map(i=>{const t=performance.now(),r=humanoit.cast.applyTake('qa',i);return {name:humanoit.cast.nameOf(i),joints:r.joints,missing:r.missing,face:r.face,ms:Math.round(performance.now()-t)}}))
    assert.equal(reports.length,3);for(const r of reports)assert.deepEqual(r.missing,[]);return JSON.stringify(reports)
  })
  await step('all sink together',async()=>{
    await page.evaluate(()=>humanoit.cast.seek(0));await page.waitForTimeout(500);const a=await hips()
    await page.evaluate(()=>humanoit.cast.seek(1.5));await page.waitForTimeout(500);const b=await hips(),drop=a.map((v,i)=>v-b[i])
    await page.screenshot({path:out+'/scene.png'})
    for(const d of drop)assert.ok(d>.18&&d<.5,JSON.stringify(drop));return drop.map(d=>(100*d).toFixed(0)+' cm').join(', ')
  })
  await step('late start only shifts one',async()=>{
    await page.evaluate(()=>{const {cast}=humanoit;cast.edit(()=>{cast.scene.items[1].a.takeStart=1.5});cast.seek(1.5)});await page.waitForTimeout(400)
    const h=await hips();await page.evaluate(()=>humanoit.travel(-1));await page.waitForTimeout(400);const back=await hips()
    assert.ok(h[2]>back[2]+.18&&Math.abs(h[1]-back[1])<.03,JSON.stringify([h,back]))
  })
  await step('play',async()=>{
    const fps=await page.evaluate(async()=>{const {cast}=humanoit;cast.seek(0);cast.play();let n=0;const t=performance.now();await new Promise(r=>{const f=()=>{n++;performance.now()-t>2500?r():requestAnimationFrame(f)};requestAnimationFrame(f)});const at=cast.scene.time;cast.pause();return (n/2.5).toFixed(0)+' fps, clock '+at.toFixed(2)+' s'})
    return fps
  })
  await step('saved with the scene',async()=>{
    const r=await page.evaluate(async()=>{const {cast}=humanoit,blob=await cast.serialize();await cast.load(await blob.arrayBuffer());return {takes:cast.takes.size,used:cast.scene.all().map(i=>i.a.take),mb:(blob.size/1e6).toFixed(1)}})
    assert.deepEqual(r.used,['qa','qa','qa']);await page.evaluate(()=>humanoit.cast.seek(0));await page.waitForTimeout(400);const a=await hips();await page.evaluate(()=>humanoit.cast.seek(1.5));await page.waitForTimeout(400);const b=await hips()
    for(const [i,v] of a.entries())assert.ok(v-b[i]>.18,JSON.stringify([a,b]));return r.mb+' MB'
  })
  await step('leaving Scene restores the pose',async()=>{
    await page.evaluate(()=>humanoit.switchTab('Body',true));await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>humanoit.motion.active),false)
  })
  await step('BVH export reopens as a clip',async()=>{
    const text=await page.evaluate(async()=>{const {takeBVH}=await import('/src/app/mocap/characters.js');return takeBVH(humanoit.cast.takes.get('qa').take,humanoit.runtime.root,humanoit.model.rest)})
    writeFileSync(out+'/export.bvh',text)
    const r=await page.evaluate(async text=>{const {readMotion}=await import('/src/motion/external.js');const clip=await readMotion(new TextEncoder().encode(text).buffer,'export.bvh'),d=new Float64Array(9*humanoit.runtime.root.jointNames.length),f=clip.bind(humanoit.runtime.root,humanoit.model.rest);f(1.5,d);const k=9*humanoit.runtime.root.jointNames.indexOf('thigh_l')+3;return [clip.length,Math.hypot(d[k],d[k+1],d[k+2])]},text)
    assert.ok(r[0]>2.9&&r[1]>.7,JSON.stringify(r));return (text.length/1e6).toFixed(1)+' MB, thigh turned '+(r[1]*57.3).toFixed(0)+'°'
  })
}catch(e){failed=e;await page.screenshot({path:out+'/failed-scene.png'}).catch(()=>{});console.log('FAILED',e.stack)}
console.log('page errors:',errors.length?[...new Set(errors)].join('\n'):'none',Math.round((Date.now()-started)/1000)+' s')
await page.close();process.exit(failed||errors.length?1:0)
