import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Quaternion,Vector3} from 'three'
import {landmarkSolver} from '../../src/motion/landmarks.js'
import {DETECTED,FILLED,MISSING,dropReversals,dropStrays,heights,keyed,performer,solveFace,solveTake} from '../../src/app/mocap/performance.js'
import {calibrate,liftPose} from '../../src/app/mocap/lift.js'
import {bodyTracker,boxOf,choosePerson,cropFor,estimated,gapOf,instantRow,unmirror} from '../../src/app/mocap/instant.js'
import {cells,limbFigure,meshFigure,partsOf} from '../../src/app/mocap/figure.js'
import {readTake,trimTake,writeTake} from '../../src/app/mocap/take.js'

// A plain synthetic skeleton, facing +z, with arms down.
const table=[['root',-1,[0,0,0]],['pelvis',0,[0,.9,0]],['spine_01',1,[0,1,0]],['spine_05',2,[0,1.3,0]],['neck_01',3,[0,1.45,0]],['head',4,[0,1.55,0]],
  ...['l','r'].flatMap(s=>{const k=s==='l'?1:-1,o=s==='l'?6:13;return [
    ['upperarm_'+s,3,[.18*k,1.38,0]],['lowerarm_'+s,o,[.2*k,1.1,0]],['hand_'+s,o+1,[.21*k,.85,.03]],
    ['thigh_'+s,1,[.1*k,.88,0]],['calf_'+s,o+3,[.1*k,.48,.01]],['foot_'+s,o+4,[.1*k,.08,0]],['ball_'+s,o+5,[.1*k,.02,.14]]]}),
  ...['l','r'].flatMap(s=>{const k=s==='l'?1:-1,o=s==='l'?8:15;return [['middle_01_'+s,o,[.21*k,.76,.04]],['index_01_'+s,o,[.21*k,.76,.07]],['pinky_01_'+s,o,[.21*k,.77,.01]]]})]
const rig={jointNames:table.map(r=>r[0]),parents:table.map(r=>r[1])}
const rest={joints:table.flatMap(r=>r[2]),rotations:table.flatMap(()=>[0,0,0,1])}
const id=n=>rig.jointNames.indexOf(n)
// Build landmarks from joint places, the way the tracker reports them.
function landmarks(at){
  const points=Array.from({length:33},()=>({x:0,y:0,z:0,visibility:1}))
  const put=(i,p)=>{points[i]={x:p.x,y:-p.y,z:-p.z,visibility:1}}
  for(const [s,k] of [['l',0],['r',1]]){
    for(const [i,n] of [[11,'upperarm_'],[13,'lowerarm_'],[15,'hand_'],[23,'thigh_'],[25,'calf_'],[27,'foot_']])put(i+k,at(n+s))
    const foot=at('foot_'+s),ball=at('ball_'+s)
    put(29+k,new Vector3(foot.x,foot.y-.02,foot.z-.04));put(31+k,ball)
    for(const i of [17,19,21])put(i+k,at('hand_'+s).add(new Vector3(0,-.08,.02)))
  }
  for(let i=0;i<11;i++)put(i,at('head').add(new Vector3(i%2?.03:-.03,.1,.1)))
  return points
}
function posed(turns,move=new Vector3()){
  const q=[],p=[]
  for(let i=0;i<table.length;i++){
    const up=table[i][1],own=new Quaternion().setFromEuler(new Euler(...(turns[table[i][0]]??[0,0,0])))
    const here=new Vector3(...table[i][2])
    q[i]=up<0?own:q[up].clone().multiply(own)
    p[i]=up<0?here:here.sub(new Vector3(...table[up][2])).applyQuaternion(q[up]).add(p[up])
  }
  return {q,at:n=>p[id(n)].clone().add(move)}
}
const picture=points=>points.map(p=>({x:.5+p.x*.3,y:.5+p.y*.3,visibility:p.visibility}))

