import {Vector3} from 'three'
import {jawMatrix} from './dental-frame.js'

// A support line on the lingual side of each crown bounds a convex
// corridor for the soft tongue. Build it once per edited dentition.
const corridors=new WeakMap()
function corridor(shape){
  const cached=corridors.get(shape)
  if(cached)return cached
  const {positions:p,crowns}=shape
  const rows=[0,14].map(offset=>{
    const row=crowns.slice(offset,offset+14)
    return row.map(({start,end},i)=>{
      const a=row[Math.max(0,i-1)].start*3,b=row[Math.min(13,i+1)].start*3
      const dx=p[b]-p[a],dz=p[b+2]-p[a+2]
      const length=Math.hypot(dx,dz)
      const x=-dz/length,z=dx/length
      let bound=Infinity,tip=Infinity,slope=Infinity
      for(let k=3*start;k<3*end;k+=3){
        const d=x*p[k]+z*p[k+2],h=(offset?-1:1)*(p[k+1]-1.536)
        bound=Math.min(bound,d)
        slope=Math.min(slope,d+.43*h)
        tip=Math.min(tip,h)
      }
      return {x,z,bound,tip,slope}
    })
  })
  corridors.set(shape,rows)
  return rows
}

// Fraction of the available radius occupied by a point. A second,
// inclined support plane follows the slope of the back of each incisor.
function occupancy(planes,centre,point,upper){
  let ratio=0
  const y=(upper?1:-1)*(point.y-1.536)
  for(const {x,z,bound,tip,slope} of planes){
    // Gradually release the constraint beyond the tip during speech.
    const release=Math.max(0,tip-y-.00085)
    const slack=release*release/(release+.002)*(upper?1.78:.62)
    const origin=centre.x*x+centre.z*z
    const limit=Math.max(.002,Math.max(bound,slope-.43*y)+slack-origin-.00026)
    ratio=Math.max(ratio,(x*point.x+z*point.z-origin)/limit)
  }
  return ratio
}

function smooth(value){
  const x=Math.min(1,Math.max(0,value))
  return x*x*(3-2*x)
}

// The rig's own tongue controls stop at the teeth. This carries the tongue on:
// out over the lower incisors and the lip, then down. It works in the frame of
// the lower jaw, on the already fitted shape, and changes nothing at rest.
// `gap` is the distance between the incisors, in metres.
const rootZ=.070,tipZ=.111,edge=.106
export function tongueReach(read,gap,centreX=0){
  const signed=(a,b)=>read(b)-read(a)
  const out=read('tongueOut')*smooth((gap-.002)/.008),back=read('tongueIn')*(1-read('tongueOut'))
  const wide=signed('tongueNarrow','tongueWide'),thick=signed('tongueThin','tongueThick')
  const lift=signed('tongueDown','tongueUp'),curl=signed('tongueTipDown','tongueTipUp')
  const side=signed('tongueRight','tongueLeft'),roll=read('tongueRoll')
  if(![out,back,wide,thick,lift,curl,side,roll].some(v=>Math.abs(v)>1e-4))return null
  // Sample the middle line once. It leaves flat, clears the teeth and the lip and
  // then follows gravity, or the direction it is told to take.
  const length=out*(.046+.009*Math.max(-1,Math.min(1,(wide+thick)/2))),steps=48,end=tipZ+.055,line=[]
  let z=rootZ,y=0,x=0
  for(let i=0;i<=steps;i++){
    const t=rootZ+(end-rootZ)*i/steps,step=(end-rootZ)/steps
    const free=smooth((t-.129)/.022),tip=smooth((t-(tipZ+length-.022))/.022)
    // Inside, the palate leaves room for a small bend only.
    const inside=.30+.70*out
    const pitch=out*(-1.12*free+.62*lift*smooth((t-.112)/.040)+.25*Math.max(0,lift)*free)+(1.15*curl*tip+(1-out)*.22*lift*smooth((t-.082)/.02))*inside
    const yaw=side*(.62*smooth((t-.098)/.03)*out+.20*smooth((t-.080)/.025)*(1-out))
    if(i){z+=step*Math.cos(pitch)*Math.cos(yaw);y+=step*Math.sin(pitch);x+=step*Math.sin(yaw)}
    line.push({t,z,y,x,pitch,yaw})
  }
  return p=>{
    const s=smooth((p.z-rootZ)/(tipZ-rootZ))
    if(!s)return p
    const mid=1.539-.007*Math.min(1,(p.z-rootZ)/(tipZ-rootZ)),t=Math.min(end,p.z+length*s-.013*back*s)
    const at=Math.max(0,Math.min(steps-1e-6,(t-rootZ)/(end-rootZ)*steps)),i=Math.floor(at),k=at-i,a=line[i],b=line[i+1]
    const mix=key=>a[key]+(b[key]-a[key])*k,past=smooth((t-edge)/.012)*out
    // The arches hold the tongue sideways inside. Outside it is free.
    const room=.12+.88*past,across=(p.x-centreX)*(1+s*(.34*wide*room+(.10+.55*roll)*past))*(1-.42*out*smooth((t-(tipZ+length-.017))/.017)**2)
    const height=(p.y-mid)*(1+s*(.55*thick*room-.24*past))+roll*s*past*Math.min(.0045,22*across*across)
    // Rise over the edge of the teeth. The lip carries it from there.
    const rise=(.0125+.006*Math.max(0,-lift))*out*smooth((t-.080)/.024)
    const pitch=mix('pitch'),yaw=mix('yaw')
    p.z=mix('z')-height*Math.sin(pitch)-across*Math.sin(yaw)*s
    p.y=mid+mix('y')+rise+height*Math.cos(pitch)
    p.x=centreX+mix('x')+across*(1-s+s*Math.cos(yaw))
    return p
  }
}

