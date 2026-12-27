// Shared scene: selection, gizmo, persistence, independent characters and files.
// Run against `npm run dev` in backend mode, or pass HUMANOIT_URL.
// HUMANOIT_CDP reuses an open Chrome with remote debugging.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {crate,tube} from './scene-models.mjs'

const cdp=process.env.HUMANOIT_CDP
const browser=cdp?await chromium.connectOverCDP(cdp):await chromium.launch({channel:'chrome'})
const context=cdp?browser.contexts()[0]:await browser.newContext()
const page=await context.newPage()
await page.setViewportSize({width:1600,height:950})
page.setDefaultTimeout(9000)
const out='output/playwright/'
await mkdir(out,{recursive:true})
const errors=[]
page.on('pageerror',e=>errors.push(e.stack||e.message))
page.on('dialog',d=>d.accept())
// select | edit | workspaces | characters. Groups are independent and may run side by side.
const only=process.argv[2]
let failed=0
async function check(name,fn){
  if(only&&!name.startsWith(only)&&!name.startsWith('setup'))return
  const t=Date.now()
  try{await fn();console.log('ok   '+name+' ('+(Date.now()-t)+' ms)')}
  catch(e){failed++;console.log('FAIL '+name+'\n     '+String(e.stack||e).split('\n').slice(0,40).join('\n     '));await page.screenshot({path:out+'scene-fail-'+(only??'')+failed+'.png',timeout:3000}).catch(()=>{})}
}
const run=(fn,arg)=>page.evaluate(fn,arg)
const idle=()=>page.waitForFunction(()=>!humanoit.loading&&!humanoit.cast.busy,null,{timeout:60000})
const settle=()=>page.waitForTimeout(80)
const workspace=async name=>{await page.locator('[data-workspace="'+name+'"]').click();await idle()}
const openPage=async name=>{await page.locator('.library-rail [data-id="'+name+'"]').click();await idle()}
const entities=()=>run(()=>humanoit.cast.scene.all().map(i=>({...i.a,name:humanoit.cast.nameOf(i),lead:i===humanoit.cast.lead,
  drawn:i===humanoit.cast.lead?humanoit.stage.figure.group.visible:i.group.visible&&!!i.group.parent&&humanoit.cast.scene.root.visible})))
// Screen position of a world point.
const screen=(p)=>run(p=>{
  const {camera,renderer}=humanoit.stage,r=renderer.domElement.getBoundingClientRect()
  const v=camera.position.clone().fromArray(p).project(camera)
  return [r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]
},p)
const clickAt=async(p,options)=>{
  const [x,y]=await screen(p)
  assert(await run(([x,y])=>document.elementFromPoint(x,y)?.closest('.viewport')!=null,[x,y]),'Test point is outside the viewport: '+p)
  if(options?.shift)await page.keyboard.down('Shift')
  await page.mouse.click(x,y)
  if(options?.shift)await page.keyboard.up('Shift')
  await settle()
}
// Drag one handle of the gizmo along a world axis.
async function dragAxis(from,axis,distance,grab=.12){
  const size=await run(()=>{const c=humanoit.stage.camera,o=humanoit.cast.chosen().at(-1).group.getWorldPosition(c.position.clone());return c.position.distanceTo(o)*Math.min(1.9*Math.tan(Math.PI*c.fov/360)/c.zoom,7)*.85/4})
  const at=from.map((v,i)=>v+axis[i]*size*grab*5),to=at.map((v,i)=>v+axis[i]*distance)
  const [x,y]=await screen(at),[x2,y2]=await screen(to)
  await page.mouse.move(x-3,y);await page.mouse.move(x,y);await settle()
  await page.mouse.down();await page.mouse.move((x+x2)/2,(y+y2)/2,{steps:4});await page.mouse.move(x2,y2,{steps:4});await page.mouse.up()
  await settle()
}
const near=(a,b,e=.02)=>Math.abs(a-b)<=e
const chosen=()=>run(()=>humanoit.cast.chosen().map(i=>humanoit.cast.nameOf(i)))
const add=(name,bytes)=>run(async([name,data])=>{
  await humanoit.cast.importFile(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name))
},[name,bytes.toString('base64')])
const patch=(id,values)=>run(([id,values])=>humanoit.cast.edit(()=>Object.assign(humanoit.cast.scene.find(id).a,values)),[id,values])
const undo=()=>run(()=>humanoit.travel(-1)),redo=()=>run(()=>humanoit.travel(1))

