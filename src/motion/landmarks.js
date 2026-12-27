// Turn tracked landmarks into joint rotations. Works on world orientations, not
// bone directions alone: a direction leaves the roll around the bone unknown,
// which twists elbows, palms and knees.
//
// Everything is a turn away from the character's own rest pose, so proportions,
// rest pose and bone axes never leak from the performer into the character.
import {Euler,Matrix4,Quaternion,Vector3} from 'three'

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const smooth=(v,a,b)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)}
const identity=new Quaternion()
const matrix=new Matrix4(),side=new Vector3(),third=new Vector3()
// An orientation whose x axis is `main` and whose y axis leans to `second`.
function frame(main,second,out=new Quaternion()){
  side.copy(second).addScaledVector(main,-second.dot(main))
  if(side.lengthSq()<1e-10)return null
  side.normalize();third.crossVectors(main,side)
  return out.setFromRotationMatrix(matrix.makeBasis(main,side,third))
}
function limited(q,limit){
  const angle=2*Math.acos(clamp(Math.abs(q.w),0,1))
  return angle>limit?q.slerp(identity,1-limit/angle):q
}
export const fingers=['thumb','index','middle','ring','pinky']
const firstPoint={thumb:1,index:5,middle:9,ring:13,pinky:17}
const spine=[['spine_01',.15],['spine_02',.2],['spine_03',.25],['spine_04',.25],['spine_05',.15]]
const neck=[['neck_01',.25],['neck_02',.2],['head',.55]]
// MediaPipe's ears sit above and behind the nose. This is the pitch of the line
// from the ears to the nose while the head looks straight ahead.
const nosePitch=-.31
// Its heel sits above its toe by this much on a flat foot. A take measures the
// performer's own value.
export const footPitch=-.42

