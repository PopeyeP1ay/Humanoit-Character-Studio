import test from 'node:test'
import assert from 'node:assert/strict'
import {mixAt,mixJoint,sequenceClip,validSteps} from '../../src/motion/sequence.js'

// A motion that only turns one joint by a fixed amount and moves it along.
const still=(length,turn,x)=>({length,external:true,body:true,face:true,bind:()=>(time,out)=>{out[3]=turn;out[0]=x+time*0},sampler:()=>()=>({raw:[turn]})})
const clips=[still(1,0,0),still(2,1,2)],steps=[{clip:clips[0],at:0,blend:.4},{clip:clips[1],at:3,blend:1}]
const rig={jointNames:['pelvis'],head:{rawControls:['a']}}
test('a sequence plays its motions in order and changes smoothly',()=>{
  const clip=sequenceClip(steps),play=clip.bind(rig,{}),face=clip.sampler({rig}),at=t=>{const out=new Float64Array(9);play(t,out);return out[3]}
  assert.equal(clip.length,5)
  assert.equal(at(1.5),0);assert.ok(Math.abs(at(3.5)-.5)<1e-6);assert.ok(Math.abs(at(4.3)-1)<1e-6);assert.ok(Math.abs(face(3.5).raw[0]-.5)<1e-6)
  let before=at(0),most=0
  for(let t=0;t<=10;t+=1/60){const now=at(t%5);most=Math.max(most,Math.abs(now-before));before=now}
  assert.ok(most<.08,'no jump, also where it starts again: '+most)
})
test('each motion keeps its own time while the next one takes over',()=>{
  const {from,to,t}=mixAt(steps,5,3.25)
  assert.deepEqual([from[0],to[0]],[0,1]);assert.ok(Math.abs(from[1]-.25)<1e-9&&Math.abs(to[1]-.25)<1e-9&&t>0&&t<.5)
})
test('turns are mixed the short way',()=>{
  const a=new Float64Array(9),b=new Float64Array(9),out=new Float64Array(9);a[5]=3;b[5]=-3
  mixJoint(a,b,.5,out,0);assert.ok(Math.abs(Math.abs(out[5])-Math.PI)<1e-6)
})
test('only sound sequences are read from a file',()=>{
  assert.ok(validSteps([]));assert.ok(validSteps([{play:'Walk',at:1,blend:.4},{play:'Run',at:3,blend:0}]))
  for(const bad of [null,[{play:'Walk',at:2,blend:.4},{play:'Run',at:1,blend:0}],[{play:'../x',at:1,blend:0}],[{play:'Walk',at:1,blend:9}]])assert.ok(!validSteps(bad))
})