test('turning around turns the hips, not just the limbs',()=>{
  const pose=posed({pelvis:[0,1.2,0]}),out=landmarkSolver(rig,rest)({points:landmarks(pose.at)})
  assert.ok(out.get('pelvis').angleTo(pose.q[id('pelvis')])<.05)
  assert.ok(out.get('thigh_l').angleTo(pose.q[id('thigh_l')])<.1)
})
test('a bent knee and elbow keep the roll of the bones around them',()=>{
  const pose=posed({thigh_l:[-1.2,0,0],calf_l:[1.4,0,0],upperarm_r:[-.8,.6,0],lowerarm_r:[-1.2,0,0]})
  const out=landmarkSolver(rig,rest)({points:landmarks(pose.at)})
  for(const n of ['thigh_l','calf_l','upperarm_r','lowerarm_r'])assert.ok(out.get(n).angleTo(pose.q[id(n)])<.12,n)
})
test('mirroring swaps the sides',()=>{
  const pose=posed({upperarm_l:[0,0,1.2]}),out=landmarkSolver(rig,rest)({points:landmarks(pose.at)},{swap:true})
  const down=new Vector3(0,-1,0).applyQuaternion(out.get('upperarm_r'))
  assert.ok(down.x<-.8);assert.ok(new Vector3(0,-1,0).applyQuaternion(out.get('upperarm_l')).y<-.9)
})
test('unseen joints are left out instead of guessed',()=>{
  const points=landmarks(posed({}).at);points[13].visibility=.1
  const out=landmarkSolver(rig,rest)({points})
  assert.ok(!out.has('upperarm_l')&&!out.has('lowerarm_l')&&out.has('upperarm_r'))
  assert.ok(![...out.keys()].some(n=>/^index|^thumb/.test(n)))
})
test('hands read inside out are ignored',()=>{
  const row={points:landmarks(posed({}).at),hands:{l:{score:.99,trusted:false,points:Array.from({length:21},(_,i)=>({x:i*.01,y:i%4*.02,z:i%3*.01}))}}}
  const read=landmarkSolver(rig,rest)({...row,hands:{l:{...row.hands.l,trusted:true}}})
  const plain=landmarkSolver(rig,rest)({points:row.points}),out=landmarkSolver(rig,rest)(row)
  assert.ok(out.get('hand_l').angleTo(plain.get('hand_l'))<1e-6);assert.ok(read.get('hand_l').angleTo(plain.get('hand_l'))>.2)
})
const clipOf=(poses,extra={})=>{
  const frames=poses.map(p=>{if(!p)return {};const points=landmarks(p.at);return {points,image:picture(points)}})
  return {fps:30,length:frames.length/30,aspect:1,body:true,face:false,hands:false,frames,...extra}
}
test('short gaps are bridged and long ones are marked missing',()=>{
  const take=clipOf(Array.from({length:120},(_,i)=>i>=10&&i<16||i>=50&&i<110?null:posed({})))
  const state=solveTake(take,rig,rest).states.get('upperarm_l')
  assert.equal(state[5],DETECTED);assert.equal(state[12],FILLED);assert.equal(state[80],MISSING)
})
test('crouching sinks, jumping rises and standing feet stay put',()=>{
  const crouch=a=>posed({thigh_l:[-a,0,0],thigh_r:[-a,0,0],calf_l:[2*a,0,0],calf_r:[2*a,0,0],foot_l:[-a,0,0],foot_r:[-a,0,0]})
  const drop=a=>.8*(1-Math.cos(a)),n=90
  const take=clipOf(Array.from({length:n},(_,i)=>{const a=.9*Math.max(0,Math.sin(Math.PI*(i-20)/50))*(i>20&&i<70);const p=crouch(a);return {at:name=>p.at(name).add(new Vector3(0,-drop(a),0))}}))
  const solved=solveTake(take,rig,rest)
  assert.ok(Math.abs(solved.root[45].y+drop(.9))<.07,'crouch '+solved.root[45].y)
  assert.ok(Math.abs(solved.root[5].y)<.02);assert.equal(solved.contact.l[45],1)
  const jump=clipOf(Array.from({length:n},(_,i)=>{const p=posed({}),up=i>30&&i<50?.35*Math.sin(Math.PI*(i-30)/20):0;return {at:name=>p.at(name).add(new Vector3(0,up,0))}}))
  const air=solveTake(jump,rig,rest)
  assert.ok(Math.abs(air.root[40].y-.35)<.08,'jump '+air.root[40].y);assert.equal(air.contact.l[40],0)
})
test('tracks can be left out and corrections add on top',()=>{
  const take=clipOf(Array.from({length:30},()=>posed({upperarm_l:[0,0,1]})))
  const off=solveTake(take,rig,rest,{tracks:{legs:false}})
  assert.ok(!off.names.includes('thigh_l')&&off.names.includes('upperarm_l'));assert.ok(off.root.every(p=>p.length()===0))
  const apply=performer(solveTake(take,rig,rest),rig,rest),a=new Float64Array(table.length*9),b=a.slice()
  apply(.5,a);apply(.5,b,{upperarm_l:[{time:0,value:[0,0,20]}]})
  const z=d=>new Quaternion().setFromEuler(new Euler(...d.subarray(9*id('upperarm_l')+3,9*id('upperarm_l')+6),'ZYX'))
  assert.ok(Math.abs(z(a).angleTo(z(b))-20*Math.PI/180)<.01)
  assert.deepEqual(keyed([{time:0,value:[0,0,0]},{time:1,value:[2,0,0]}],.5),[1,0,0])
})
test('a lost face relaxes and a blink survives smoothing',()=>{
  const frames=Array.from({length:60},(_,i)=>i>=30?{}:{scores:{eyeBlinkLeft:i>=10&&i<13?1:0,jawOpen:.6}})
  const face=solveFace({fps:30,frames})
  assert.ok(face.at(11/30).eyeBlinkLeft>.7);assert.ok(face.at(1.9).jawOpen<.01)
})
test('depth repair straightens a limb that looks full length',()=>{
  const at=posed({upperarm_l:[0,0,1.5]}).at,points=landmarks(at),image=picture(points)
  // The tracker claims the raised arm points at the camera.
  points[13].z-=.4
  const out=liftPose({points,image},1,calibrate([{points,image}],1))
  const dz=(out[13].z-out[11].z)/Math.hypot(out[13].x-out[11].x,out[13].y-out[11].y,out[13].z-out[11].z)
  assert.ok(Math.abs(dz)<.45,'depth '+dz)
})
test('version 2 recordings keep hands, corrections and settings',()=>{
  const hand={score:.9,trusted:true,label:'Left',points:Array.from({length:21},()=>({x:0,y:0,z:0})),image:Array.from({length:21},()=>({x:.5,y:.5,z:0}))}
  const row=()=>({...clipOf([posed({})]).frames[0],hands:{l:hand},scores:{jawOpen:.5},matrix:[1],faceImage:[{x:1}]})
  const take={...clipOf([posed({})]),length:.1,frames:[row(),row(),row()],hands:true,face:true,settings:{smoothing:.2,tracks:{hands:false}},fixes:{head:[{time:0,value:[5,0,0]},{time:.08,value:[0,0,0]}]},file:'C:/private.mp4'}
  const text=writeTake(take);assert.ok(!/private|faceImage/.test(text))
  const back=readTake(new TextEncoder().encode(text))
  assert.equal(back.settings.smoothing,.2);assert.equal(back.frames[1].hands.l.points.length,21);assert.equal(back.fixes.head.length,2)
  const cut=trimTake(back,1,3);assert.equal(cut.fixes.head.length,1);assert.equal(cut.frames.length,2)
  assert.throws(()=>readTake(new TextEncoder().encode(text.replace('"smoothing":0.2','"smoothing":9'))))
})

