import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Matrix4,Quaternion,Vector3} from 'three'
import {headTracker,headChannels} from '../../src/app/live-head.js'

const identity=new Quaternion()
const transform=q=>new Matrix4().compose(new Vector3(4,-5,1),q,new Vector3(2,2,2)).elements
const close=(a,b)=>assert.ok(a.angleTo(b)<1e-5)
const settle=(t,now)=>{for(let n=0;n<12;n++)t.advance(now+n*20,.02,0,true)}

for(const [axis,name] of [['x','nod'],['y','turn'],['z','tilt']]){
  test(name+' relative to an off-center neutral pose',()=>{
    const t=headTracker()
    const start=new Quaternion().setFromEuler(new Euler(.1,.2,-.1))
    const delta=new Quaternion().setFromAxisAngle(new Vector3()[axis==='x'?'setX':axis==='y'?'setY':'setZ'](1),.35)
    t.read(transform(start),0)
    t.read(transform(delta.clone().multiply(start)),1)
    for(let i=0;i<4;i++)settle(t,1)
    close(t.pose,delta)
    t.calibrate()
    close(t.pose,identity)
  })
}
test('lost tracking eases back, invalid data is ignored and disabling is immediate',()=>{
  const t=headTracker()
  t.read(transform(identity),0)
  t.read(new Matrix4().makeRotationY(1.5).elements,5,2,true)
  settle(t,5)
  assert.ok(t.pose.y<0&&t.pose.angleTo(identity)<=1.15)
  t.read(Array(16).fill(NaN),320)
  for(let i=0;i<4;i++)settle(t,350+i*250)
  close(t.pose,identity)
  t.read(new Matrix4().makeRotationX(.3).elements,1500)
  settle(t,1500)
  t.advance(1750,.02,.4,false)
  close(t.pose,identity)
})
test('neck and head compose the full turn without changing other joints',()=>{
  const rig={jointNames:['spine','neck_01','neck_02','head','arm']}
  const turn=new Quaternion().setFromEuler(new Euler(.2,.6,.1))
  const bind=new Quaternion().setFromEuler(new Euler(.1,.2,1.3))
  const model={rotations:new Float32Array(Array(5).fill(bind.toArray()).flat()),poseEuler:new Float64Array(15)}
  model.poseEuler[12]=.4
  const out=new Float64Array(45)
  headChannels(rig,model,turn)(null,null,out)
  const result=bind.clone()
  for(const i of [1,2,3]){
    const k=i*9+3
    result.multiply(new Quaternion().setFromEuler(new Euler(...out.slice(k,k+3),'ZYX')))
  }
  close(result,turn.clone().multiply(bind))
  assert.equal(out[39],.4)
  assert.ok(out.slice(0,9).every(x=>x===0))
})
