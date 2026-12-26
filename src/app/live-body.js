import {Euler,Quaternion,Vector3} from 'three'

// Aim each segment in its parent's moving frame. Keep authored axial twist,
// and fade occluded limbs back to their original pose.
export function bodyChannels(rig,model,state){
  const joints=model.joints??model.rest.joints
  const rotations=model.rotations??model.rest.rotations
  const bones=[]
  const vector=new Vector3(),target=new Vector3(),axis=new Vector3()
  const euler=new Euler(0,0,0,'ZYX'),q=new Quaternion(),change=new Quaternion()
  const identity=new Quaternion()
  function add(name,end,a,b,side,parent,limit){
    const i=rig.jointNames.indexOf(name),j=rig.jointNames.indexOf(end)
    if(i<0||j<0)return parent
    const direction=new Vector3().fromArray(joints,3*j).sub(vector.fromArray(joints,3*i))
    if(direction.lengthSq()<1e-8)return parent
    const world=new Quaternion().fromArray(rotations,4*i).normalize()
    const bone={i,a,b,side,parent,limit,direction:direction.normalize(),world,
      inverse:world.clone().invert(),delta:new Quaternion(),combined:new Quaternion()}
    bones.push(bone)
    return bone
  }
  const trunk=add('spine_02','neck_01',23,11,null,null,.65)
  for(const [side,suffix] of [[0,'_l'],[1,'_r']]){
    const arm=add('upperarm'+suffix,'lowerarm'+suffix,11,13,side,trunk,2.85)
    const elbow=add('lowerarm'+suffix,'hand'+suffix,13,15,side,arm,2.65)
    add('hand'+suffix,'middle_01'+suffix,15,19,side,elbow,1.1)
    const leg=add('thigh'+suffix,'calf'+suffix,23,25,side,null,2)
    const knee=add('calf'+suffix,'foot'+suffix,25,27,side,leg,2.6)
    add('foot'+suffix,'ball'+suffix,27,31,side,knee,.9)
  }
  function visible(p){
    return p&&p.visibility>=.55&&Number.isFinite(p.x+p.y+p.z)
  }
  function segment(points,a,b,out){
    const p=points[a],r=points[b]
    if(!visible(p)||!visible(r))return false
    out.set((r.x-p.x)*(state.swap?-1:1),p.y-r.y,p.z-r.z)
    return out.lengthSq()>1e-5
  }
  let last
  return (out,now=performance.now())=>{
    const dt=last==null?1/30:Math.max(0,(now-last)/1000)
    last=now
    const points=now-state.time<350?state.points:null
    for(const bone of bones){
      const {i,a,b,side,parent,direction,world,inverse,delta,combined,limit}=bone
      const offset=state.swap?1-side:side
      const inherited=parent?.combined??identity
      let valid=false
      if(points){
        if(side==null){
          valid=segment(points,a,b,target)&&segment(points,a+1,b+1,axis)
          if(valid)target.add(axis)
        }else valid=segment(points,a+offset,b+offset,target)
      }
      change.identity()
      if(valid&&target.lengthSq()>1e-5){
        target.normalize().applyQuaternion(q.copy(inherited).invert())
        change.setFromUnitVectors(direction,target)
        const angle=change.angleTo(identity)
        if(angle>limit)change.slerp(identity,1-limit/angle)
      }
      if(state.absolute)delta.copy(change)
      else delta.slerp(change,1-Math.exp(-dt*(valid?18:8)))
      combined.multiplyQuaternions(inherited,delta)
      const k=i*9+3
      q.setFromEuler(euler.set(out[k],out[k+1],out[k+2]))
      q.multiply(inverse).multiply(delta).multiply(world)
      euler.setFromQuaternion(q,'ZYX')
      out[k]=euler.x;out[k+1]=euler.y;out[k+2]=euler.z
    }
    return out
  }
}
