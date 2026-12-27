import {validSmoke} from '../../motion/smoking.js'
import {validSteps} from '../../motion/sequence.js'
import {motions} from './tracks.js'
import {actor,kinds} from './simulation.js'
import {contactJoints} from './contact.js'
// Version 1 stored imported actors only. Version 2 adds entity ids, hierarchy and
// one editable Humanoit project per native character. Both open.
export function packScene(actors,assets,time,creator,projects=[],takes=[]){
  const data=new TextEncoder().encode(JSON.stringify({format:'Humanoit cast',version:2,actors,time,creator,
    sizes:assets.map(a=>a.byteLength),projectSizes:projects.map(p=>p.byteLength),
    takes:takes.map(({id,label,bytes})=>({id,label,size:bytes.byteLength}))}))
  if(data.length>2**20)throw Error("Scene metadata exceeds 1 MiB.")
  const header=new DataView(new ArrayBuffer(4))
  header.setUint32(0,data.length,true)
  return new Blob([header,data,...assets,...projects,...takes.map(t=>t.bytes)])
}
export function unpackScene(bytes){
  if(bytes.byteLength<4)throw Error('Invalid scene header.')
  const length=new DataView(bytes).getUint32(0,true)
  if(length>2**20||length+4>bytes.byteLength)throw Error('Invalid scene header.')
  const {format,version,actors,time,creator,sizes,projectSizes=[],takes:recorded=[]}=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,4,length)))
  const valid=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max
  if(format!=='Humanoit cast'||![1,2].includes(version)||!Array.isArray(actors)||!Array.isArray(sizes)||!Array.isArray(projectSizes)||!Array.isArray(recorded)||!valid(time,0,1e6))throw Error('Unsupported scene.')
  let pos=4+length
  function read(n){
    if(!Number.isSafeInteger(n)||n<20||pos+n>bytes.byteLength)throw Error('Invalid scene asset.')
    const data=bytes.slice(pos,pos+n);pos+=n;return data
  }
  const assets=sizes.map(read),projects=projectSizes.map(read)
  const takes=recorded.map(t=>{
    if(!t||!/^[\w-]{1,40}$/.test(t.id)||typeof t.label!=='string'||t.label.length>100)throw Error('Invalid performance.')
    return {id:t.id,label:t.label,bytes:read(t.size)}
  })
  if(pos!==bytes.byteLength)throw Error('Unexpected data after scene.')
  if(creator!==undefined&&(!creator||creator.asset!==-1||creator.clip!==-1))throw Error('Invalid Creator.')
  const ids=new Set()
  const joints=(o,ok)=>o===null||typeof o==='object'&&!Array.isArray(o)&&Object.entries(o).every(([k,v])=>contactJoints.includes(k)&&ok(v))
  function clean(source){
    if(!source||typeof source!=='object')throw Error('Invalid actor.')
    const base=actor()
    if(source===creator)base.kind='native'
    // Older scenes keep the numbers that were typed in.
    if(source.auto===undefined&&(source.mass>0||source.firm!==undefined&&source.firm!==.5||source.soft!==undefined&&source.soft!==.5))base.auto=false
    const a=Object.fromEntries(Object.keys(base).map(k=>[k,source[k]===undefined?base[k]:source[k]]))
    if(typeof a.name!=='string'||a.name.length>100||!Number.isInteger(a.asset)||(source!==creator&&!assets[a.asset])||
      !valid(a.height,.001,1000)||!['x','y','z','pitch','yaw','roll','vx','vy','vz'].every(k=>valid(a[k],-10000,10000))||
      !['sx','sz','girth'].every(k=>valid(a[k],.0001,10000))||!valid(a.mass,0,1e6)||!valid(a.firm,0,1)||!valid(a.soft,0,1)||!valid(a.bounce,0,1)||!valid(a.range,.1,2)||!valid(a.react,0,3)||!valid(a.sway,0,2)||!valid(a.grip,0,2)||
      !joints(a.pose,q=>Array.isArray(q)&&q.length===4&&q.every(v=>valid(v,-1.01,1.01))&&Math.hypot(...q)>.9)||!joints(a.stiff,v=>valid(v,0,1))||
      ![a.holdLeft,a.holdRight].every(h=>h===null||typeof h==='string'&&/^[\w-]{1,40}\|[a-z]{2,12}\|[lr]?$/.test(h))||
      !(a.hips===null||Array.isArray(a.hips)&&a.hips.length===3&&a.hips.every(v=>valid(v,-2,2)))||
      !(a.bite===null||typeof a.bite==='object'&&typeof a.bite.to==='string'&&/^[\w-]{1,40}$/.test(a.bite.to)&&Array.isArray(a.bite.at)&&a.bite.at.length===7&&a.bite.at.every(v=>valid(v,-1000,1000))&&Math.hypot(...a.bite.at.slice(3))>.9)||
      !validSmoke(a.smoke)||!valid(a.speed,0,4)||!Number.isInteger(a.clip)||a.clip< -1||!kinds.includes(a.kind)||
      a.play!==null&&!/^[\w-]{1,60}$/.test(a.play)||
      !validSteps(a.then)||
      a.take!==null&&typeof a.take!=='string'||!valid(a.takeStart,-1000,1e6)||
      !/^[\w-]{1,40}$/.test(a.id)||ids.has(a.id)||a.parent!==null&&typeof a.parent!=='string'||
      !['visible','locked','collide','skeleton','auto','pushable','lips'].every(k=>typeof a[k]==='boolean')||
      !Array.isArray(a.hidden)||a.hidden.length>2000||!a.hidden.every(n=>typeof n==='string'))throw Error('Invalid actor.')
    ids.add(a.id)
    if(!takes.some(t=>t.id===a.take))a.take=null
    if(!Array.isArray(a.keys)||!motions.some(([id])=>id===a.motion))throw Error('Invalid motion.')
    let last=-1
    a.keys=a.keys.map(({time,x,y,z,yaw})=>{
      if(!valid(time,0,1e6)||time<=last||![x,y,z,yaw].every(n=>valid(n,-10000,10000)))throw Error('Invalid movement key.')
      last=time
      return {time,x,y,z,yaw}
    })
    const project=source.project??-1
    if(!Number.isInteger(project)||project!==-1&&!projects[project])throw Error('Invalid character project.')
    return [a,project]
  }
  const lead=creator&&clean(creator),list=actors.map(clean)
  // A missing parent becomes a root. A cycle has no root and is corrupt.
  const parents=new Map([...(lead?[lead]:[]),...list].map(([a])=>[a.id,a]))
  for(const a of parents.values()){
    if(!parents.has(a.parent))a.parent=null
    const seen=new Set([a.id])
    for(let up=a.parent;up;up=parents.get(up)?.parent){
      if(seen.has(up))throw Error('Invalid scene hierarchy.')
      seen.add(up)
    }
  }
  return {time,assets,projects,takes,actors:list.map(([a])=>a),actorProjects:list.map(([,p])=>p),
    creator:lead?.[0],creatorProject:lead?.[1]??-1}
}
