// Turn a short description of a pose into joint channels for any character.
// Everything is measured from that character's own rest pose: angles are turns
// away from it, and distances are fractions of the pelvis height.
import {Matrix4,Quaternion,Vector3} from 'three'
import {faces} from '../head/catalog.js'
import {expressionMap} from '../head/rig.js'
import {channelWriter,relativeTurns} from './landmarks.js'
import {reach} from './foot-place.js'

const rad=Math.PI/180,X=new Vector3(1,0,0),Y=new Vector3(0,1,0),Z=new Vector3(0,0,1)
const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const spin=(axis,degrees)=>new Quaternion().setFromAxisAngle(axis,degrees*rad)
// Pitch leans forward, yaw turns to the character's left, roll tips to the right.
const euler=([pitch=0,yaw=0,roll=0]=[])=>spin(Y,yaw).multiply(spin(X,pitch)).multiply(spin(Z,roll))
const smooth=(v,a,b)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t)}
function frame(main,second){
  const x=main.clone().normalize(),y=second.clone().addScaledVector(x,-second.dot(x))
  if(y.lengthSq()<1e-8)y.copy(Math.abs(x.y)<.9?Y:Z).addScaledVector(x,-(Math.abs(x.y)<.9?x.y:x.z))
  y.normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,y,x.clone().cross(y)))
}

const spine=[['spine_01',.14],['spine_02',.2],['spine_03',.24],['spine_04',.24],['spine_05',.18]]
const neck=[['neck_01',.27],['neck_02',.23],['head',.5]]
const digits=['thumb','index','middle','ring','pinky'],toes=['bigtoe','indextoe','middletoe','ringtoe','littletoe']
const folds={thumb:[14,34,48],index:[72,88,56],middle:[78,92,58],ring:[78,90,56],pinky:[76,84,54]}
const fan={thumb:-1.1,index:-.7,middle:0,ring:.65,pinky:1.3}
const flat=o=>o?.length===undefined?o:Object.fromEntries(digits.map((d,i)=>[d,o[i]]))

// Relaxed standing. An arm hangs at zero: `swing` lifts it forward, `out` to the
// side, `twist` rolls it inward, `bend` folds the elbow, `turn` rolls the palm.
export const relaxed={swing:0,out:9,twist:14,bend:14,turn:0,flex:0,side:0,shrug:0,curl:.24,spread:0}

