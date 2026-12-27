// Mouths that open around what is put into them. The lips are a small frame on
// the head: x to the left corner, y up, z out of the mouth, zero where the lips
// meet. Lengths are in the character's own metres.
import {Matrix4,Quaternion,Vector3} from 'three'
import {HEAD} from '../../head/archive.js'

const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x))
// Vertices of the face topology.
const seal=12691,corner=6135,brow=16044,chin=16958,upper=2909
export const mouthShapes=['Mouth open','Mouth round','Mouth lift','Mouth tongue','Mouth press']
export const mouthKeys=['open','round','lift','tongue','press']
// `head` takes the head joint to the space of the positions. `open` and `round`
// are the same face with each shape at full strength.
// `lift` is the same for the upper lip alone. `edges` are the front teeth and the
// tongue: {upper,lower,opened,tongue,tongueOpen,tongueDown}, all points.
export function measureMouth(positions,head,{open,round,lift=null,edges=null},mirror){
  const at=(list,i)=>new Vector3().fromArray(list,3*i)
  if(positions.length<3*HEAD)return null
  const a=at(positions,corner),b=at(positions,mirror),x=a.clone().sub(b),half=x.length()/2
  if(x.x<0)x.negate()
  x.normalize()
  const y=at(positions,brow).sub(at(positions,chin));y.addScaledVector(x,-y.dot(x)).normalize()
  const z=new Vector3().crossVectors(x,y),o=at(positions,seal)
  const M=new Matrix4().makeBasis(x,y,z).setPosition(o)
  const moved=(list,i)=>at(list,i).sub(at(positions,i)).dot(y)
  const jaw=-moved(open,seal),down=-moved(round,seal),up=moved(round,upper)
  if(!(jaw>.004)||!(half>.008))return null
  const into=M.clone().invert(),y3=p=>p.clone().applyMatrix4(into).y,more={}
  const raised=lift?moved(lift,upper):0
  if(raised>.001)more.lift=raised
  if(edges){
    const drop=y3(edges.lower)-y3(edges.opened),at=edges.upper.clone().applyMatrix4(into)
    if(drop>.004&&at.z<0&&at.z>-.04&&Math.abs(at.y)<.015){
      more.teeth={up:Math.min(at.y,.004),z:at.z,drop}
      if(edges.tongue){
        const top=y3(edges.tongue),jawed=top-y3(edges.tongueOpen),down=y3(edges.tongueOpen)-y3(edges.tongueDown)
        if(down>.0005)more.tongue={top,drop:Math.max(0,jawed),down}
      }
    }
  }
  return {at:M.premultiply(head.clone().invert()).toArray(),half,jaw,down:Math.max(0,down),up:Math.max(0,up),...more}
}
export const validMouth=m=>!!m&&Array.isArray(m.at)&&m.at.length===16&&m.at.every(Number.isFinite)&&['half','jaw'].every(k=>m[k]>.001&&m[k]<.5)&&['down','up'].every(k=>m[k]>=0&&m[k]<.5)&&(m.lift===undefined||m.lift>0&&m.lift<.5)&&
  [m.teeth,m.tongue].every(t=>t===undefined||t&&typeof t==='object'&&Object.values(t).every(v=>Number.isFinite(v)&&Math.abs(v)<.5))&&(!m.teeth||m.teeth.drop>.001&&Number.isFinite(m.teeth.up)&&Number.isFinite(m.teeth.z))&&(!m.tongue||m.tongue.down>0&&Number.isFinite(m.tongue.top)&&Number.isFinite(m.tongue.drop))

