// Physics values worked out from a body or an object instead of typed in.
import {Matrix4,Vector3} from 'three'
import {contactCaps} from './contact.js'

const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
// Limb thickness and volume of a body mesh. `joint(name,out)` and `positions`
// share one space and pose. Lengths come back as parts of the height.
export function measureBody(positions,index,joint){
  const a=new Vector3(),b=new Vector3(),up=new Vector3(),p=new Vector3(),seg=new Vector3()
  if(!joint('pelvis',a)||!joint('head',b))return null
  up.subVectors(b,a).normalize()
  let low=Infinity,high=-Infinity
  for(let i=0;i<positions.length;i+=3){const y=positions[i]*up.x+positions[i+1]*up.y+positions[i+2]*up.z;low=Math.min(low,y);high=Math.max(high,y)}
  const height=high-low
  if(!(height>0))return null
  const caps=contactCaps.flatMap(([part,side,from,to,r])=>{const A=new Vector3(),B=new Vector3();return joint(from,A)&&joint(to,B)?[{key:part+side,A,V:B.sub(A),r:r*height,found:[]}]:[]})
  const every=Math.max(1,Math.floor(positions.length/3/24000))
  for(let i=0;i<positions.length;i+=3*every){
    p.fromArray(positions,i)
    let best=null
    for(const c of caps){
      const t=seg.subVectors(p,c.A).dot(c.V)/Math.max(1e-12,c.V.lengthSq()),d=seg.copy(c.A).addScaledVector(c.V,clamp(t,0,1)).distanceTo(p)
      if(!best||d/c.r<best.n)best={c,t,d,n:d/c.r}
    }
    if(best&&best.t>.1&&best.t<.9)best.c.found.push(best.d)
  }
  const radii={}
  for(const {key,r,found} of caps)if(found.length>=12){found.sort((x,y)=>x-y);radii[key]=clamp(found[Math.floor(found.length*.5)],.6*r,2*r)/height}
  let volume=0
  for(let i=0;i+2<index.length;i+=3){
    const [x,y,z]=[0,1,2].map(k=>3*index[i+k])
    volume+=positions[x]*(positions[y+1]*positions[z+2]-positions[y+2]*positions[z+1])-positions[x+1]*(positions[y]*positions[z+2]-positions[y+2]*positions[z])+positions[x+2]*(positions[y]*positions[z+1]-positions[y+1]*positions[z])
  }
  return {radii,volume:Math.abs(volume)/6/height**3}
}
// A rigged model in the pose it was bound in.
export function measureModel(node,named){
  let body=null
  node.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.index&&(!body||o.geometry.attributes.position.count>body.geometry.attributes.position.count||o.name==='Fitted body'&&body.name!=='Fitted body'))body=o})
  if(!body)return null
  const at=body.geometry.attributes.position,out=new Float32Array(3*at.count),p=new Vector3(),m=new Matrix4()
  for(let i=0;i<at.count;i++)p.fromBufferAttribute(at,i).applyMatrix4(body.bindMatrix).toArray(out,3*i)
  const bones=new Map(body.skeleton.bones.map((b,i)=>[b,i]))
  return measureBody(out,body.geometry.index.array,(name,to)=>{
    const i=bones.get(named.get(name));if(i===undefined)return null
    return to.setFromMatrixPosition(m.copy(body.skeleton.boneInverses[i]).invert())
  })
}
// What automatic physics fills in. A person weighs what their body displaces;
// more body for the height means softer skin and joints that move less freely.
export function autoBody(a,shape){
  const cube=a.height**3*a.sx*a.sz,mass=shape?.volume>0?shape.volume*985*cube:70/1.75**3*cube,bmi=mass/a.height**2
  const sound=bmi>13&&bmi<60
  const kg=sound?mass:70/1.75**3*cube,b=clamp(sound?bmi:23,16,42)
  return {mass:+clamp(kg,.1,1e5).toFixed(1),firm:+clamp(.5-(b-23)*.008,.35,.6).toFixed(2),soft:+clamp(.5+(b-23)*.025,.3,.9).toFixed(2)}
}
// Upholstered furniture is mostly air.
export function autoProp(a,field){
  const s=field.box.getSize(new Vector3()),scale=a.height/s.y
  const all=s.x*s.y*s.z*scale**3*a.sx*a.sz,solid=field.volume*scale**3*a.sx*a.sz
  return {mass:+clamp(solid>.15*all?solid*80:all*35,.1,1e5).toFixed(1)}
}
