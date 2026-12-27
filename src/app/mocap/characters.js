// Play a tracked performance on any rigged character in the scene, whatever its
// size, facing or bone names. The solver works from each skeleton's own rest pose.
import {AnimationClip,Euler,Matrix4,NumberKeyframeTrack,Quaternion,QuaternionKeyframeTrack,Vector3,VectorKeyframeTrack} from 'three'
import {facialMapping} from '../play-face-map.js'
import {channelWriter} from '../../motion/landmarks.js'
import {defaults,keyed,solveFace,solveTake} from './performance.js'

const plain=name=>name.replace(/^.*[:|]/,'').replace(/^(mixamorig\d*|bip0*1?|character1|def|cc_base|j_bip_[clr])[_\- .]*/i,m=>/^j_bip_l/i.test(m)?'left':/^j_bip_r/i.test(m)?'right':'').replace(/[^a-z0-9]/gi,'').toLowerCase()
// Other names for each joint, without its side.
const joints={
  pelvis:['hips','pelvis','hip'],spine_01:['spine','spine1','abdomenlower','spinelower','waist'],spine_03:['chest','spine2','spine01','chestlower','abdomenupper'],spine_05:['upperchest','spine3','spine02','chestupper'],
  neck_01:['neck','neck1','necklower','necktwist01'],head:['head'],
  clavicle:['shoulder','clavicle','collar'],upperarm:['arm','upperarm','shldr','shldrbend','uparm'],lowerarm:['forearm','lowerarm','forearmbend','elbow','lowarm'],hand:['hand','wrist'],
  thigh:['upleg','upperleg','thigh','thighbend'],calf:['leg','lowerleg','calf','shin','knee'],foot:['foot','ankle'],ball:['toebase','toes','toe','ball','toe0']
}
for(const [ours,theirs] of [['thumb',['thumb']],['index',['index','indexfinger','handindex']],['middle',['middle','middlefinger','mid','handmiddle']],['ring',['ring','ringfinger','handring']],['pinky',['little','pinky','pinkyfinger','littlefinger','handpinky']]])
  for(let i=1;i<4;i++){
    const phase=ours==='thumb'?['metacarpal','proximal','distal'][i-1]:['proximal','intermediate','distal'][i-1]
    joints[ours+'_0'+i]=[...theirs,...theirs.map(v=>'hand'+v)].flatMap(v=>[v+i,v+'0'+i,v+phase])
  }
const lookup=new Map()
for(const [ours,list] of Object.entries(joints))for(const n of list){
  if(/^(pelvis|spine|neck|head)/.test(ours))lookup.set(n,ours)
  else for(const [s,words] of [['_l',['left','l']],['_r',['right','r']]])for(const w of words)for(const v of [w+n,n+w])if(!lookup.has(v))lookup.set(v,ours+s)
}
export function matchBones(names){
  const out=new Map(),taken=new Set()
  // Exact names win. The rest are matched by meaning, first come first served.
  for(const n of names)if(/^(root|pelvis|spine_0\d|neck_0\d|head|(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball|(thumb|index|middle|ring|pinky)_0\d)_[lr])$/.test(n)){out.set(n,n);taken.add(n)}
  if(!out.has('pelvis'))for(const n of names){
    const ours=lookup.get(plain(n))
    if(ours&&!taken.has(ours)&&!out.has(n)){out.set(n,ours);taken.add(ours)}
  }
  return out
}
const needed=['pelvis','upperarm_l','lowerarm_l','upperarm_r','lowerarm_r','thigh_l','calf_l','foot_l','thigh_r','calf_r','foot_r','head']