await check('setup: load editor',async()=>{
  await page.goto(process.env.HUMANOIT_URL??'http://127.0.0.1:5850/editor.html')
  await page.waitForFunction(()=>window.humanoit&&!humanoit.loading&&document.documentElement.dataset.ready==='true',null,{timeout:60000})
  await workspace('Scene')
  assert.equal(await run(()=>humanoit.tab),'Scene')
})
await check('select: click picks the main character and Properties follow',async()=>{
  assert.deepEqual(await chosen(),[])
  await clickAt([0,1.1,.1])
  assert.equal((await chosen()).length,1)
  assert.equal(await run(()=>humanoit.cast.primary()===humanoit.cast.lead),true)
  assert.match(await page.locator('.inspector').innerText(),/Position X/)
  assert.equal(await run(([x,y])=>document.elementFromPoint(x,y)?.tagName,await screen([.9,.9,0])),'CANVAS','Test point is empty viewport')
  await clickAt([.9,.9,0])
  assert.deepEqual(await chosen(),[],'Empty space clears the selection')
  assert.doesNotMatch(await page.locator('.inspector').innerText(),/Position X/)
})
await check('select: gizmo moves the main character without moving the camera',async()=>{
  await clickAt([0,1.1,.1])
  const camera=await run(()=>humanoit.stage.camera.position.toArray())
  await dragAxis([0,0,0],[1,0,0],.5)
  const [lead]=await entities()
  assert(near(lead.x,.5,.05)&&near(lead.y,0)&&near(lead.z,0),JSON.stringify([lead.x,lead.y,lead.z]))
  assert.deepEqual(await run(()=>humanoit.stage.camera.position.toArray()),camera)
  assert(near(await run(()=>humanoit.stage.figure.group.position.x),lead.x,1e-6))
  assert(near(+await page.getByLabel('Position X').inputValue(),lead.x,.006),'Properties follow the gizmo')
  await undo();assert.equal((await entities())[0].x,0)
  await redo();assert(near((await entities())[0].x,lead.x,1e-6))
})
await check('setup: imports are independent entities with skeletons',async()=>{
  await add('Tube.glb',await tube());await add('Crate.glb',await crate())
  const all=await entities()
  assert.deepEqual(all.map(a=>a.kind),['native','model','prop'])
  assert.equal(new Set(all.map(a=>a.id)).size,3)
  await patch(all[1].id,{x:-1.2,y:0,z:0});await patch(all[2].id,{x:1.7,y:0,z:0})
  await run(()=>humanoit.cast.frame(humanoit.cast.scene.all()));await settle()
  await clickAt([-1.2,.9,.2]);assert.deepEqual(await chosen(),['Tube'])
  const inspector=await page.locator('.inspector').innerText()
  assert.match(inspector,/Bones\s*2/);assert.match(inspector,/Clip/)
  await clickAt([1.7,.25,.3]);assert.deepEqual(await chosen(),['Crate'])
  await clickAt([-1.2,.9,.2],{shift:true});assert.deepEqual((await chosen()).sort(),['Crate','Tube'])
})
await check('edit: gizmo moves, rotates and scales added entities',async()=>{
  await clickAt([-1.2,.9,.2])
  await dragAxis([-1.2,0,0],[0,1,0],.4)
  let a=(await entities())[1];assert(near(a.y,.4,.05)&&near(a.x,-1.2,1e-6),JSON.stringify([a.x,a.y]))
  await undo()
  await page.keyboard.press('s');await dragAxis([-1.2,0,0],[0,1,0],.4)
  a=(await entities())[1];assert(a.height>1.75&&near(a.sx,1,1e-3)&&near(a.sz,1,1e-3),'Characters scale evenly '+a.height+' '+a.sx)
  await undo()
  await clickAt([1.7,.25,.3]);await dragAxis([1.7,0,0],[1,0,0],.3)
  a=(await entities())[2];assert(a.sx>1.05&&near(a.height,.5,1e-3),'Props stretch along one axis '+a.sx+' '+a.height)
  await undo()
  await page.keyboard.press('r')
  assert.equal(await run(()=>humanoit.cast.tool),'rotate')
  await page.keyboard.press('g')
})
await check('edit: multi-selection moves together and locked entities stay',async()=>{
  const before=await entities()
  await clickAt([1.7,.25,.3]);await clickAt([-1.2,.9,.2],{shift:true})
  await dragAxis([(1.7-1.2)/2,0,0],[0,1,0],.3)
  let all=await entities()
  assert(near(all[1].y,.3,.05)&&near(all[2].y,all[1].y,1e-6))
  await undo()
  await patch(before[1].id,{locked:true})
  await dragAxis([1.7,0,0],[0,1,0],.3)
  all=await entities();assert.equal(all[1].y,0);assert(all[2].y>.2)
  await undo();await undo()
})
await check('edit: shortcuts do not fire while typing',async()=>{
  await clickAt([1.7,.25,.3])
  await page.getByLabel('Position X').click();await page.keyboard.press('x');await page.keyboard.press('r')
  assert.equal((await entities()).length,3);assert.equal(await run(()=>humanoit.cast.tool),'translate')
  await page.keyboard.press('Escape')
})
await check('workspaces: all pages keep every character',async()=>{
  const before=await entities()
  for(const name of ['Character','Scene','Animation','Simulation','Play','Export','Scene']){
    await workspace(name);await settle()
    const now=await entities()
    assert.deepEqual(now.map(({id,x,y,z})=>({id,x,y,z})),before.map(({id,x,y,z})=>({id,x,y,z})),name)
    assert(now.every(a=>a.drawn),name+' hides an entity')
    const pages=await page.locator('.library-rail .mode').evaluateAll(l=>l.map(b=>b.dataset.id))
    for(const id of pages)if(id!=='Presets'){
      await openPage(id);await settle()
      assert((await entities()).every(a=>a.drawn),name+' / '+id+' hides an entity')
    }
  }
})
await check('workspaces: character edits do not touch other entities',async()=>{
  await workspace('Character');await openPage('Body')
  const before=await entities()
  await run(()=>humanoit.edit(s=>{s.targets={...s.targets,0:172}},'commit'));await idle()
  const after=await entities()
  assert.deepEqual(after.slice(1),before.slice(1))
  await undo()
})
await check('edit: outliner rename, hide, parent, delete and undo',async()=>{
  await workspace('Scene')
  const row=name=>page.locator('.outliner-row',{hasText:name}).first()
  await row('Crate').click();assert.deepEqual(await chosen(),['Crate'])
  await row('Crate').locator('.outliner-label').dblclick()
  await page.locator('.outliner-name').fill('Box');await page.keyboard.press('Enter')
  assert.equal((await entities())[2].name,'Box')
  await row('Box').getByRole('button',{name:'Hide'}).click();assert.equal((await entities())[2].visible,false)
  await undo()
  await run(()=>{const {scene}=humanoit.cast;humanoit.cast.setParent(scene.items[1],scene.items[0])})
  const at=()=>run(()=>{const v=humanoit.stage.camera.position.clone();humanoit.cast.scene.items[1].group.getWorldPosition(v);return v.toArray()})
  const held=await at();assert(near(held[0],1.7),'Parenting keeps the world position')
  await patch((await entities())[1].id,{x:-2.2})
  assert(near((await at())[0],.7),'A child follows its parent')
  await undo();await undo()
  assert.equal((await entities())[2].parent??null,null)
  await row('Box').click();await page.locator('.outliner').getByRole('button',{name:/Delete/}).click()
  assert.equal((await entities()).length,2)
  await undo();assert.equal((await entities()).length,3)
  await row('Tube').locator('.outliner-arrow').click()
  assert(await row('Skeleton').isVisible())
  await row('Skeleton').getByRole('button',{name:'Show skeleton'}).click();await settle()
  await page.screenshot({path:out+'scene-skeleton.png'})
  await undo()
})
await check('edit: clips and shared playback run',async()=>{
  const id=(await entities())[1].id
  await patch(id,{clip:0})
  const spine=()=>run(()=>{let z;humanoit.cast.scene.items[0].node.traverse(o=>{if(o.name==='Spine')z=o.rotation.z});return z})
  await run(()=>humanoit.cast.seek(.5));assert(near(await spine(),.6))
  await run(()=>humanoit.cast.seek(0));assert(near(await spine(),0))
  await run(()=>humanoit.cast.play());await page.waitForTimeout(500)
  assert(await run(()=>humanoit.cast.scene.time)>.2)
  await run(()=>{humanoit.cast.pause();humanoit.cast.seek(0)})
})
await check('characters: duplicate is an independent editable character',async()=>{
  const name=(await entities())[0].name
  await clickAt([(await entities())[0].x,1.1,.1])
  await run(()=>humanoit.cast.duplicate());await idle()
  let all=await entities();const copy=all.at(-1)
  assert.equal(all.length,4);assert.equal(copy.kind,'native');assert.notEqual(copy.name,name)
  await page.screenshot({path:out+'scene-duplicate.png'})
  const height=()=>run(()=>humanoit.stage.figure.geometry.boundingBox.max.y)
  const original=await height()
  await page.getByRole('button',{name:'Edit this character'}).click();await idle()
  all=await entities()
  assert.equal(all.length,4);assert.equal(all[0].id,copy.id,'The copy is now the live character')
  assert(all.some(a=>a.name===name&&!a.lead),'The first character is still in the scene')
  assert(near(all[0].x,copy.x,1e-6),'It keeps its place')
  await run(()=>humanoit.edit(s=>{s.targets={...s.targets,0:188}},'commit'));await idle()
  const taller=await height()
  const other=(await entities()).find(a=>a.name===name)
  assert(Math.abs(taller-original)>.01,'Edit changed nothing '+original+' '+taller)
  await run(id=>{const c=humanoit.cast;return c.editCharacter(c.scene.find(id))},other.id);await idle()
  assert(near(await height(),original,1e-4),'The first character kept its own body')
  assert.equal((await entities()).length,4)
})
await check('characters: male and female bases join the scene',async()=>{
  await run(()=>humanoit.cast.addCharacter('male'));await idle()
  await run(()=>humanoit.cast.addCharacter('female'));await idle()
  const all=await entities()
  assert.equal(all.length,6);assert.equal(all.filter(a=>a.kind==='native').length,4)
  assert(all.every(a=>a.drawn))
  await run(()=>humanoit.cast.frame(humanoit.cast.scene.all()));await settle()
  await page.screenshot({path:out+'scene-many.png'})
})
await check('characters: scene file round trip',async()=>{
  const before=await entities()
  const size=await run(async()=>{
    const bytes=await new Response(await humanoit.cast.serialize()).arrayBuffer(),old=humanoit.cast.scene
    if(!await humanoit.task('Opening…',()=>humanoit.cast.load(bytes)))throw Error('Scene did not load: '+document.querySelector('.toast').textContent)
    if(humanoit.cast.scene===old||old.items.length)throw Error('The previous scene is still open')
    return bytes.byteLength
  });await idle()
  const after=await entities(),pick=a=>({id:a.id,name:a.name,kind:a.kind,x:+a.x.toFixed(5),height:+a.height.toFixed(4),clip:a.clip,parent:a.parent??null})
  assert.deepEqual(after.map(pick),before.map(pick))
  console.log('     '+before.length+' entities, '+(size/1e6).toFixed(1)+' MB')
  const native=after.find(a=>a.kind==='native'&&!a.lead)
  await run(id=>{const c=humanoit.cast;return c.editCharacter(c.scene.find(id))},native.id);await idle()
  assert.equal((await entities())[0].id,native.id,'A loaded character stays editable')
  assert.equal((await entities()).length,before.length)
})
await check('characters: Play still works beside the scene',async()=>{
  await workspace('Play');await settle()
  await page.screenshot({path:out+'scene-play.png'})
  assert.equal((await entities()).length,6)
  await workspace('Scene');assert((await entities()).every(a=>a.drawn))
})
assert.deepEqual([...new Set(errors)],[],'Page errors')
console.log(failed?failed+' failed':'Scene checks passed')
await page.close()
if(!cdp)await browser.close()
process.exit(failed?1:0)
