import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Vector3} from 'three'
import {beats,defaults,handUp,smokeAt,smokeId,smokeLength,validSmoke} from '../../src/motion/smoking.js'
import {studioClips} from '../../src/motion/studio.js'
import {createCigarette,handPose,lipPose} from '../../src/app/scene-studio/cigarette.js'

test('The hand is at the mouth whenever the cigarette changes places',()=>{
  for(const u of [beats.take,beats.put])assert.ok(handUp(u)>.98,String(u))
  for(let u=0;u<=1;u+=.002){
    const s=smokeAt(0,12,u)
    for(const k of ['drag','puff','hand'])assert.ok(s[k]>=0&&s[k]<=1)
    // Inhaling needs the lips, breathing out needs them free.
    if(s.drag>.01)assert.equal(s.hand,0)
    if(s.puff>.01)assert.equal(s.hand,1)
  }
  assert.equal(smokeAt(0,12,0).hand,0);assert.equal(smokeAt(0,12,1).hand,0)
})
test('He looks left, then right, after the cigarette is back',()=>{
  const clip=studioClips[smokeId]
  assert.equal(clip.length,smokeLength)
  assert.ok(beats.put<beats.away&&beats.away<beats.left[0]&&beats.left[1]<beats.right[0]&&beats.right[1]<1)
})
test('Between the lips it keeps its own rhythm',()=>{
  for(const every of [4,12,40]){
    let drag=0,puff=0
    for(let t=0;t<every;t+=.02){const s=smokeAt(t,every);drag=Math.max(drag,s.drag);puff=Math.max(puff,s.puff);assert.equal(s.hand,0)}
    assert.ok(drag>.95&&puff>.95)
    assert.deepEqual(smokeAt(1,every),smokeAt(1+every,every))
  }
})
test('Damaged smoking settings are refused',()=>{
  assert.ok(validSmoke(null));assert.ok(validSmoke(defaults))
  for(const bad of [undefined,[],{},{...defaults,amount:9},{...defaults,every:NaN},{...defaults,more:1}])assert.ok(!validSmoke(bad))
})
test('The ember brightens on a drag, smoke rises and ash falls off',()=>{
  const c=createCigarette(),lips=new Matrix4().makeTranslation(0,1.6,.1),pose=lipPose(lips)
  const run=(seconds,state)=>{for(let t=0;t<seconds;t+=1/30)c.update(1/30,{pose,lips,state:{drag:0,puff:0,hand:0,tap:false,...state},settings:defaults})}
  run(2,{});const calm=c.heat,wisps=c.smoke
  assert.ok(wisps>20);assert.ok(c.tip.z>.15)
  run(.5,{drag:1});assert.ok(c.heat>calm*2)
  run(1,{puff:1});assert.ok(c.smoke>wisps)
  run(20,{});const ash=c.ash;assert.ok(ash>.004)
  run(.1,{tap:true});assert.ok(c.ash<ash)
  c.dispose()
})
test('Between the fingers it needs a whole hand',()=>{
  const places={index_01:[.02,0,0],index_02:[.02,.04,0],index_03:[.02,.065,0],middle_01:[0,0,0],middle_02:[0,.045,0],middle_03:[0,.07,0],pinky_01:[-.04,0,0]}
  const at=name=>places[name.slice(0,-2)]&&new Vector3(...places[name.slice(0,-2)])
  const m=handPose(at,'r',1)
  assert.ok(m.elements.every(Number.isFinite));assert.ok(m.determinant()>.99)
  assert.equal(handPose(()=>null,'r',1),null)
})
