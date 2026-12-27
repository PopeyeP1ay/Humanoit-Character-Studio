import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Quaternion,Vector3} from 'three'
import {faces} from '../../src/head/catalog.js'
import {moveClip,moveSolver,faceSampler} from '../../src/motion/moves.js'
import {studioClips,studioGroups,faceParts,bodyParts} from '../../src/motion/studio.js'

// A plain figure in an A-pose. Every joint frame is turned differently, so a
// mix-up between local and world space cannot pass.
const rows=[['root','',0,0,0],['pelvis','root',0,.95,0]]
let last='pelvis'
for(const [i,y] of [1,1.08,1.17,1.27,1.36].entries()){rows.push(['spine_0'+(i+1),last,0,y,0]);last='spine_0'+(i+1)}
rows.push(['neck_01','spine_05',0,1.5,0],['neck_02','neck_01',0,1.55,0],['head','neck_02',0,1.6,.01])
for(const [s,m] of [['l',1],['r',-1]]){
  rows.push(['clavicle_'+s,'spine_05',.02*m,1.44,0],['upperarm_'+s,'clavicle_'+s,.18*m,1.42,0],['lowerarm_'+s,'upperarm_'+s,.35*m,1.2,0],['hand_'+s,'lowerarm_'+s,.5*m,1.01,.05])
  for(const [i,d] of ['thumb','index','middle','ring','pinky'].entries())for(const j of [1,2,3])
    rows.push([d+'_0'+j+'_'+s,j===1?'hand_'+s:d+'_0'+(j-1)+'_'+s,(.53+.018*j)*m,1-.028*j,(d==='thumb'?.12:.12-.022*i)+.004*j*j])
  rows.push(['thigh_'+s,'pelvis',.1*m,.92,0],['calf_'+s,'thigh_'+s,.11*m,.5,.01],['foot_'+s,'calf_'+s,.12*m,.09,-.01],['ball_'+s,'foot_'+s,.13*m,.015,.12])
}
const jointNames=rows.map(r=>r[0]),parents=rows.map(r=>jointNames.indexOf(r[1])),id=n=>jointNames.indexOf(n)
const world=rows.map((_,i)=>new Quaternion().setFromAxisAngle(new Vector3(1,i%3,.4).normalize(),.3*i))
const rig={jointNames,parents},rest={joints:rows.flatMap(r=>r.slice(2)),rotations:world.flatMap(q=>q.toArray())}
const place=rows.map(r=>new Vector3(...r.slice(2)))
const offset=place.map((p,i)=>parents[i]<0?p.clone():p.clone().sub(place[parents[i]]).applyQuaternion(world[parents[i]].clone().invert()))
const local=world.map((q,i)=>parents[i]<0?q.clone():world[parents[i]].clone().invert().multiply(q))
function posed(clip,time){
  const d=new Float64Array(9*rows.length),turns=[],out={}
  clip.solver??=clip.bind(rig,rest);clip.solver(time,d)
  assert(d.every(Number.isFinite),clip.id+' at '+time)
  for(const [i,p] of parents.entries()){
    const k=9*i,q=local[i].clone().multiply(new Quaternion().setFromEuler(new Euler(d[k+3],d[k+4],d[k+5],'ZYX'))),at=offset[i].clone().add(new Vector3(d[k],d[k+1],d[k+2]))
    turns[i]=p<0?q:turns[p].clone().multiply(q)
    out[jointNames[i]]=p<0?at:at.applyQuaternion(turns[p]).add(out[jointNames[p]])
  }
  return out
}
const still=pose=>posed(moveClip({id:'x',length:1,pose:[[0,pose],[1,pose]]}),0)
const all=Object.values(studioClips),bodies=all.filter(c=>c.body)

