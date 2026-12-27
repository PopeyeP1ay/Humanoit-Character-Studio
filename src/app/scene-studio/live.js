// Library motions for characters that are not open in the editor. The skeleton
// is solved for each frame, so nothing is baked and every character can play
// its own motion, at its own speed, on its own proportions.
import {Euler,Quaternion,Vector3} from 'three'
import {createPoser} from '../../posing/index.js'
import {createRetargeter} from '../../motion/retarget.js'
import {modelRig} from '../mocap/characters.js'

const posers=new WeakMap()
function poserOf(body){
  if(!posers.has(body))posers.set(body,createPoser({...body,poseSkin:null}))
  return posers.get(body)
}
// The measured rest skeleton travels inside the captured asset.
const round=(a,n)=>Array.from(a,v=>+v.toFixed(n))
export const restOf=(body,{rest},height)=>({height,names:body.jointNames.length,joints:round(rest.joints,6),rotations:round(rest.rotations,7),globals:round(rest.globals??[],6)})
export function savedRest(scene,body){
  let found=null
  scene.traverse(o=>{found??=o.userData?.humanoitRest})
  const n=body?.jointNames?.length
  if(!found||!n||found.names!==n||found.joints?.length!==3*n||found.rotations?.length!==4*n)return null
  return {joints:Float32Array.from(found.joints),rotations:Float32Array.from(found.rotations),globals:found.globals?.length?Float32Array.from(found.globals):undefined}
}

export function liveMotion(item,clip,body){
  const rest=item.a.kind==='native'&&savedRest(item.asset.source.scene,body)
  const euler=new Euler(),q=new Quaternion(),v=new Vector3()
  if(rest){
    const bones=body.jointNames.map(n=>item.node.getObjectByName(n)),poser=poserOf(body),d=new Float64Array(9*bones.length)
    if(bones.some(b=>!b))throw Error('This character is missing joints.')
    const sample=clip.sampler({rig:{...body,head:undefined}}),convert=clip.external?clip.bind(body,rest):createRetargeter(body,rest)
    return {length:clip.length,pose(time){
      d.fill(0)
      if(clip.external)convert(time,d)
      else{const keys=sample(time);convert(keys.rotations,keys.translations,d)}
      const {localTRS}=poser(rest,'a',{channels:d,skeletonOnly:true})
      bones.forEach((bone,i)=>{
        bone.position.fromArray(localTRS,10*i);bone.quaternion.fromArray(localTRS,10*i+3).normalize();bone.scale.fromArray(localTRS,10*i+7)
      })
    }}
  }
  // An imported skeleton keeps its own lengths and only turns its joints.
  if(!clip.external)throw Error('This motion needs a Humanoit character.')
  const model=modelRig(item.asset.source.scene),{jointNames,bones:source,face,scale}=model
  if(model.missing.length)throw Error('This skeleton is missing '+model.missing.slice(0,3).join(', ')+'.')
  const bones=source.map(b=>item.node.getObjectByName(b.name)),base=source.map(b=>[b.position.clone(),b.quaternion.clone()])
  const convert=clip.bind(model,model.rest),d=new Float64Array(9*bones.length),pelvis=jointNames.indexOf('pelvis')
  const parentTurn=source[pelvis].parent.getWorldQuaternion(new Quaternion()),parentScale=source[pelvis].parent.getWorldScale(new Vector3()).x
  const unface=face.clone().invert(),known=pelvis>=0&&model.parents[pelvis]>=0?new Quaternion().fromArray(model.rest.rotations,4*model.parents[pelvis]).normalize():new Quaternion()
  return {length:clip.length,pose(time){
    d.fill(0);convert(time,d)
    bones.forEach((bone,i)=>{
      const k=9*i
      if(!bone)return
      bone.quaternion.copy(base[i][1]).multiply(q.setFromEuler(euler.set(d[k+3],d[k+4],d[k+5],'ZYX')))
      if(i===pelvis)bone.position.copy(base[i][0]).add(v.fromArray(d,k).applyQuaternion(known).applyQuaternion(unface).divideScalar(scale*parentScale).applyQuaternion(q.copy(parentTurn).invert()))
    })
  }}
}