// How deep each vertex of the closed face lies behind the lips, 0 to 1. The
// faces of the mouth's inside are drawn darker by it.
export function mouthDepth(positions,lips){
  const into=lips.clone().invert(),out=new Float32Array(positions.length/3),q=new Vector3()
  for(let i=0;i<out.length;i++){
    q.fromArray(positions,3*i).applyMatrix4(into)
    if(Math.abs(q.x)>.034||q.y>.02||q.y<-.03||q.z<-.08)continue
    const skin=-.013*(q.x/.025)**2
    out[i]=clamp((skin-.004-q.z)/.014)
  }
  return out
}
// Largest thing that goes in: how far below and above the line of the lips.
const most=.8,slack=.004
export const roomOf=m=>({low:m.jaw+most*m.down,high:slack+most*Math.max(m.up,m.lift??0)})
// How the mouth must look for a slice that reaches `low` below and `high` above
// the lips and `wide` to a side. Null when it does not fit.
export function shapeFor(m,{low,high,wide}){
  const room=roomOf(m)
  if(low>room.low||high>room.high||wide>m.half+slack)return null
  low=Math.max(0,low)
  let round=.6*clamp(1-wide/m.half)*clamp(low/.01)
  round=Math.max(round,(low-m.jaw)/(m.down||1),m.lift?0:(high-slack)/(m.up||1))
  // The upper lip rises by itself. The lower one goes with the jaw.
  if(m.lift)return {open:clamp((low-round*m.down)/m.jaw),round:clamp(round),lift:clamp((high-slack-round*m.up)/m.lift)}
  return {open:clamp((low-round*m.down)/m.jaw),round:clamp(round)}
}
const p=new Vector3(),n=new Vector3(),place=new Vector3(),turn=new Quaternion(),size=new Vector3()
const grid=.004,give=.0012,inside=-.014,front=.008,far=.036
// Look at one object from a mouth. `frame` takes the lips to the scene, `sample`
// gives the distance to the object's surface there.
export function bite(m,frame,sample){
  frame.decompose(place,turn,size)
  const k=size.x,read=(x,y,z)=>sample(p.set(x,y,z).applyMatrix4(frame),n)/k
  const wide=m.half+.012,low=roomOf(m).low+.012,high=.02,mid=(high-low)/2,reach=Math.hypot(wide,(high+low)/2)
  if(read(0,mid,.01)>reach+.03)return null
  const slice=z=>{
    if(read(0,mid,z)>reach)return null
    let s=null
    for(let y=-low;y<=high;y+=grid)for(let x=-wide;x<=wide;x+=grid){
      const d=read(x,y,z)
      if(d>.0015)continue
      s??={low:-1,high:-1,wide:0}
      s.low=Math.max(s.low,-y-d);s.high=Math.max(s.high,y-d);s.wide=Math.max(s.wide,Math.abs(x)-d)
    }
    return s
  }
  // Between the lips, everything there counts.
  let now=null
  for(let z=inside;z<=front+1e-6;z+=.0055){
    const s=slice(z);if(!s)continue
    now=now?{low:Math.max(now.low,s.low),high:Math.max(now.high,s.high),wide:Math.max(now.wide,s.wide)}:s
  }
  if(now){
    // Lips are soft. They close a little into what they hold and get thinner.
    const tight={low:Math.max(0,now.low-give),high:now.high>0?Math.max(0,now.high-give):now.high,wide:now.wide}
    const shape=shapeFor(m,tight);if(!shape)return null
    const out={...shape,press:.7*clamp((now.low+Math.max(0,now.high))/.016),in:true}
    const {teeth,tongue}=m
    if(teeth){
      // Teeth do not give at all: the jaw opens until the lower row is clear.
      let row=null
      for(let z=teeth.z-.007;z<=teeth.z+.004;z+=.0037){const s=slice(z);if(s)row=row?{low:Math.max(row.low,s.low),high:Math.max(row.high,s.high)}:s}
      if(row){
        const need=(row.low+teeth.up)/teeth.drop
        if(need>1.02)return null
        out.open=Math.max(out.open,clamp(need));out.clash=Math.max(0,row.high-teeth.up);out.low=row.low
      }
      if(tongue){
        let over=0
        for(const back of [.009,.017,.025]){const s=slice(teeth.z-back);if(s)over=Math.max(over,tongue.top-out.open*tongue.drop+s.low)}
        out.tongue=clamp(over/tongue.down)
      }
    }
    return out
  }
  // In front of them, the end that arrives first. The mouth gets ready for it.
  for(let z=front+.0055;z<=far;z+=.0055){
    const s=slice(z);if(!s)continue
    const shape=shapeFor(m,s),near=1-(z-front)/(far-front+.004)
    return shape&&{open:shape.open*near,round:shape.round*near,...shape.lift!==undefined&&{lift:shape.lift*near},in:false}
  }
  return null
}
// Follow the wanted shape without jumping.
export function easeMouth(now,to,dt){
  const k=1-Math.exp(-dt/.07)
  for(const key of mouthKeys){now[key]??=0;now[key]+=((to?.[key]??0)-now[key])*k;if(Math.abs(now[key]-(to?.[key]??0))<.002)now[key]=to?.[key]??0}
  now.moving=mouthKeys.some(key=>now[key]!==(to?.[key]??0))
  return now
}

// Which end of an object goes in, from dots on its surface in scene metres and
// the mouth's scale. Gives the turn and the place of the object in the lip frame.
export function fitObject(m,dots,k=1){
  const min=new Vector3(Infinity,Infinity,Infinity),max=min.clone().negate()
  for(let i=0;i<dots.length;i+=3){p.fromArray(dots,i);min.min(p);max.max(p)}
  const dims=max.clone().sub(min),axis=dims.toArray().indexOf(Math.max(...dims)),others=[0,1,2].filter(i=>i!==axis)
  const room=roomOf(m),cap=Math.min(k*(room.low+room.high),2*k*m.half),long=dims.getComponent(axis),bins=12
  let best=null,least=Infinity
  for(const end of [1,-1]){
    const depth=Math.min(long,.045*k),slices=Array.from({length:bins},()=>null),tip=end>0?max.getComponent(axis):min.getComponent(axis)
    for(let i=0;i<dots.length;i+=3){
      const away=Math.abs(tip-dots[i+axis]);if(away>depth)continue
      const s=slices[Math.min(bins-1,Math.floor(away/depth*bins))]??=[Infinity,-Infinity,Infinity,-Infinity]
      others.forEach((o,j)=>{const v=dots[i+o];s[2*j]=Math.min(s[2*j],v);s[2*j+1]=Math.max(s[2*j+1],v)})
    }
    const thick=slices.map(s=>s?Math.max(s[1]-s[0],s[3]-s[2]):0),widest=Math.max(...thick)
    least=Math.min(least,widest)
    if(widest>cap||best&&best.widest>=widest)continue
    const at=thick.findIndex(t=>t>=.94*widest),s=slices[at],centre=new Vector3()
    centre.setComponent(axis,tip-end*Math.max(Math.min(depth,.012*k),(at+.5)/bins*depth))
    others.forEach((o,j)=>centre.setComponent(o,(s[2*j]+s[2*j+1])/2))
    best={widest,centre,dir:new Vector3().setComponent(axis,end)}
  }
  if(!best)return {least,cap}
  const q=new Quaternion().setFromUnitVectors(best.dir,new Vector3(0,0,-1))
  const top=Math.min(.002,room.high,m.teeth?.up??1),to=new Vector3(0,top-best.widest/k/2,-.004)
  return {turn:q,at:to.sub(best.centre.applyQuaternion(q).divideScalar(k)),widest:best.widest,cap}
}