test('every clip is listed once and carries a complete timeline',()=>{
  assert.deepEqual(studioGroups.flatMap(g=>g[1]).sort(),Object.keys(studioClips).sort())
  for(const c of all){
    assert(c.label&&c.length>0&&(c.body||c.face),c.id)
    assert(Math.abs((c.frames-1)/c.fps-c.length)<1/c.fps,c.id)
  }
})
test('clips end where they began, without a jump at the seam',()=>{
  for(const c of bodies){
    const a=posed(c,0),b=posed(c,c.length)
    for(const n of jointNames)assert(a[n].distanceTo(b[n])<1e-6,c.id+' '+n)
  }
})
test('feet and hands stay above the floor and joints do not teleport',()=>{
  for(const c of bodies){
    const count=Math.max(12,Math.round(c.length*8)),floor=.015
    let before
    for(let i=0;i<=count;i++){
      const now=posed(c,c.length*i/count)
      for(const s of ['l','r']){
        assert(now['ball_'+s].y>floor-1e-4,c.id+' ball '+now['ball_'+s].y)
        assert(now['foot_'+s].y>.04&&now['hand_'+s].y>0&&now['calf_'+s].y>.03,c.id)
      }
      if(before)for(const n of jointNames)assert(now[n].distanceTo(before[n])/(c.length/count)<16,c.id+' '+n)
      before=now
    }
  }
})
test('a planted foot holds its place while the hips move over it',()=>{
  const clip=studioClips['Test-hips']
  for(const t of [.3,.6,1.1,1.5])assert(posed(clip,t).ball_l.y<.0165)
  const a=still({}),b=still({hip:[.08,-.05,.03]})
  assert(a.ball_l.distanceTo(b.ball_l)<1e-3)
  assert(b.pelvis.x>a.pelvis.x+.05)
})
test('directions follow the character, not the picture',()=>{
  const none=still({arms:{out:0,bend:0}})
  assert(still({head:[40,0,0]}).head.z>none.head.z)
  assert(still({spine:[0,0,30]}).head.x<0)
  assert(still({armL:{swing:90,out:0,bend:0}}).hand_l.z>.4)
  assert(still({armR:{swing:0,out:90,bend:0}}).hand_r.x<-.5)
  const knee=still({hip:[0,-.3,0]})
  assert(knee.calf_l.z>none.calf_l.z+.1,'knees bend forward')
  const fist=still({arms:{curl:1}}),open=still({arms:{curl:0}})
  assert(fist.middle_03_l.distanceTo(fist.hand_l)<open.middle_03_l.distanceTo(open.hand_l))
})
test('a reaching hand arrives and the elbow points where it was told',()=>{
  const p=still({arms:{to:{on:'hips',point:[.27,.1,0],elbow:[1,0,-.5]}}})
  assert(p.hand_l.distanceTo(p.pelvis.clone().add(new Vector3(.27*.935,.1*.935,0)))<1e-3)
  assert(p.lowerarm_l.x>p.hand_l.x&&p.lowerarm_r.x<p.hand_r.x)
})
test('the face tests cover every part of the head with real controls',()=>{
  assert.deepEqual(Object.keys(faceParts),['brows','eyes','ears','nose','cheeks','mouth','jaw','tongue','throat','speech'])
  assert(Object.keys(bodyParts).length>=8)
  const sliders=new Set(faces.map(f=>f[0]))
  for(const [,keys] of Object.values(faceParts))for(const [,face] of keys)for(const name of Object.keys(face))
    assert(sliders.has(name)||/^(ear|eye|eyelashes|nose|mouth|jaw|neck)[A-Z]/.test(name),name)
  // One muscle name without a side drives both. A side drives only itself.
  const names=['earUpL','earUpR','tongueOut','jawOpen'],face=faceSampler({head:{rawControls:names}})
  assert.deepEqual([...face({earUp:1}).slice(0,2)],[1,1])
  assert.deepEqual([...face({earUpL:1}).slice(0,2)],[1,0])
  assert(face({tongueOut:1})[2]===1)
  assert(studioClips['Test-everything'].body&&studioClips['Test-everything'].face)
})
