import {Euler,Matrix4,Quaternion,MathUtils} from 'three'

// MediaPipe supplies a column-major transform. Ignore camera translation
// and fitted face scale. The posed neck, not the camera, anchors the head.
export function headTracker(){
  const matrix=new Matrix4(),rotation=new Matrix4(),sample=new Quaternion()
  const neutral=new Quaternion(),target=new Quaternion(),pose=new Quaternion()
  const angles=new Euler(0,0,0,'YXZ')
  let seen=false,calibrated=false,last=-Infinity
  function reset(){
    seen=calibrated=false
    last=-Infinity
    neutral.identity();target.identity();pose.identity()
  }
  function calibrate(){
    if(!seen)return
    neutral.copy(sample).invert()
    calibrated=true
    target.identity();pose.identity()
  }
  function read(data,now,gain=1,mirror=false){
    seen=false
    if(!data||data.length!==16||!data.every(Number.isFinite))return
    matrix.fromArray(data)
    if(matrix.determinant()<1e-8)return
    rotation.extractRotation(matrix)
    sample.setFromRotationMatrix(rotation).normalize()
    seen=true;last=now
    if(!calibrated)calibrate()
    target.copy(sample).multiply(neutral)
    angles.setFromQuaternion(target,'YXZ')
    const limit=(v,n)=>MathUtils.clamp(v*gain,-n,n)
    angles.x=limit(angles.x,.65)
    angles.y=limit(angles.y,1.15)*(mirror?-1:1)
    angles.z=limit(angles.z,.55)*(mirror?-1:1)
    target.setFromEuler(angles)
  }
  function advance(now,dt,smoothing,enabled){
    if(!enabled)return pose.identity()
    if(now-last>300){target.identity();seen=false}
    return pose.slerp(target,1-Math.exp(-Math.min(.25,dt)*(30-24*smoothing)))
  }
  return {read,advance,reset,calibrate,pose,get seen(){return seen}}
}

// Split the camera-space delta over the available joints. Convert each
// fraction through the authored world orientation before composing locally.
export function headChannels(rig,model,pose){
  const chain=[['neck_01',.25],['neck_02',.2],['head',.55]]
  const joints=[]
  const e=new Euler(0,0,0,'ZYX'),delta=new Quaternion(),local=new Quaternion()
  const base=new Float64Array(rig.jointNames.length*9)
  const authored=model.poseEuler
  if(authored)for(let i=0;i<rig.jointNames.length;i++)base.set(authored.subarray(3*i,3*i+3),9*i+3)
  for(const [name,weight] of chain){
    const i=rig.jointNames.indexOf(name)
    if(i<0)continue
    const world=new Quaternion().fromArray(model.rotations??model.rest.rotations,4*i).normalize()
    const k=i*9+3
    const original=new Quaternion().setFromEuler(e.set(base[k],base[k+1],base[k+2]))
    joints.push({k,weight,world,inverse:world.clone().invert(),original})
  }
  const total=joints.reduce((sum,j)=>sum+j.weight,0)
  return (_rotation,_translation,out,overlay=false)=>{
    if(!overlay)out.set(base)
    for(const j of joints){
      delta.identity().slerp(pose,j.weight/total)
      if(overlay)local.setFromEuler(e.set(out[j.k],out[j.k+1],out[j.k+2]))
      else local.copy(j.original)
      local.multiply(j.inverse).multiply(delta).multiply(j.world)
      e.setFromQuaternion(local,'ZYX')
      out[j.k]=e.x;out[j.k+1]=e.y;out[j.k+2]=e.z
    }
  }
}
