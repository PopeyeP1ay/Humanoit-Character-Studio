import {Quaternion} from 'three'
import {mixJoint} from '../motion/sequence.js'
import {channelWriter,footPitch,landmarkSolver,relativeTurns} from '../motion/landmarks.js'

// Live body tracking. Same solver as recorded takes, eased toward each new
// sample. Occluded joints fade back to the authored pose. `state.head` is the
// face tracker's orientation. It turns with the body, not on top of it.
// `state.metric` points come from RGB MoCap, whose heel and toe lie level.
export function bodyChannels(rig,model,state){
  const solve=landmarkSolver(rig,model),write=channelWriter(rig,model)
  const ids=new Map(rig.jointNames.map((n,i)=>[n,i])),identity=new Quaternion(),current=new Map()
  const weights=new Map(),alone=new Float64Array(9*rig.jointNames.length),under=new Float64Array(alone.length)
  let last
  const apply=(out,now=performance.now())=>{
    const dt=last==null?1/30:Math.max(0,(now-last)/1000)
    last=now
    const points=now-state.time<350||state.absolute?state.points:null
    const targets=points||state.head?relativeTurns(rig,solve({points,head:state.head},{swap:state.swap,threshold:.55,pitch:state.metric?0:footPitch})):new Map()
    for(const name of targets.keys())if(!current.has(name))current.set(name,new Quaternion())
    for(const [name,turn] of current){
      const target=targets.get(name)
      if(state.absolute)turn.copy(target??identity)
      else turn.slerp(target??identity,1-Math.exp(-dt*(target?18:8)))
      write(ids.get(name),turn,out)
    }
    apply.seen=targets
    apply.dt=dt
    return out
  }
  // Tracked joints over a playing motion. Each one fades in when the camera sees
  // it and back to the motion when it is lost. `state.blend` is the strength.
  apply.over=(out,now=performance.now())=>{
    under.set(out);alone.fill(0);apply(alone,now)
    for(const [name] of current){
      const i=ids.get(name),was=weights.get(name)??0,to=apply.seen.has(name)?1:0
      const w=was+(to-was)*(1-Math.exp(-apply.dt*(to?10:5)));weights.set(name,w)
      mixJoint(under,alone,w*(state.blend??1),out,i)
      // The motion keeps its place in the room.
      for(let k=0;k<3;k++)out[9*i+k]=under[9*i+k]
    }
    return out
  }
  return apply
}