// Rest pose of a model as it was loaded, turned to face +z and scaled to an
// adult's size. Pass the untouched asset, never a copy that is being animated.
export function modelRig(root){
  root.updateMatrixWorld(true)
  const bones=[]
  root.traverse(o=>{if(o.isBone)bones.push(o)})
  const matched=matchBones(bones.map(b=>b.name)),missing=needed.filter(n=>![...matched.values()].includes(n))
  if(!bones.length)throw Error('This object has no skeleton.')
  const used=new Set(),jointNames=bones.map((b,i)=>{let n=matched.get(b.name)??b.name;if(used.has(n))n+='#'+i;used.add(n);return n})
  const parents=bones.map(b=>bones.indexOf(b.parent)),place=[],turn=[],size=new Vector3()
  bones.forEach((b,i)=>{b.matrixWorld.decompose(place[i]=new Vector3(),turn[i]=new Quaternion(),size)})
  const at=n=>place[jointNames.indexOf(n)],left=at('thigh_l')??at('upperarm_l'),right=at('thigh_r')??at('upperarm_r')
  const across=left&&right?left.clone().sub(right):new Vector3(1,0,0)
  const face=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(across.z,across.x))
  const low=Math.min(...place.map(p=>p.y)),high=Math.max(...place.map(p=>p.y)),scale=1.6/Math.max(1e-6,high-low)
  // Stand on the floor. A rig without toes still has soles below its ankles.
  const sole=at('ball_l')?.02:.08
  return {bones,missing,matched:matched.size,face,scale,jointNames,parents,
    rest:{joints:place.flatMap(p=>{const v=p.clone().applyQuaternion(face);return [v.x*scale,(v.y-low)*scale+sole,v.z*scale]}),
      rotations:turn.flatMap(q=>face.clone().multiply(q).toArray())}}
}
export function performanceClip(take,root,{raw=false}={}){
  const model=modelRig(root),{bones,jointNames,face,scale,rest}=model,settings={...defaults,...take.settings},tracks=[],{fps}=take
  const times=Float32Array.from(take.frames,(_,i)=>i/fps),fixes=raw?null:take.fixes
  const solved=solveTake(take,model,rest,settings),write=channelWriter(model,rest),d=new Float64Array(9*bones.length),euler=new Euler(),turn=new Quaternion()
  const animated=new Set([...solved.names,...Object.keys(fixes??{}).filter(n=>jointNames.includes(n))]),values=new Map([...animated].map(n=>[n,new Float32Array(4*times.length)]))
  const base=bones.map(b=>b.quaternion.clone())
  times.forEach((time,f)=>{
    d.fill(0)
    for(const name of animated){
      const i=jointNames.indexOf(name),list=solved.turns.get(name),fix=fixes?.[name]&&keyed(fixes[name],time)
      if(list)write(i,list[f],d)
      if(Array.isArray(fix))write.after(i,turn.setFromEuler(euler.set(...fix.map(v=>v*Math.PI/180),'YXZ')),d)
      turn.setFromEuler(euler.set(d[9*i+3],d[9*i+4],d[9*i+5],'ZYX')).premultiply(base[i]).toArray(values.get(name),4*f)
    }
  })
  for(const [name,list] of values)tracks.push(new QuaternionKeyframeTrack(bones[jointNames.indexOf(name)].name+'.quaternion',times,list))
  const pelvis=jointNames.indexOf('pelvis')
  if(pelvis>=0&&solved.turns.has('pelvis')){
    // Travel in the hips' own parent space, at this character's scale.
    const bone=bones[pelvis],back=new Matrix4().copy(bone.parent.matrixWorld).invert(),zero=new Vector3().applyMatrix4(back),unface=face.clone().invert()
    const list=new Float32Array(3*times.length),v=new Vector3()
    solved.root.forEach((p,f)=>{
      v.copy(p);const move=fixes?.root&&keyed(fixes.root,times[f]);if(move)v.add(new Vector3(...move))
      v.applyQuaternion(unface).divideScalar(scale).applyMatrix4(back).sub(zero).add(bone.position).toArray(list,3*f)
    })
    tracks.push(new VectorKeyframeTrack(bone.name+'.position',times,list))
  }
  const report={joints:animated.size,missing:model.missing,face:0,unsupported:[]}
  if(take.face&&settings.tracks?.face!==false)addFace(root,take,settings,fixes,times,tracks,report)
  if(!tracks.length)throw Error('No joints or expressions of this character match the performance.')
  return {clip:new AnimationClip('Performance',take.length,tracks),report}
}
const key=n=>n.replace(/^.*[.:]/,'').replace(/_L$/,'Left').replace(/_R$/,'Right').replace(/[^a-z0-9]/gi,'').toLowerCase()
function addFace(root,take,settings,fixes,times,tracks,report){
  const face=solveFace(take,settings),done=new Set(),gain=settings.expression??1,floor=take.neutral??{}
  root.traverse(mesh=>{
    const dictionary=mesh.morphTargetDictionary
    if(!dictionary||!mesh.name)return
    const names=Object.keys(dictionary),byKey=new Map(names.map(n=>[key(n),n])),channels=[]
    // ARKit names map one to one. Humanoit's own controls use the shared map.
    for(const source of face.names){const target=byKey.get(key(source));if(target)channels.push([source,target])}
    const add=(target,read)=>{const list=new Float32Array(times.length);times.forEach((t,i)=>{list[i]=read(t,i)});tracks.push(new NumberKeyframeTrack(mesh.name+'.morphTargetInfluences['+target+']',times,list))}
    if(channels.length){
      const cache=Array.from(times,t=>face.at(t,fixes))
      for(const [source,target] of channels){done.add(source);const low=floor[source]??0;add(target,(_,i)=>Math.max(0,Math.min(1,(cache[i][source]-low)/Math.max(.15,1-low)*gain)))}
      return
    }
    const map=facialMapping(names)
    if(!map.count)return
    const zero=new Float32Array(names.length),frames=Array.from(times,t=>map.apply(zero.slice(),zero,face.at(t,fixes),floor,gain))
    names.forEach((n,i)=>{if(frames.some(f=>f[i]>.001))add(n,(_,f)=>frames[f][i])})
    for(const n of face.names)done.add(n)
  })
  report.face=done.size;report.unsupported=face.names.filter(n=>!done.has(n))
}

