import test from 'node:test'
import assert from 'node:assert/strict'
import {manualTongue,facialMapping} from '../../src/app/play-face-map.js'
import {bodyChannels} from '../../src/app/live-body.js'

test('gaze, lip press, roll and close respect side and neutral calibration',()=>{
  const names=['eyeLookRightL','eyeLookLeftR','mouthLipsPressR','mouthUpperLipRollInL','mouthLipsTogetherDR']
  const map=facialMapping(names)
  const base=new Float32Array(5),raw=base.slice()
  const input={eyeLookInLeft:.75,mouthPressRight:1,mouthRollUpper:.25,mouthClose:.5}
  map.apply(raw,base,input,{eyeLookInLeft:.5})
  assert.deepEqual([...raw],[.5,0,1,.25,.5])
  map.apply(raw,base,input,{},1,true)
  assert.deepEqual([...raw],[0,.75,0,.25,.5])
  assert.ok(base.every(x=>x===0))
})

test('manual tongue only affects supported channels in the preview',()=>{
  const values={Out:.5,TipDown:.75,Roll:1}
  const apply=manualTongue(['jawOpen','tongueOut','tongueTipDown'],values)
  assert.deepEqual([...apply(Float32Array.of(.25,.5,0))],[.25,.75,.75])
  values.Out=0
  assert.deepEqual([...apply(Float32Array.of(0,0,0))],[0,0,.75])
})

test('tracked arm bends, ignores missing joints, and relaxes after occlusion',()=>{
  const rig={jointNames:['upperarm_l','lowerarm_l','hand_l'],parents:[-1,0,1]}
  const model={joints:[0,0,0,1,0,0,2,0,0],rotations:Array(3).fill([0,0,0,1]).flat()}
  const points=[]
  for(const [i,x,y] of [[11,0,0],[13,0,-1],[15,1,-1]])points[i]={x,y,z:0,visibility:1}
  const state={points,time:0,swap:false}
  const pose=bodyChannels(rig,model,state),out=new Float64Array(27)
  for(let t=0;t<320;t+=16)pose(out.fill(0),t)
  assert.ok(Math.abs(out[5]-Math.PI/2)<.03)
  assert.ok(Math.abs(out[14]+Math.PI/2)<.05)
  points[13].x=NaN
  for(let t=320;t<1500;t+=16)pose(out.fill(0),t)
  assert.ok(out.every(x=>Number.isFinite(x)&&Math.abs(x)<.001))
})

test('tracked joints take over from a playing motion and give it back when they are lost',()=>{
  const rig={jointNames:['upperarm_l','lowerarm_l','hand_l'],parents:[-1,0,1]}
  const model={joints:[0,0,0,1,0,0,2,0,0],rotations:Array(3).fill([0,0,0,1]).flat()}
  const points=[]
  for(const [i,x,y] of [[11,0,0],[13,0,-1],[15,1,-1]])points[i]={x,y,z:0,visibility:1}
  const state={points,time:0,swap:false},pose=bodyChannels(rig,model,state),out=new Float64Array(27)
  // The motion holds the upper arm at .3 and the hand at .2, and moves the root.
  const motion=()=>{out.fill(0);out[0]=.5;out[5]=.3;out[23]=.2;return out}
  for(let t=0;t<330;t+=16)pose.over(motion(),t)
  assert.ok(out[5]>1.35,'follows the camera '+out[5]);assert.ok(Math.abs(out[23]-.2)<1e-6,'an unseen hand keeps the motion');assert.equal(out[0],.5)
  state.blend=0;pose.over(motion(),336);assert.ok(Math.abs(out[5]-.3)<1e-6,'strength zero is the motion')
  state.blend=1;points[13].x=NaN
  for(let t=352;t<3000;t+=16)pose.over(motion(),t)
  assert.ok(Math.abs(out[5]-.3)<.01,'back to the motion '+out[5])
})