// Fit the animated tongue and the adjoining oral lining in the posed
// jaw frames. The source animation stays untouched. Both the viewport
// and the exported expression targets read the same fitted points.
export function tongueFit(head,points,[upper,lower],shape,{read,free=false}={}){
  const [roof,floor]=corridor(shape)
  const local=jawMatrix(head.layout.jaws[1],points).invert()
  const toUpper=upper.clone().invert().multiply(lower)
  const centre=new Vector3(0,1.536,.077)
  const top=centre.clone().applyMatrix4(toUpper.clone().invert())
  centre.x=top.x*.5
  const at=new Vector3(),raw=new Vector3()
  const motion=new Vector3(0,1.536,.111).applyMatrix4(toUpper)
  const slide=Math.hypot(motion.x,Math.max(0,motion.z-.111))
  const pressure=smooth((slide-.0003)/.007)
  const opening=(1-pressure)*smooth((1.536-motion.y-.003)/.010)
  const names=head.layout.controls
  read??=key=>names&&head.raw?head.raw[names.indexOf(key)]??0:0
  const reach=tongueReach(read,free?.02:1.536-motion.y,centre.x)
  // Contract only the outer part of a cross-section. The curve and
  // its first derivative are continuous where contact starts.
  function limit(p,band){
    centre.y=p.y
    top.copy(centre).applyMatrix4(toUpper)
    at.copy(p).applyMatrix4(toUpper)
    const r=Math.max(occupancy(floor,centre,p,false),occupancy(roof,top,at,true))
    const edge=r-(1-band)
    if(edge>0)p.lerp(centre,1-(1-band+band*edge/(band+edge))/r)
    return p
  }
  function constrain(p,id){
    const blend=smooth((head.layout.toothUV[2*id+1]-.30)/.10)
    if(!blend)return p
    raw.copy(p)
    return limit(p.applyMatrix4(local),.14).applyMatrix4(lower).lerp(raw,1-blend)
  }

  // Spread pressure across the connected lining to avoid pinching
  // the tongue against the throat on diagonal jaw excursions.
  const ring=connection(head.layout)
  let src=new Float32Array(points.length),dst=new Float32Array(points.length)
  const p=new Vector3()
  for(const {id} of ring)constrain(p.fromArray(points,id*3),id).toArray(src,id*3)
  for(let step=0;step<22;step++){
    for(const {id,group,w} of ring){
      const weight=.65*(w+pressure*(1-w))*(1-.28*opening)
      const start=3*id
      let x=0,y=0,z=0
      for(const j of group){
        x+=src[j];y+=src[j+1];z+=src[j+2]
      }
      const s=weight/group.length
      dst[start]=src[start]*(1-weight)+x*s
      dst[start+1]=src[start+1]*(1-weight)+y*s
      dst[start+2]=src[start+2]*(1-weight)+z*s
    }
    const temp=src;src=dst;dst=temp
  }
  // Restore fullness lost to smoothing, then check the boundary
  // again on both arches. Keep a smaller margin on the final pass.
  const inv=lower.clone().invert()
  return (p,id)=>{
    p.fromArray(src,3*id).applyMatrix4(inv)
    const height=smooth((p.y-1.51)/.015)
    p.x=centre.x+(p.x-centre.x)*(1+(.05+.125*height)*(1-pressure)*(1-.58*opening))
    p.z+=(.00155+.00033*height)*(1-pressure)
    limit(p,.10)
    p.y-=.0007*(1-pressure)
    // The centre lifts and the flanks settle when no longer constrained by
    // the palate. Move the whole column together to preserve its thickness.
    const back=1-smooth((p.z-.068)/.034)
    const flank=(p.x-centre.x)/.016
    p.y+=opening*back*(.00046-0.00375*flank*flank)
    // Only the tongue itself, not the floor and the walls of the mouth.
    if(reach&&head.layout.toothUV[2*id+1]>.40){
      const tongue=smooth((head.layout.toothUV[2*id+1]-.40)/.022)
      raw.copy(p);p.lerp(reach(raw),tongue)
    }
    return p.applyMatrix4(lower)
  }
}

const layers=new WeakMap()
function connection(layout){
  const found=layers.get(layout)
  if(found)return found
  const {teeth,toothUV}=layout,adjacent=new Map()
  for(let j=0;j<teeth.length;j+=3){
    const tri=teeth.subarray(j,j+3)
    if(tri.some(i=>toothUV[i*2+1]>=.6))continue
    for(const i of tri){
      if(!adjacent.has(i))adjacent.set(i,new Set())
      for(const k of tri)if(k!==i)adjacent.get(i).add(k*3)
    }
  }
  const ring=[...adjacent.keys()].map(id=>{
    const v=toothUV[2*id+1]
    const w=1-.76*smooth((v-.365)/.155)
    return {id,group:[...adjacent.get(id)],w}
  })
  layers.set(layout,ring)
  return ring
}