// The rest pose this solver measures from. Joints the rig lacks are skipped.
export function landmarkSolver(rig,model){
  const joints=model.joints??model.rest.joints,rotations=model.rotations??model.rest.rotations
  const ids=new Map(rig.jointNames.map((n,i)=>[n,i]))
  const at=n=>ids.has(n)?new Vector3().fromArray(joints,3*ids.get(n)):null
  const between=(a,b)=>{const p=at(a),q=at(b);return p&&q&&p.distanceToSquared(q)>1e-8?q.sub(p).normalize():null}
  const middle=(a,b)=>{const p=at(a),q=at(b);return p&&q?p.add(q).multiplyScalar(.5):null}
  const front=new Vector3(0,0,1),rest={limbs:{}}
  const hips=middle('thigh_l','thigh_r'),chest=middle('upperarm_l','upperarm_r')
  if(hips&&chest){
    const up=chest.clone().sub(hips).normalize()
    rest.pelvis=frame(between('thigh_r','thigh_l'),up).invert()
    rest.chest=frame(between('upperarm_r','upperarm_l'),up).invert()
  }
  rest.head=frame(new Vector3(1,0,0),new Vector3(0,Math.sin(nosePitch),Math.cos(nosePitch))).invert()
  for(const s of ['l','r'])for(const [kind,names] of [['arm',['upperarm_','lowerarm_','hand_']],['leg',['thigh_','calf_','foot_']]]){
    const [a,b,c]=names.map(n=>n+s),u=between(a,b),f=between(b,c)
    if(!u||!f)continue
    // Which way the joint bends at rest. Drawn straight, a knee bends backward
    // and an elbow forward. An arm without a body has no forward.
    // A slight bend is mostly how the skeleton was drawn, so trust it gradually.
    let hinge=new Vector3().crossVectors(u,f)
    const usual=kind==='leg'?new Vector3().crossVectors(u,front).negate():rest.chest?new Vector3().crossVectors(u,front):null
    const drawn=smooth(hinge.length(),.12,.35)
    if(usual&&usual.length()>.3)hinge=hinge.normalize().multiplyScalar(drawn).addScaledVector(usual.normalize(),1-drawn)
    else if(!drawn)hinge=null
    const limb={names:[a,b,c],u,f,frame:hinge&&frame(u,hinge.normalize()).invert()}
    if(kind==='arm'){
      const mid=between('hand_'+s,'middle_01_'+s),across=between('pinky_01_'+s,'index_01_'+s)
      if(mid&&across)limb.hand={dir:mid,frame:frame(mid,across).invert()}
      else if(mid)limb.hand={dir:mid}
      limb.fingers=mid&&across?fingers.flatMap(finger=>{
        const list=[1,2,3].map(j=>finger+'_0'+j+'_'+s)
        if(!list.every(n=>ids.has(n)))return []
        const dirs=[between(list[0],list[1]),between(list[1],list[2])]
        dirs.push(dirs[1].clone())
        // Every knuckle after the first is a hinge across the palm.
        const curl=new Vector3().crossVectors(dirs[0],dirs[1])
        const palm=new Vector3().crossVectors(across,mid)
        if(curl.length()<.05)curl.crossVectors(dirs[0],s==='l'?palm:palm.negate())
        return [{finger,names:list,dirs,curl:curl.normalize(),bend:dirs[0].angleTo(dirs[1])}]
      }):[]
    }else{
      const flat=between('foot_'+s,'ball_'+s)
      if(flat){flat.y=0;limb.foot=flat.normalize()}
    }
    rest.limbs[kind+s]=limb
  }

  const p=new Vector3(),q=new Vector3(),u=new Vector3(),f=new Vector3(),n=new Vector3(),a=new Vector3(),b=new Vector3(),swing=new Quaternion()
  // Result: the turn of each joint from rest, in character space. Joints that
  // could not be seen are absent.
  return function solve(row,{swap=false,threshold=.5,pitch=footPitch,seated=false,standing=false}={}){
    const out=new Map(),{points,hands}=row
    const other=i=>swap&&i>0?(i<=10?({1:4,2:5,3:6,4:1,5:2,6:3,7:8,8:7,9:10,10:9})[i]:i%2?i+1:i-1):i
    const seen=i=>{const v=points?.[other(i)];return !!v&&v.visibility>=threshold&&Number.isFinite(v.x+v.y+v.z)}
    const get=(i,v)=>{const s=points[other(i)];return v.set(swap?-s.x:s.x,-s.y,-s.z)}
    const line=(i,j,v)=>seen(i)&&seen(j)&&get(j,v).sub(get(i,q)).lengthSq()>1e-6?v.normalize():null
    const parentOf=name=>{
      for(let i=rig.parents?.[ids.get(name)];i>=0;i=rig.parents[i])if(out.has(rig.jointNames[i]))return out.get(rig.jointNames[i])
      return null
    }

    // Hips and shoulders give the trunk its lean, side bend and turn.
    if(rest.pelvis&&(seated||![23,24].every(seen))&&seen(11)&&seen(12)){
      // Hips out of view: assume an upright seat and follow the shoulders.
      const high=frame(get(11,a).sub(get(12,b)).normalize(),new Vector3(0,1,0))
      if(high){
        const top=high.multiply(rest.chest),turn=new Quaternion()
        if(standing&&ids.has('pelvis')){
          // The hips face where the shoulders face.
          const ahead=a.set(0,0,1).applyQuaternion(top)
          turn.setFromAxisAngle(b.set(0,1,0),Math.atan2(ahead.x,ahead.z))
          out.set('pelvis',turn.clone());out.guessed=true
        }
        const twist=limited(turn.clone().invert().multiply(top),.9)
        for(const [name,part] of spine)if(ids.has(name)){
          turn.multiply(swing.identity().slerp(twist,part))
          out.set(name,turn.clone())
        }
      }
    }else if(rest.pelvis&&[11,12,23,24].every(seen)){
      const up=get(11,new Vector3()).add(get(12,p)).sub(get(23,p)).sub(get(24,p)).normalize()
      const across=(i,j)=>get(i,a).sub(get(j,b)).normalize()
      const low=frame(across(23,24),up),high=frame(across(11,12),up)
      if(low&&high){
        // Turning the hips is one motion with the shoulders. Depth noise can
        // push the two apart further than a spine can twist.
        const pelvis=low.multiply(rest.pelvis),top=high.multiply(rest.chest)
        const twist=limited(pelvis.clone().invert().multiply(top),.9)
        out.set('pelvis',pelvis)
        const turn=pelvis.clone()
        for(const [name,part] of spine)if(ids.has(name)){
          turn.multiply(swing.identity().slerp(twist,part))
          out.set(name,turn.clone())
        }
      }
    }
    const trunk=out.get('spine_05')??identity
    const headTurn=row.head?new Quaternion().fromArray(row.head):null
    let head=headTurn
    if(!head&&[0,7,8].every(seen)){
      const across=get(7,a).sub(get(8,b)).normalize()
      const nose=get(0,n).sub(get(7,p).add(get(8,q)).multiplyScalar(.5)).normalize()
      head=frame(across,nose)?.multiply(rest.head)
    }
    if(head){
      const relative=limited(trunk.clone().invert().multiply(head),1.35),turn=trunk.clone()
      for(const [name,part] of neck)if(ids.has(name)){
        turn.multiply(swing.identity().slerp(relative,part))
        out.set(name,turn.clone())
      }
    }
    for(const [key,limb] of Object.entries(rest.limbs)){
      const s=key.at(-1),left=s==='l',arm=key.startsWith('arm')
      const [i,j,k]=(arm?[11,13,15]:[23,25,27]).map(v=>left?v:v+1)
      if(!arm&&seated)continue
      const base=(arm?trunk:out.get('pelvis'))??identity
      const upper=line(i,j,u)
      if(!upper)continue
      // Least turn that points the bone the right way.
      const first=new Quaternion().setFromUnitVectors(a.copy(limb.u).applyQuaternion(base),upper).multiply(base)
      const lower=line(j,k,f)
      if(lower&&limb.frame){
        // A bent joint shows its hinge, and with it the roll of the bone. Trust
        // it as the bend grows. A nearly straight limb shows only noise.
        n.crossVectors(upper,lower)
        const trust=smooth(n.length(),.2,.5)
        const exact=trust&&frame(upper,n.normalize())
        if(exact)first.slerp(exact.multiply(limb.frame),trust)
      }
      out.set(limb.names[0],first)
      if(!lower)continue
      const second=new Quaternion().setFromUnitVectors(a.copy(limb.f).applyQuaternion(first),lower).multiply(first)
      out.set(limb.names[1],second)
      if(!arm){
        const heel=left?29:30,toe=left?31:32
        const foot=limb.foot&&line(heel,toe,p)
        if(foot){
          const turn=new Quaternion().setFromUnitVectors(a.copy(limb.foot).multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch)).applyQuaternion(second),foot)
          out.set(limb.names[2],limited(turn,.95).multiply(second))
        }
        continue
      }
      const found=hands?.[swap?(left?'r':'l'):s],hand=found&&found.trusted!==false&&found.score>=.6?found:null
      const spot=(i,v)=>{const h=hand.points[i];return v.set(swap?-h.x:h.x,-h.y,-h.z)}
      let palm=null
      if(hand&&limb.hand?.frame){
        const mid=spot(9,new Vector3()).sub(spot(0,q)).normalize(),across=spot(5,new Vector3()).sub(spot(17,q)).normalize()
        palm=frame(mid,across)?.multiply(limb.hand.frame)
      }else if(limb.hand){
        const tip=line(k,left?19:20,p)
        if(tip)palm=new Quaternion().setFromUnitVectors(a.copy(limb.hand.dir).applyQuaternion(second),tip).multiply(second)
      }
      if(!palm)continue
      out.set(limb.names[2],second.clone().multiply(limited(second.clone().invert().multiply(palm),hand?2.1:.9)))
      if(!hand)continue
      const wrist=out.get(limb.names[2])
      for(const {finger,names,dirs,curl,bend} of limb.fingers){
        const o=firstPoint[finger],bones=[0,1,2].map(m=>spot(o+m+1,new Vector3()).sub(spot(o+m,q)).normalize())
        // The knuckle swings freely. The next two only curl, inside the range
        // of a real finger.
        const turn=new Quaternion().setFromUnitVectors(a.copy(dirs[0]).applyQuaternion(wrist),bones[0]).multiply(wrist)
        const local=limited(wrist.clone().invert().multiply(turn),finger==='thumb'?1.1:1.65)
        let chain=wrist.clone().multiply(local)
        out.set(names[0],chain)
        for(let m=1;m<3;m++){
          const angle=clamp(bones[m-1].angleTo(bones[m]),0,m===1?1.9:1.4)-(m===1?bend:0)
          chain=chain.clone().multiply(swing.setFromAxisAngle(curl,angle))
          out.set(names[m],chain)
        }
      }
    }
    return out
  }
}