export function moveSolver(rig,rest){
  const ids=new Map(rig.jointNames.map((n,i)=>[n,i]))
  const at=n=>{const i=ids.get(n);if(i===undefined)throw Error('Missing joint '+n);return vec().fromArray(rest.joints,3*i)}
  const pelvis=at('pelvis'),floor=Math.min(at('ball_l').y,at('ball_r').y),scale=pelvis.y-floor
  // An imported skeleton may have fewer spine and neck joints. They share the bend.
  const present=list=>{const own=list.filter(([n])=>ids.has(n)),all=own.reduce((s,[,v])=>s+v,0);return own.map(([n,v])=>[n,v/all])}
  const trunkJoints=present(spine),neckJoints=present(neck),chestName=trunkJoints.at(-1)?.[0]??'pelvis'
  const chest=at(chestName)
  const sides=['l','r'].map(s=>{
    const m=s==='l'?1:-1,arm=['clavicle_','upperarm_','lowerarm_','hand_'].map(n=>at(n+s)),leg=['thigh_','calf_','foot_','ball_'].map(n=>at(n+s))
    const between=(a,b)=>b.clone().sub(a).normalize()
    const u=between(arm[1],arm[2]),f=between(arm[2],arm[3])
    const mid=between(arm[3],at('middle_01_'+s)),across=between(at('pinky_01_'+s),at('index_01_'+s))
    // The palm's normal, and the axis that folds a finger into it.
    const palm=mid.clone().cross(across).normalize().multiplyScalar(m)
    const fingers=digits.filter(d=>ids.has(d+'_03_'+s)).map(d=>{
      const p=[1,2,3].map(i=>at(d+'_0'+i+'_'+s)),a=between(p[0],p[1]),b=between(p[1],p[2])
      const drawn=a.clone().cross(b),fold=d==='thumb'?drawn.clone():mid.clone().cross(palm)
      return {d,names:[1,2,3].map(i=>d+'_0'+i+'_'+s),axis:fold.normalize(),bend:a.angleTo(b)/rad*(drawn.dot(fold)<0?-1:1)}
    })
    const lu=between(leg[0],leg[1]),lf=between(leg[1],leg[2]),hinge=X.clone().negate()
    return {s,m,arm,leg,palm,mid,across,fingers,
      upper:frame(u,u.clone().cross(Z)).invert(),lower:frame(f,u.clone().cross(Z)).invert(),rise:u,
      hand:frame(mid,across).invert(),thigh:frame(lu,hinge).invert(),calf:frame(lf,hinge).invert(),
      lengths:[arm[1].distanceTo(arm[2]),arm[2].distanceTo(arm[3]),leg[0].distanceTo(leg[1]),leg[1].distanceTo(leg[2])]}
  })
  const turnOf=(turns,name)=>turns.get(name)
  // Two bones to a goal, folding around `hinge`: a knee ahead of the line from
  // hip to ankle, an elbow (side -1) behind the line from shoulder to wrist.
  function twoBones(from,goal,[a,b],hinge,side=1){
    const line=goal.clone().sub(from),d=Math.max(Math.abs(a-b)+1e-4,reach(line.length(),a+b));line.normalize()
    const n=hinge.clone().addScaledVector(line,-hinge.dot(line))
    if(n.lengthSq()<1e-6)n.copy(Z).addScaledVector(line,-line.z)
    n.normalize()
    const along=(a*a+d*d-b*b)/(2*d),height=Math.sqrt(Math.max(0,a*a-along*along))
    const middle=from.clone().addScaledVector(line,along).addScaledVector(n.clone().cross(line),side*height)
    const end=from.clone().addScaledVector(line,d)
    return {n,middle,end,u:middle.clone().sub(from).normalize(),f:end.clone().sub(middle).normalize()}
  }
  // Where the ankle has to be. The ball of the foot goes where asked; a raised
  // toe rocks on the heel, a raised heel on the ball.
  function footGoal({s,m,leg},pose){
    const foot={at:[0,0,0],pitch:0,yaw:0,roll:0,knee:0,...pose.feet,...pose[s==='l'?'footL':'footR']}
    const [,,ankle,ball]=leg,[x=0,y=0,z=0]=foot.at
    const sole=spin(Y,m*foot.yaw).multiply(spin(X,foot.pitch)).multiply(spin(Z,m*foot.roll))
    const target=ball.clone().add(vec(x*m,y,z).multiplyScalar(scale))
    if(foot.pitch<0){
      const heel=vec(ankle.x,ball.y,ankle.z-.25*(ankle.y-ball.y)),long=ball.clone().sub(heel)
      target.add(long.clone().applyQuaternion(sole).sub(long.applyQuaternion(spin(Y,m*foot.yaw))))
    }
    return {foot,sole,goal:target.sub(ball.clone().sub(ankle).applyQuaternion(sole))}
  }
  // pose → world turns of the joints it moves, and the pelvis's travel.
  return function solve(pose){
    const turns=new Map(),travel=vec(...(pose.hip??[])).multiplyScalar(scale),hips=euler(pose.hips)
    turns.set('pelvis',hips)
    const bend=(list,[pitch=0,yaw=0,roll=0]=[],from)=>{
      let turn=from.clone()
      for(const [name,part] of list){turn=turn.clone().multiply(euler([pitch*part,yaw*part,roll*part]));turns.set(name,turn)}
      return turn
    }
    const trunk=bend(trunkJoints,pose.spine,hips),head=bend(neckJoints,pose.head,trunk)
    // A standing leg that cannot reach the floor lowers the hips, as in life.
    const feet={};let sink=0
    for(const side of sides){
      const {foot,goal}=feet[side.s]=footGoal(side,pose),length=.998*(side.lengths[2]+side.lengths[3])
      const socket=side.leg[0].clone().sub(pelvis).applyQuaternion(hips).add(pelvis).add(travel).sub(goal),across=Math.hypot(socket.x,socket.z)
      if((foot.at[1]??0)<=.001&&across<.7*length)sink=Math.max(sink,socket.y-Math.sqrt(length*length-across*across))
    }
    travel.y-=sink
    // Where a joint sits now, following the solved chain down from the pelvis.
    const hip=pelvis.clone().add(travel)
    const places=new Map([['pelvis',hip]]);let last=hip,previous='pelvis'
    for(const [name] of [...trunkJoints,...neckJoints]){
      last=at(name).sub(at(previous)).applyQuaternion(turnOf(turns,previous)).add(last);places.set(name,last);previous=name
    }
    const anchors={hips:[hip,hips],chest:[places.get(chestName),trunk],head:[places.get('head'),head],
      world:[vec(pelvis.x+travel.x,floor,pelvis.z+travel.z),new Quaternion()],floor:[vec(pelvis.x,floor,pelvis.z),new Quaternion()]}
    for(const side of sides){
      const {s,m}=side,arm={...relaxed,...pose.arms,...pose[s==='l'?'armL':'armR']}
      // Raising the arm carries the shoulder with it.
      const down=vec(0,-1,0),place=spin(X,-arm.swing).multiply(spin(Z,m*arm.out))
      const u=down.clone().applyQuaternion(place).normalize(),raised=Math.acos(Math.max(-1,Math.min(1,-u.y)))/rad
      const lift=arm.shrug+.3*Math.max(0,raised-55)
      const clavicle=trunk.clone().multiply(spin(Z,m*lift)).multiply(spin(Y,-m*(arm.front??0)))
      turns.set('clavicle_'+s,clavicle)
      const shoulder=side.arm[1].clone().sub(side.arm[0]).applyQuaternion(clavicle)
        .add(side.arm[0].clone().sub(chest).applyQuaternion(trunk)).add(places.get(chestName))
      const fold=Z.clone().applyQuaternion(place).applyQuaternion(spin(u,m*arm.twist))
      let n=u.clone().cross(fold).normalize(),f=u.clone().applyQuaternion(spin(n,arm.bend))
      for(const v of [u,n,f])v.applyQuaternion(trunk)
      let upper=frame(u,n).multiply(side.upper),lower=frame(f,n).multiply(side.lower)
      if(arm.to){
        // Reach for a place on the body, in front of it, or on the floor.
        const {on='chest',point,elbow=[.5,-.6,-.4],weight=1}=arm.to,[origin,turn]=anchors[on]
        const goal=vec(point[0]*m,point[1],point[2]).multiplyScalar(scale).applyQuaternion(turn).add(origin)
        const pole=vec(elbow[0]*m,elbow[1],elbow[2]).applyQuaternion(on==='floor'||on==='world'?turn:trunk)
        const found=twoBones(shoulder,goal,side.lengths,pole.cross(goal.clone().sub(shoulder).normalize()),-1)
        const a=frame(found.u,found.n).multiply(side.upper),b=frame(found.f,found.n).multiply(side.lower)
        upper=upper.slerp(a,weight);lower=lower.slerp(b,weight)
      }
      turns.set('upperarm_'+s,upper);turns.set('lowerarm_'+s,lower)
      // Wrist: flex toward the palm, tilt toward the thumb, roll the forearm.
      const forearm=side.arm[3].clone().sub(side.arm[2]).normalize()
      let hand=lower.clone().multiply(spin(forearm,m*arm.turn)).multiply(spin(side.mid.clone().cross(side.palm).normalize(),arm.flex)).multiply(spin(side.palm,m*arm.side))
      if(arm.palm){
        // Or face a direction outright: where the fingers and the palm point.
        const turn=anchors[arm.palm.on??'chest'][1]
        const mid=vec(arm.palm.fingers[0]*m,arm.palm.fingers[1],arm.palm.fingers[2]).normalize(),normal=vec(arm.palm.face[0]*m,arm.palm.face[1],arm.palm.face[2]).normalize()
        const across=normal.cross(mid).multiplyScalar(m)
        hand=hand.slerp(turn.clone().multiply(frame(mid,across)).multiply(side.hand),arm.palm.weight??1)
      }
      turns.set('hand_'+s,hand)
      const curls=typeof arm.curl==='number'?null:flat(arm.curl)
      for(const {d,names,axis,bend} of side.fingers){
        const curl=curls?curls[d]??0:d==='thumb'?arm.curl*.8:arm.curl
        let turn=hand.clone().multiply(spin(side.palm,m*arm.spread*fan[d]))
        for(const [i,name] of names.entries()){
          turn=turn.clone().multiply(spin(axis,curl*folds[d][i]-(i===1?Math.max(0,bend)*Math.min(1,Math.abs(curl)+.2):0)))
          turns.set(name,turn)
        }
      }
      const {foot,sole,goal}=feet[s],[,y=0]=foot.at
      const [thigh]=side.leg,socket=thigh.clone().sub(pelvis).applyQuaternion(hips).add(hip)
      const hinge=X.clone().negate().applyQuaternion(spin(Y,m*(.5*foot.yaw+foot.knee))).applyQuaternion(hips)
      const found=twoBones(socket,goal,side.lengths.slice(2),hinge)
      turns.set('thigh_'+s,frame(found.u,found.n).multiply(side.thigh))
      turns.set('calf_'+s,frame(found.f,found.n).multiply(side.calf))
      turns.set('foot_'+s,sole)
      // Toes stay flat while the heel lifts, until the foot leaves the floor.
      const grounded=1-smooth(y,.01,.09),toe=foot.pitch>0?-foot.pitch*grounded:0
      const base=sole.clone().multiply(spin(X,Math.max(-70,toe)+(foot.toe??0)))
      turns.set('ball_'+s,base)
      if(foot.toes||foot.toeSpread)for(const [i,name] of toes.entries()){
        if(!ids.has(name+'_01_'+s))continue
        const first=base.clone().multiply(spin(Y,m*(foot.toeSpread??0)*(i-1.4))).multiply(spin(X,(foot.toes??0)*.5))
        turns.set(name+'_01_'+s,first)
        if(ids.has(name+'_02_'+s))turns.set(name+'_02_'+s,first.clone().multiply(spin(X,(foot.toes??0))))
      }
    }
    return {turns,travel}
  }
}

