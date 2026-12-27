// Soft regions of a body in the scene. The body's own tissue solver moves them,
// driven by the finished pose, so walking, blows, pulls and drags all count.
import {Quaternion,Vector3} from 'three'
import {shapeBreasts} from '../../epic/breasts.js'
import {shapeGlutes} from '../../epic/glutes.js'
import {cageMotion} from '../../epic/soft-body.js'

export const regions=[['spine_04','breastCages'],['pelvis','gluteCages']]
const round=(v,n=6)=>+v.toFixed(n),row=v=>[round(v.x),round(v.y),round(v.z)]
// The regions of a finished model: solver input and a weight for each vertex.
// A character whose tissue was switched off stays firm.
export function softOf(body,rest,detail={}){
  if(!body?.contours?.[2]||!rest?.positions||!rest.rotations)return null
  const parts=[],n=rest.positions.length/3,weights=new Float32Array(4*n)
  regions.forEach(([joint,key],r)=>{
    const own=detail?.[r?'glutes':'breasts'],off=own?.physics===false||own?.physics?.enabled===false,at=body.jointNames.indexOf(joint)
    if(off||at<0)return
    const cages=rest[key]??(r?shapeGlutes:shapeBreasts)(body,rest,{physics:{}})[key]
    if(!cages)return
    // Without settings of its own a flat, muscular chest is firmer than a full one.
    if(!own?.physics)for(const c of cages){const k=r?1:Math.min(1,Math.max(.15,(c.depth-.03)/.03));c.limit=(c.limit??.033)*k;c.mu/=k}
    cages.forEach((c,k)=>{for(const p of c.bindings)weights[4*(p.i/3)+2*r+k]=p.edge})
    parts.push({joint,region:r,at:Array.from(rest.joints.slice(3*at,3*at+3),v=>round(v)),turn:Array.from(rest.rotations.slice(4*at,4*at+4),v=>round(v)),
      cages:cages.map(c=>({rest:c.rest.map(row),upright:c.upright.map(row),root:row(c.root),normal:row(c.normal),sign:c.sign,depth:c.depth,height:c.height,mu:c.mu,damping:c.damping,support:c.support,gravity:c.gravity,preload:c.preload,lowerSupport:c.lowerSupport??0,limit:c.limit??.033}))})
  })
  return parts.length?{parts,weights}:null
}
const three=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
export const validSoft=parts=>Array.isArray(parts)&&parts.length>0&&parts.length<=2&&parts.every(p=>[0,1].includes(p.region)&&regions[p.region][0]===p.joint&&three(p.at)&&Array.isArray(p.turn)&&p.turn.length===4&&p.turn.every(Number.isFinite)&&
  Array.isArray(p.cages)&&p.cages.length===2&&p.cages.every(c=>Array.isArray(c.rest)&&c.rest.length===27&&c.rest.every(three)&&Array.isArray(c.upright)&&c.upright.length===27&&c.upright.every(three)&&three(c.root)&&three(c.normal)&&Math.abs(c.sign)===1&&['depth','height','mu','damping','gravity','limit'].every(k=>c[k]>=0&&c[k]<1e6)&&['support','lowerSupport','preload'].every(k=>Number.isFinite(c[k]))))

const at=new Vector3(),turn=new Quaternion(),size=new Vector3()
// Moves the regions of one character. `joint(name)` gives the finished joint as
// a matrix in the scene. The result is in scene directions and metres.
export function softMotion(parts){
  const v=a=>new Vector3().fromArray(a)
  const runs=parts.map(p=>({p,motion:cageMotion({jointNames:[p.joint]},{rotations:p.turn,joints:p.at},p.cages.map(c=>({...c,rest:c.rest.map(v),upright:c.upright.map(v),root:v(c.root),normal:v(c.normal),bindings:[]})),p.joint),out:[new Vector3(),new Vector3()]}))
  const moves=Array.from({length:4},()=>new Vector3()),old=moves.map(m=>m.clone());let time=0
  return {moves,speed:0,step(dt,joint,amount=1){
    time+=dt
    for(const m of moves)m.set(0,0,0)
    for(const {p,motion,out} of runs){
      const m=joint(p.joint);if(!m)continue
      m.decompose(at,turn,size);const k=size.x||1
      motion.drive(turn,at.divideScalar(k),time)
      motion.sway(out).forEach((d,i)=>moves[2*p.region+i].copy(d).multiplyScalar(k*amount))
    }
    this.speed=0
    moves.forEach((m,i)=>{this.speed=Math.max(this.speed,m.distanceTo(old[i])/Math.max(dt,1e-3));old[i].copy(m)})
  }}
}
