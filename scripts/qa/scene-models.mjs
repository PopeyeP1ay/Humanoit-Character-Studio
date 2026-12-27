// Synthetic GLB fixtures for scene tests. No third-party data.
import * as T from 'three'
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

globalThis.FileReader??=class{
  readAsArrayBuffer(blob){blob.arrayBuffer().then(r=>{this.result=r;this.onloadend?.()})}
  readAsDataURL(blob){blob.arrayBuffer().then(r=>{this.result='data:;base64,'+Buffer.from(r).toString('base64');this.onloadend?.()})}
}
const pack=async(node,animations=[])=>Buffer.from(await new GLTFExporter().parseAsync(node,{binary:true,animations}))

// A two-bone skinned figure, 1.7 m tall, with one clip.
export function tube(){
  const g=new T.CylinderGeometry(.2,.25,1.7,16,8);g.translate(0,.85,0)
  const n=g.attributes.position.count,index=new Uint16Array(n*4),weight=new Float32Array(n*4)
  for(let i=0;i<n;i++){
    const t=Math.min(1,Math.max(0,g.attributes.position.getY(i)/1.7))
    index[i*4+1]=1;weight[i*4]=1-t;weight[i*4+1]=t
  }
  g.setAttribute('skinIndex',new T.BufferAttribute(index,4));g.setAttribute('skinWeight',new T.BufferAttribute(weight,4))
  const hips=new T.Bone(),spine=new T.Bone()
  hips.name='Hips';spine.name='Spine';spine.position.y=.85;hips.add(spine)
  const mesh=new T.SkinnedMesh(g,new T.MeshStandardMaterial({color:0xcc7744}))
  mesh.name='Tube body'
  const root=new T.Group();root.add(hips,mesh);root.updateMatrixWorld(true);mesh.bind(new T.Skeleton([hips,spine]))
  const bent=new T.Quaternion().setFromEuler(new T.Euler(0,0,.6))
  return pack(root,[new T.AnimationClip('Bend',1,[
    new T.QuaternionKeyframeTrack('Spine.quaternion',[0,.5,1],[0,0,0,1,...bent.toArray(),0,0,0,1])])])
}
export function crate(){
  const mesh=new T.Mesh(new T.BoxGeometry(1,.5,.6),new T.MeshStandardMaterial({color:0x4477cc}))
  mesh.name='Crate'
  return pack(mesh)
}

// A character with Mixamo bone names, straight T-pose arms, sizes in centimetres
// under a scaled root, and ARKit mouth and blink targets on its head.
export function mannequin(){
  const at={Hips:[0,95,0],Spine:[0,105,0],Spine1:[0,118,0],Spine2:[0,130,0],Neck:[0,148,0],Head:[0,156,0]},up={Hips:null,Spine:'Hips',Spine1:'Spine',Spine2:'Spine1',Neck:'Spine2',Head:'Neck'}
  for(const [s,k] of [['Left',1],['Right',-1]]){
    Object.assign(at,{[s+'Shoulder']:[6*k,144,0],[s+'Arm']:[18*k,144,0],[s+'ForeArm']:[46*k,144,0],[s+'Hand']:[71*k,144,0],[s+'HandMiddle1']:[80*k,144,0],[s+'HandIndex1']:[80*k,144,3],[s+'HandPinky1']:[79*k,144,-4],
      [s+'UpLeg']:[10*k,92,0],[s+'Leg']:[10*k,50,1],[s+'Foot']:[10*k,9,0],[s+'ToeBase']:[10*k,2,14]})
    Object.assign(up,{[s+'Shoulder']:'Spine2',[s+'Arm']:s+'Shoulder',[s+'ForeArm']:s+'Arm',[s+'Hand']:s+'ForeArm',[s+'HandMiddle1']:s+'Hand',[s+'HandIndex1']:s+'Hand',[s+'HandPinky1']:s+'Hand',[s+'UpLeg']:'Hips',[s+'Leg']:s+'UpLeg',[s+'Foot']:s+'Leg',[s+'ToeBase']:s+'Foot'})
  }
  const names=Object.keys(at),bones=names.map(n=>{const b=new T.Bone();b.name='mixamorig'+n;return b}),root=new T.Group(),parts=[],a=new T.Vector3(),b=new T.Vector3()
  root.scale.setScalar(.01)
  names.forEach((n,i)=>{a.fromArray(at[n]);if(up[n]){bones[i].position.copy(a).sub(b.fromArray(at[up[n]]));bones[names.indexOf(up[n])].add(bones[i])}else{bones[i].position.copy(a);root.add(bones[i])}})
  const limb=(from,to,r,bone)=>{
    a.fromArray(from);b.fromArray(to)
    const g=new T.CylinderGeometry(r,r,a.distanceTo(b),10);g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize()));g.translate(...a.clone().add(b).multiplyScalar(.5).toArray())
    const n=g.attributes.position.count,index=new Uint16Array(4*n),weight=new Float32Array(4*n)
    for(let i=0;i<n;i++){index[4*i]=bone;weight[4*i]=1}
    g.setAttribute('skinIndex',new T.BufferAttribute(index,4));g.setAttribute('skinWeight',new T.BufferAttribute(weight,4));parts.push(g)
  }
  for(const n of names)if(up[n])limb(at[up[n]],at[n],/Hips|Spine/.test(up[n])&&!/Leg|Shoulder/.test(n)?12:/Leg/.test(n)?6:3.5,names.indexOf(up[n]))
  limb([0,152,0],[0,174,0],9,names.indexOf('Head'))
  const mesh=new T.SkinnedMesh(mergeGeometries(parts),new T.MeshStandardMaterial({color:0x7f9ccf}));mesh.name='Mannequin'
  root.add(mesh);root.updateMatrixWorld(true);mesh.bind(new T.Skeleton(bones),mesh.matrixWorld)
  const chin=new T.BoxGeometry(6,3,4);chin.translate(0,3,9)
  const open=chin.attributes.position.clone();for(let i=0;i<open.count;i++)open.setXYZ(i,0,-6,0)
  const blink=chin.attributes.position.clone();for(let i=0;i<blink.count;i++)blink.setXYZ(i,1,0,0)
  chin.morphAttributes.position=[open,blink];chin.morphTargetsRelative=true
  const jaw=new T.Mesh(chin,new T.MeshStandardMaterial({color:0xddaa88}));jaw.name='Jaw';jaw.updateMorphTargets();jaw.morphTargetDictionary={jawOpen:0,eyeBlinkLeft:1}
  bones[names.indexOf('Head')].add(jaw)
  return pack(root)
}