// Sliders and single face muscles, by name. A muscle without L or R does both.
const sliders=new Set(faces.map(([id])=>id))
export function faceSampler(rig){
  const names=rig.head?.rawControls??[],known=new Set(names),map=expressionMap({raw:names})
  return (face={})=>{
    const expression={},rawExpression={}
    for(const [key,value] of Object.entries(face)){
      if(!value)continue
      if(sliders.has(key))expression[key]=value
      else if(known.has(key))rawExpression[key]=value
      else for(const side of ['L','R','U','D'])if(known.has(key+side))rawExpression[key+side]=value
    }
    return map({expression,rawExpression})
  }
}

// Key poses with a soft stop at each. [seconds, pose] in order.
const mixed=(a,b,t)=>{
  if(a===undefined&&b===undefined)return
  if(typeof(a??b)==='number'){a??=0;b??=0}
  if(typeof a==='number'&&typeof b==='number')return a+(b-a)*t
  const list=Array.isArray(a)||Array.isArray(b),out=list?[]:{}
  for(const key of new Set([...Object.keys(a||{}),...Object.keys(b||{})]))out[key]=mixed(a?.[key],b?.[key],t)
  return out
}
export function between(keys,time){
  let i=0
  while(i<keys.length-1&&keys[i+1][0]<=time)i++
  const [from,a]=keys[i],[to,b]=keys[Math.min(keys.length-1,i+1)]
  return {a,b,t:to>from?smooth(time,from,to):0}
}
export const faceAt=(keys,time)=>{const {a,b,t}=between(keys,time);return mixed(a,b,t)}