// Write solved turns into local joint channels (translation, ZYX turn, scale).
// `mix` returns the local turn to use, for smoothing or strength.
export function channelWriter(rig,model){
  const rotations=model.rotations??model.rest.rotations
  const euler=new Euler(0,0,0,'ZYX'),q=new Quaternion(),local=new Quaternion()
  const world=rig.jointNames.map((_,i)=>new Quaternion().fromArray(rotations,4*i).normalize())
  const inverse=world.map(v=>v.clone().invert())
  const apply=(i,turn,out)=>{
    const k=i*9+3
    // Keep authored motion under the tracked one.
    q.setFromEuler(euler.set(out[k],out[k+1],out[k+2]))
    q.multiply(inverse[i]).multiply(local.copy(turn)).multiply(world[i])
    euler.setFromQuaternion(q,'ZYX')
    out[k]=euler.x;out[k+1]=euler.y;out[k+2]=euler.z
  }
  // A second turn in the parent's frame, over what is already written.
  apply.after=(i,turn,out)=>{
    const k=i*9+3,now=new Quaternion().setFromEuler(euler.set(out[k],out[k+1],out[k+2]))
    q.copy(inverse[i]).multiply(turn).multiply(world[i]).multiply(now)
    euler.setFromQuaternion(q,'ZYX')
    out[k]=euler.x;out[k+1]=euler.y;out[k+2]=euler.z
  }
  return apply
}
// Joint turns relative to the nearest tracked parent.
export function relativeTurns(rig,solved){
  const out=new Map()
  for(const [name,turn] of solved){
    let parent=null
    for(let i=rig.parents?.[rig.jointNames.indexOf(name)];i>=0;i=rig.parents[i])
      if(solved.has(rig.jointNames[i])){parent=solved.get(rig.jointNames[i]);break}
    out.set(name,parent?parent.clone().invert().multiply(turn):turn.clone())
  }
  return out
}
