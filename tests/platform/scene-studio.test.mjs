import test from 'node:test'
import assert from 'node:assert/strict'
import {actor,simulate,anchor,radius} from '../../src/app/scene-studio/simulation.js'
import {cast} from '../../src/app/scene-studio/runtime.js'
import {unpackScene} from '../../src/app/scene-studio/archive.js'
import {videoClip} from '../../src/app/mocap/clip.js'

for(const n of [2,4,8]){
  test(n+' actors recover from overlap and drop without crossing the ground',()=>{
    const actors=Array.from({length:n},(_,i)=>({...actor(String(i),0,0),y:i*.15,height:1.4+i*.09}))
    for(let i=0;i<480;i++)simulate([anchor,...actors])
    for(const [i,a] of actors.entries()){
      assert.equal(a.y,0)
      for(const b of [anchor,...actors.slice(i+1)])assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=radius(a)+radius(b)-1e-5)
    }
  })
}
test('a moving actor transfers momentum, locked and hidden actors stay put',()=>{
  const a=actor('A',0,-1),b=actor('B',0,0),c=actor('C',0,1),d=actor('D',0,-.7)
  c.locked=true;d.visible=false;a.vx=4
  for(let i=0;i<60;i++)simulate([a,b,c,d])
  assert.ok(b.x>0&&b.x<=1-radius(b)-radius(c)+1e-6)
  assert.equal(c.x,1);assert.equal(d.x,-.7)
})
function glb(){
  const floats=new Float32Array([0,0,0,1,0,0,0,2,0,0,1,0,0,0,0,1,0])
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Test',mesh:0}],
    buffers:[{byteLength:floats.byteLength}],bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:8},{buffer:0,byteOffset:44,byteLength:24}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,2,0]},
      {bufferView:1,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]},
      {bufferView:2,componentType:5126,count:2,type:'VEC3'}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    animations:[{samplers:[{input:1,output:2}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}]}
  const json=JSON.stringify(doc),data=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4))
  const words=(...a)=>Buffer.from(new Uint32Array(a).buffer)
  return Uint8Array.from(Buffer.concat([words(0x46546c67,2,28+data.length+floats.byteLength,data.length,0x4e4f534a),data,words(floats.byteLength,0x4e4942),Buffer.from(floats.buffer)])).buffer
}
test('GLB cast shares geometry and keeps animation, materials and scene files independent',async()=>{
  const s=cast(),a=await s.import(glb(),'Original'),b=s.duplicate(a)
  a.a.clip=0;s.seek(.5)
  const mesh=i=>i.node.getObjectByName('Test')
  assert.equal(mesh(a).geometry,mesh(b).geometry)
  assert.notEqual(mesh(a).material,mesh(b).material)
  assert.equal(mesh(a).position.y,.5);assert.equal(mesh(b).position.y,0)
  const data=await s.save().arrayBuffer()
  assert.throws(()=>unpackScene(data.slice(0,-2)))
  const next=cast();await next.restore(data)
  assert.equal(next.assets.length,1);assert.equal(next.items.length,2)
  assert.equal(mesh(next.items[0]).position.y,.5)
  next.remove(next.items[0]);assert.equal(next.assets.length,1)
  next.dispose();s.dispose();assert.deepEqual(s.root.children,[s.lead.group])
})
test('video samples can be scrubbed independently',()=>{
  const clip=videoClip({fps:2,length:1,face:true,body:false,frames:[{scores:{jawOpen:.7}},{scores:{jawOpen:0}}]})
  const sample=clip.sampler({rig:{head:{rawControls:['jawOpen']}}})
  assert.ok(sample(0).raw[0]>.6);assert.equal(sample(.5).raw[0],0);assert.ok(sample(0).raw[0]>.6)
})

import {readTake,writeTake,trimTake} from '../../src/app/mocap/take.js'
test('recordings round-trip without source video or project identifiers',()=>{
  const input={fps:30,length:.1,face:true,body:false,source:'private.mp4',frames:[{scores:{jawOpen:.5}},{},{}]}
  const encoded=writeTake(input)
  assert.ok(!encoded.includes('private'))
  const take=readTake(new TextEncoder().encode(encoded))
  const trimmed=trimTake(take,1,3)
  assert.equal(trimmed.frames.length,2)
  assert.equal(take.frames.length,3)
  assert.throws(()=>trimTake(take,0,4))
  assert.throws(()=>writeTake({...take,frames:[]}))
})

import {plan} from '../../integrations/rgbmocap/runner.mjs'
test('RGB MoCap bridge plans local check, reconstruction and export as distinct arguments',()=>{
  const args=plan('flowhmr','clip with spaces.mp4','run')
  assert.deepEqual(args.map(a=>a[0]),['check','reconstruct','export'])
  assert.equal(args[1][1],'clip with spaces.mp4')
  assert.throws(()=>plan('unverified','video','run'))
})