// The clip interface of an imported animation. `pose` is a function of time or a
// list of key poses; `face` likewise.
export function moveClip({id,label,group,length,pose,face,fps=40}){
  const frames=Math.round(length*fps)+1
  return {id,label,group,move:true,external:true,body:!!pose,face:!!face,length,fps,frames,
    bind(rig,rest){
      const solve=moveSolver(rig,rest),write=channelWriter(rig,rest),ids=new Map(rig.jointNames.map((n,i)=>[n,i])),p=ids.get('pelvis')
      const back=rig.parents[p]>=0?new Quaternion().fromArray(rest.rotations,4*rig.parents[p]).normalize().invert():new Quaternion()
      const cache=new Map(),settle=key=>{if(!cache.has(key)){const v=solve(key);cache.set(key,{...v,local:relativeTurns(rig,v.turns)})}return cache.get(key)}
      const legs=/^(thigh|calf|foot|ball|bigtoe|indextoe|middletoe|ringtoe|littletoe)_/,q=new Quaternion()
      return (time,out)=>{
        let travel,local
        if(typeof pose==='function'){const v=solve(pose(time));travel=v.travel;local=relativeTurns(rig,v.turns)}
        else{
          // Arms and trunk turn directly from pose to pose. Legs are solved
          // again on the way, so a planted foot stays planted.
          const {a,b,t}=between(pose,time),from=settle(a),to=settle(b)
          const step=solve({hip:mixed(a.hip,b.hip,t),hips:mixed(a.hips,b.hips,t),
            feet:mixed(a.feet,b.feet,t),footL:mixed({...a.feet,...a.footL},{...b.feet,...b.footL},t),footR:mixed({...a.feet,...a.footR},{...b.feet,...b.footR},t)})
          travel=step.travel;local=relativeTurns(rig,step.turns)
          for(const [name,turn] of local)if(name!=='pelvis'&&!legs.test(name))
            local.set(name,q.copy(from.local.get(name)??turn).slerp(to.local.get(name)??turn,t).clone())
        }
        for(const [name,turn] of local){const i=ids.get(name);if(i!==undefined)write(i,turn,out)}
        travel.applyQuaternion(back).toArray(out,9*p)
      }
    },
    sampler({rig}){
      if(!face)return ()=>({raw:[]})
      const solve=faceSampler(rig)
      return time=>({raw:solve(typeof face==='function'?face(time):faceAt(face,time))})
    }
  }
}