import {Bone,BufferGeometry,Group,Mesh,AnimationMixer,LoadingManager} from 'three'
import {matchBones,modelRig,performanceClip,takeBVH} from '../../src/app/mocap/characters.js'
import {encode,peaks} from '../../src/app/mocap/sound.js'
// The same body under other names, in centimetres, facing backward, with every
// bone's own axes turned.
function foreign(rename,twist=new Quaternion().setFromEuler(new Euler(.4,1.1,-.7))){
  const root=new Group(),bones=[],world=[]
  const flip=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.PI)
  table.forEach(([name,up,p],i)=>{
    const b=bones[i]=new Bone();b.name=rename(name)
    world[i]={p:new Vector3(...p).multiplyScalar(100).applyQuaternion(flip),q:flip.clone().multiply(twist)}
    if(up<0){b.position.copy(world[i].p);b.quaternion.copy(world[i].q);root.add(b);return}
    const inverse=world[up].q.clone().invert()
    b.position.copy(world[i].p).sub(world[up].p).applyQuaternion(inverse);b.quaternion.copy(inverse).multiply(world[i].q);bones[up].add(b)
  })
  return {root,bones,flip}
}
const mixamo={root:'Armature',pelvis:'mixamorigHips',spine_01:'mixamorigSpine',spine_05:'mixamorigSpine2',neck_01:'mixamorigNeck',head:'mixamorigHead'}
const parts={upperarm:'Arm',lowerarm:'ForeArm',hand:'Hand',thigh:'UpLeg',calf:'Leg',foot:'Foot',ball:'ToeBase',middle_01:'HandMiddle1',index_01:'HandIndex1',pinky_01:'HandPinky1'}
const mixamoName=n=>mixamo[n]??'mixamorig'+(n.endsWith('_l')?'Left':'Right')+parts[n.slice(0,-2)]
test('common bone names are recognized',()=>{
  const map=matchBones(table.map(r=>mixamoName(r[0])))
  for(const [name] of table)if(name!=='root'&&name!=='spine_05')assert.equal(map.get(mixamoName(name)),name)
  const vrm=matchBones(['J_Bip_C_Hips','J_Bip_L_UpperArm','J_Bip_R_LowerLeg','J_Bip_L_Hand'])
  assert.deepEqual([...vrm.values()],['pelvis','upperarm_l','calf_r','hand_l'])
  assert.deepEqual([...matchBones(['Bip01_L_Thigh','Bip01_R_Forearm']).values()],['thigh_l','lowerarm_r'])
})
test('a foreign skeleton performs the same motion at its own scale and facing',()=>{
  const pose=posed({pelvis:[0,.5,0],upperarm_l:[0,0,1.2],lowerarm_l:[-.9,0,0],thigh_r:[-.7,0,0],calf_r:[.9,0,0]})
  const take=clipOf(Array.from({length:30},()=>pose)),{root,flip}=foreign(mixamoName)
  const own=solveTake(take,rig,rest),{clip,report}=performanceClip(take,root)
  assert.equal(report.missing.length,0)
  const mixer=new AnimationMixer(root);mixer.clipAction(clip).play();mixer.setTime(.5);root.updateMatrixWorld(true)
  // Compare bone directions with the native character's, turned to its facing.
  const at=n=>root.getObjectByName(mixamoName(n)).getWorldPosition(new Vector3())
  const world=new Map(),turnOf=n=>{let q=new Quaternion(),i=id(n);const list=[];while(i>=0){list.unshift(i);i=table[i][1]}for(const k of list)if(own.turns.has(table[k][0]))q=q.multiply(own.turns.get(table[k][0])[15]);return q}
  for(const [a,b] of [['upperarm_l','lowerarm_l'],['lowerarm_l','hand_l'],['thigh_r','calf_r'],['calf_r','foot_r']]){
    const native=new Vector3(...table[id(b)][2]).sub(new Vector3(...table[id(a)][2])).applyQuaternion(turnOf(a)).applyQuaternion(flip)
    assert.ok(at(b).sub(at(a)).angleTo(native)<.06,a+' '+at(b).sub(at(a)).angleTo(native))
  }
  const foot=Math.min(at('ball_l').y,at('ball_r').y);assert.ok(foot>-6&&foot<12,'feet at '+foot+' cm')
})
test('expressions drive ARKit targets and report the rest',()=>{
  const {root}=foreign(mixamoName),mesh=new Mesh(new BufferGeometry());mesh.geometry.morphAttributes.position=[0,1];mesh.name='Face';mesh.morphTargetDictionary={jawOpen:0,eyeBlink_L:1};mesh.morphTargetInfluences=[0,0];root.add(mesh)
  const take={...clipOf(Array.from({length:30},()=>posed({}))),face:true};take.frames.forEach(r=>{r.scores={jawOpen:.6,eyeBlinkLeft:.4,tongueOut:.2}})
  const {clip,report}=performanceClip(take,root);assert.deepEqual(report.unsupported,['tongueOut']);assert.equal(report.face,2)
  const mixer=new AnimationMixer(root);mixer.clipAction(clip).play();mixer.setTime(.5)
  assert.ok(Math.abs(mesh.morphTargetInfluences[0]-.6)<.01&&Math.abs(mesh.morphTargetInfluences[1]-.4)<.01)
})
test('exported BVH plays back as the same motion',async()=>{
  const pose=posed({upperarm_l:[0,0,1.2],thigh_r:[-.7,0,0],calf_r:[.9,0,0]}),take=clipOf(Array.from({length:30},()=>pose))
  const text=takeBVH(take,rig,rest),{BVHLoader}=await import('three/addons/loaders/BVHLoader.js'),{skeleton,clip}=new BVHLoader(new LoadingManager()).parse(text)
  const root=skeleton.bones[0],mixer=new AnimationMixer(root);mixer.clipAction(clip).play();mixer.setTime(.5);root.updateMatrixWorld(true)
  const at=n=>root.getObjectByName(n).getWorldPosition(new Vector3()),solved=solveTake(take,rig,rest)
  const arm=new Vector3(...table[id('lowerarm_l')][2]).sub(new Vector3(...table[id('upperarm_l')][2])).applyQuaternion(solved.turns.get('pelvis')[15].clone().multiply(solved.turns.get('spine_01')[15]).multiply(solved.turns.get('spine_05')[15]).multiply(solved.turns.get('upperarm_l')[15]))
  assert.ok(at('lowerarm_l').sub(at('upperarm_l')).angleTo(arm)<.02)
})
test('sound keeps its length and level',()=>{
  const bytes=encode(Float32Array.from({length:24000},(_,i)=>i<12000?.5:0)),wave=peaks({wav:Buffer.from(bytes).toString('base64')},10)
  assert.ok(Math.abs(wave.length-1)<1e-6&&Math.abs(wave.values[1]-.5)<.01&&wave.values[8]===0)
})
import {bodyChannels} from '../../src/app/live-body.js'
test('a live turn moves body and head together once',()=>{
  const pose=posed({pelvis:[0,.8,0]}),points=landmarks(pose.at),turn=new Quaternion().setFromEuler(new Euler(0,.8,0))
  const live=bodyChannels(rig,rest.joints?{...rest}:rest,{points,time:0,swap:false,head:turn.toArray()}),out=new Float64Array(table.length*9)
  for(let t=0;t<330;t+=16)live(out.fill(0),t)
  const world=['pelvis','spine_01','spine_05','neck_01','head'].reduce((q,n)=>q.multiply(new Quaternion().setFromEuler(new Euler(...out.subarray(9*id(n)+3,9*id(n)+6),'ZYX'))),new Quaternion())
  assert.ok(world.angleTo(turn)<.06,'off by '+world.angleTo(turn))
})
// The picture of someone the camera closes in on: larger, and lower each frame.
const nearer=(row,k)=>({...row,image:row.points.map(p=>({x:.5+p.x*.4*(1+k*3),y:.12+(p.y+1.65)*.45*(1+k*3),visibility:p.visibility}))})
test('walking up to the camera is not a crouch, a jump or a fall',()=>{
  const take=clipOf(Array.from({length:90},(_,i)=>{const s=.4*Math.sin(i*.2)*(i<40?1:0);return posed({thigh_l:[-s,0,0],thigh_r:[s,0,0]})}))
  take.frames=take.frames.map((r,i)=>nearer(r,Math.min(1,i/70)))
  assert.ok(take.frames[89].image[27].y>1.5&&take.frames[0].image[27].y<1)
  const solved=solveTake(take,rig,rest),low=Math.min(...solved.root.map(p=>p.y)),high=Math.max(...solved.root.map(p=>p.y))
  assert.ok(low>-.09,'sank '+low);assert.ok(high<.03,'rose '+high)
  assert.equal(solved.states.get('calf_l')[89],MISSING)
  const thigh=new Vector3(0,-1,0).applyQuaternion(solved.turns.get('pelvis')[89].clone().multiply(solved.turns.get('thigh_l')[89]))
  assert.ok(thigh.y<-.97,'stands upright')
})
test('hips below the picture keep facing with the shoulders',()=>{
  const take=clipOf(Array.from({length:80},()=>posed({pelvis:[0,.7,0]})))
  for(const row of take.frames.slice(30))for(const i of [23,24,25,26,27,28,29,30,31,32]){row.image[i].y=1.6}
  const solved=solveTake(take,rig,rest)
  const world=['pelvis','spine_01','spine_05'].reduce((q,n)=>q.multiply(solved.turns.get(n)[79]),new Quaternion())
  assert.ok(Math.abs(world.angleTo(new Quaternion())-.7)<.08,'turned '+world.angleTo(new Quaternion()))
  assert.notEqual(solved.states.get('pelvis')[79],DETECTED)
})
test('a front read as a back for a moment is dropped, a real spin is kept',()=>{
  const turned=(from,to)=>dropReversals(clipOf(Array.from({length:60},(_,i)=>posed({pelvis:[0,i>=from&&i<to?Math.PI:0,0]}))).frames,30).filter(r=>!r.points).length
  assert.equal(turned(20,23),3);assert.equal(turned(20,34),0)
})