// A plain BVH of the solved skeleton in centimetres. Body and hands only.
export function takeBVH(take,rig,rest,settings={}){
  const solved=solveTake(take,rig,rest,{...take.settings,...settings})
  const wanted=n=>n==='pelvis'||/^(spine|neck|head|clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball|thumb|index|middle|ring|pinky)(_0\d)?(_[lr])?$/.test(n)
  const ids=rig.jointNames.map((n,i)=>wanted(n)?i:-1).filter(i=>i>=0),place=i=>new Vector3().fromArray(rest.joints,3*i)
  const up=i=>{let p=rig.parents[i];while(p>=0&&!ids.includes(p))p=rig.parents[p];return p},order=[],n=v=>v.toFixed(4)
  const kids=p=>ids.filter(i=>up(i)===p)
  const node=(i,pad)=>{
    order.push(i)
    const p=up(i),o=place(i).sub(p<0?new Vector3():place(p)).multiplyScalar(100),children=kids(i),offset=pad+'\tOFFSET '+[o.x,o.y,o.z].map(n).join(' ')
    return [pad+(p<0?'ROOT ':'JOINT ')+rig.jointNames[i],pad+'{',offset,pad+'\tCHANNELS '+(p<0?'6 Xposition Yposition Zposition':'3')+' Zrotation Xrotation Yrotation',
      ...(children.length?children.flatMap(c=>node(c,pad+'\t')):[pad+'\tEnd Site',pad+'\t{',pad+'\t\tOFFSET 0 2 0',pad+'\t}']),pad+'}']
  }
  const root=rig.jointNames.indexOf('pelvis'),head=node(root,''),lines=[],e=new Euler(),q=new Quaternion()
  for(let f=0;f<take.frames.length;f++){
    // World turns from rest. BVH joints have no rest rotation of their own.
    const world=new Map(),row=[]
    for(const i of order){
      const name=rig.jointNames[i],list=solved.turns.get(name),fix=take.fixes?.[name]&&keyed(take.fixes[name],f/take.fps),p=up(i)
      const local=list?list[f].clone():new Quaternion()
      if(Array.isArray(fix))local.premultiply(q.setFromEuler(e.set(...fix.map(v=>v*Math.PI/180),'YXZ')))
      world.set(i,p<0?local:world.get(p).clone().multiply(local))
      if(p<0){const v=place(i).add(solved.root[f]).multiplyScalar(100);row.push(v.x,v.y,v.z)}
      e.setFromQuaternion(local,'ZXY');row.push(e.z*180/Math.PI,e.x*180/Math.PI,e.y*180/Math.PI)
    }
    lines.push(row.map(n).join(' '))
  }
  return 'HIERARCHY\n'+head.join('\n')+'\nMOTION\nFrames: '+lines.length+'\nFrame Time: '+(1/take.fps).toFixed(6)+'\n'+lines.join('\n')+'\n'
}