// A synthetic performer. `turn` is their heading.
function sighting(turn=0,{shift=0,down=0}={}){
  const points=landmarks(posed({pelvis:[0,turn,0]}).at)
  return {points,image:points.map(p=>({x:.5+.3*p.x+shift,y:.95+.45*p.y+down,visibility:.9}))}
}
// A stand-in for the body model over a 100 x 100 picture. It reads a person who
// is there. Anywhere else it imagines one in the middle of its view, as the
// real model does.
function reader(who,log=[]){
  const near=(p,b)=>{const x=100*(p.image[23].x+p.image[24].x)/2,y=100*p.image[23].y;return x>b.x&&x<b.x+b.w&&y>b.y&&y<b.y+b.h}
  return async (box,mirrored)=>{
    log.push(mirrored)
    const person=who();let row=person&&near(person,box)?person:null
    if(!row){const g=sighting(0),s=Math.max(box.w,box.h)/100;row={points:g.points,image:g.image.map(p=>({x:(box.x+box.w/2)/100+(p.x-.5)*s*.6,y:(box.y+box.h/2)/100+(p.y-.55)*s*.6,visibility:.9}))}}
    return mirrored?unmirror(row):row
  }
}
const heading=p=>Math.atan2(p[11].z-p[12].z,p[11].x-p[12].x)
test('a mirrored reading turned back is the same reading',()=>{
  const row=sighting(.3),again=unmirror(unmirror(row))
  row.points.forEach((p,i)=>assert.ok(Math.abs(p.x-again.points[i].x)<1e-12))
  assert.equal(gapOf(row,again,1),0)
  assert.ok(gapOf(row,sighting(.3,{shift:.2}),1)>.1)
  assert.equal(gapOf({...row,image:row.image.map(p=>({...p,y:1.4}))},row,1),null)
})
test('RGB MoCap finds and follows a person alone and invents none',async()=>{
  let person=null
  const log=[],tracker=bodyTracker(reader(()=>person,log),100,100)
  for(let i=0;i<12;i++)assert.equal(await tracker.next(),null)
  assert.equal(tracker.found,false)
  let seen=0
  for(let i=0;i<12;i++){person=sighting(.2+.02*i,{shift:.01*i});const row=await tracker.next();if(row){seen++;assert.equal(row.metric,true);assert.equal(row.hands,undefined);assert.ok(Math.abs(row.image[0].x-person.image[0].x)<.001)}}
  assert.ok(seen>=8,'seen '+seen);assert.ok(tracker.found)
  // They leave. The tracker must let go instead of inventing somebody.
  person=null
  const after=[];for(let i=0;i<8;i++)after.push(await tracker.next())
  assert.ok(after.every(r=>!r));assert.equal(tracker.found,false)
})
test('a clicked person is followed, and nobody else is taken instead',async()=>{
  // Two people. The reader answers with whoever is nearest to the middle of the view.
  const place=(row,dx)=>({points:row.points,image:row.image.map(p=>({...p,x:.5+(p.x-.5)*.4+dx,y:.5+(p.y-.5)*.4}))})
  let people=[place(sighting(.1),-.27),place(sighting(.1),.27)]
  const middle=p=>{const x=p.image.map(q=>q.x);return 200*(Math.min(...x)+Math.max(...x))}
  const read=async(box,mirrored)=>{
    const c=box.x+box.w/2,p=[...people].sort((a,b)=>Math.abs(middle(a)-c)-Math.abs(middle(b)-c))[0]
    return p?mirrored?unmirror(p):p:null
  }
  for(const [x,side] of [[.23,0],[.77,1]]){
    const both=people,tracker=bodyTracker(read,400,400,{target:{x,y:.5}})
    let row;for(let i=0;i<4;i++)row=await tracker.next()??row
    assert.ok(row,'found '+side);assert.ok(Math.abs(row.image[0].x-people[side].image[0].x)<.01)
    // The chosen one leaves. The other must not be taken.
    people=[both[1-side]]
    let others=0;for(let i=0;i<20;i++)if(await tracker.next())others++
    assert.equal(others,0);people=both
  }
  const nobody=bodyTracker(read,400,400,{target:{x:.5,y:.02}})
  assert.equal(await nobody.next(),null)
})
test('body colors show the part nearest to the camera',()=>{
  const joints=new Float32Array(210),put=(i,...p)=>joints.set(p,3*i)
  for(const [k,s,wrist,hand,toe] of [[0,1,62,49,15],[1,-1,41,28,18]]){
    put(5+k,.18*s,-1.4,0);put(7+k,.36*s,-1.2,0);put(wrist,.5*s,-1,0);put(hand,.56*s,-.9,0)
    put(9+k,.08*s,-.9,0);put(11+k,.13*s,-.5,0);put(13+k,.18*s,-.08,0);put(toe,.2*s,-.02,-.15)
  }
  const spots=[[0,-1.65,0],[0,-1.2,.05],[.27,-1.3,0],[-.43,-1.1,0],[.1,-.7,0],[-.15,-.3,0]]
  const labels=partsOf(Float32Array.from(spots.flat()),joints)
  assert.deepEqual([...labels],[1,2,3,7,9,13])
  // Two corners on one spot of the picture: the nearer one shows.
  const view=z=>meshFigure({vertices:Float32Array.from([0,0,0,0,0,z]),labels:Uint8Array.from([2,4]),camera:[0,0,3],focal:100},{x:0,y:0,w:100,h:100},100,100)
  const at=f=>f.area[cells*cells/2+cells/2]
  assert.equal(at(view(-1)),4);assert.equal(at(view(1)),2)
  assert.ok(view(1).area[0]===0)
  // Points marked further right in the picture take the mesh with them.
  const flat=new Float32Array(140);for(let i=0;i<15;i++){const z=joints[3*i+2]+3;flat[2*i]=2*(50+100*joints[3*i]/z+10)/100-1;flat[2*i+1]=2*(50+100*joints[3*i+1]/z)/100-1}
  const moved=meshFigure({vertices:new Float32Array(3),labels:Uint8Array.of(5),camera:[0,0,3],focal:100,joints,flat},{x:0,y:0,w:100,h:100},100,100)
  assert.equal(moved.area[cells*cells/2+Math.floor(.6*cells)],5);assert.equal(at(moved),0)
})
test('MediaPipe landmarks give an outline too, and hidden ones give none',()=>{
  const row=sighting(),figure=limbFigure(row.image,1)
  assert.ok(new Set(figure.area).size>8);assert.ok(figure.area.some(v=>v===0))
  assert.equal(limbFigure(row.image.map(p=>({...p,visibility:0})),1),null)
})
test('out of several people MediaPipe keeps the clicked one',()=>{
  const at=x=>({image:[{x:x-.05,y:.2},{x:x+.05,y:.8}],points:[]}),a=at(.3),b=at(.7)
  assert.equal(choosePerson([a,b],{x:.7,y:.5},null,1),b)
  assert.equal(choosePerson([a,b],{x:.7,y:.5},at(.33).image,1),a)
  assert.equal(choosePerson([a],{x:.7,y:.5},b.image,1),null)
  assert.equal(choosePerson(undefined,{x:.7,y:.5},null,1),null)
})
test('a sudden about-face waits until it lasts',async()=>{
  let person=sighting(0)
  const tracker=bodyTracker(reader(()=>person),100,100)
  for(let i=0;i<5;i++)await tracker.next()
  person=sighting(Math.PI);assert.equal(await tracker.next(),null)
  person=sighting(0);assert.ok(await tracker.next())
  person=sighting(Math.PI);let row;for(let i=0;i<5;i++)row=await tracker.next()
  assert.ok(row&&Math.abs(heading(row.points)-heading(person.points))<.01)
})
test('covered legs follow the estimate and are marked, legs out of a close-up are not',()=>{
  const row={metric:true,...sighting(0,{down:-.05})};row.points[27]={...row.points[27],visibility:.1}
  const {row:whole,names}=estimated(row)
  assert.ok(whole.points[27].visibility>=.6);assert.ok(names.has('calf_l'));assert.ok(!names.has('calf_r'))
  assert.equal(estimated({...row,metric:false}),null)
  assert.equal(estimated({...row,image:row.image.map((p,i)=>i>22?{...p,y:1.3}:p)}),null)
})
test('live reads most pictures only once',async()=>{
  const log=[],tracker=bodyTracker(reader(()=>sighting(.1),log),100,100,{sweep:1,every:6})
  while(!tracker.found)await tracker.next()
  log.length=0
  for(let i=0;i<12;i++)assert.ok(await tracker.next())
  assert.equal(log.length,14)
})
test('the body model reads its own picture back',()=>{
  const W=640,H=480,box=boxOf(sighting().image,W,H),crop=cropFor(box,W,H),focal=1.05*Math.hypot(W,H)
  assert.ok(crop.w>=1.19*Math.max(box.w,box.h));assert.equal(boxOf([{x:.5,y:.5}],W,H),null)
  const joints=new Float32Array(210),flat=new Float32Array(140),camera=[.1,-.2,4]
  for(let i=0;i<70;i++){
    const p=[Math.sin(i)*.4,Math.cos(i*2)*.8,Math.sin(i*3)*.2];joints.set(p,3*i)
    const z=p[2]+camera[2],x=W/2+focal*(p[0]+camera[0])/z,y=H/2+focal*(p[1]+camera[1])/z
    flat[2*i]=2*(x-crop.x)/crop.w-1;flat[2*i+1]=2*(y-crop.y)/crop.h-1
  }
  const row=instantRow({joints,flat,camera},crop,W,H)
  assert.equal(row.points.length,33);assert.ok(row.points.every(p=>p.visibility===1))
  flat[2*7]+=1
  assert.ok(instantRow({joints,flat,camera},crop,W,H).points[13].visibility<.2)
  assert.equal(instantRow({joints:joints.map(()=>NaN),flat,camera},crop,W,H),null)
})
test('a passing shadow is not a performance',()=>{
  const row=sighting(),rows=Array.from({length:120},(_,i)=>i>=5&&i<11||i>=50?row:{})
  const out=dropStrays(rows,30)
  assert.ok(out.slice(0,50).every(r=>!r.points));assert.ok(out.slice(50).every(r=>r.points))
  assert.ok(dropStrays(rows.slice(0,30),30).some(r=>r.points))
  // A glimpse just before the steady sighting goes too, a flicker inside it stays.
  const glimpse=dropStrays(Array.from({length:60},(_,i)=>i>5&&i<9||i>13&&i!==30?row:{}),30)
  assert.ok(glimpse.slice(0,14).every(r=>!r.points));assert.ok(glimpse[29].points&&glimpse[31].points)
})
test('feet read as pointing down are levelled, not paid for with bent knees',()=>{
  const {at}=posed({}),points=landmarks(at)
  for(const i of [31,32])points[i]={...points[i],y:points[i].y+.12}
  const walk=[...Array(30)].map(()=>({points,image:points.map(p=>({x:.5+.3*p.x,y:.95+.45*p.y,visibility:1}))}))
  const solved=solveTake({fps:30,length:1,body:true,aspect:1,frames:walk},rig,rest)
  for(const s of ['l','r'])assert.ok(2*Math.acos(Math.min(1,Math.abs(solved.turns.get('calf_'+s)[15].w)))<.3)
})
