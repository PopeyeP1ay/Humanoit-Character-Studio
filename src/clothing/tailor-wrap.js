import {sections,waistHeight} from './pattern-fit.js'
import {outline} from './pattern.js'
import {jointOf} from './tailor.js'

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const mix=(a,b,t)=>a+(b-a)*t
const smooth=v=>{const t=clamp(v,0,1);return t*t*(3-2*t)}
const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const unit=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)}

// Left and right borders of an outline at any height.
function borders(panel,ox,oy){
  const path=outline(panel,12),ys=path.map(p=>p.y),y0=Math.min(...ys),y1=Math.max(...ys),n=160
  const lo=new Float64Array(n+1).fill(Infinity),hi=new Float64Array(n+1).fill(-Infinity)
  path.forEach((a,i)=>{
    const b=path[(i+1)%path.length],s=(a.y-y0)/(y1-y0)*n,e=(b.y-y0)/(y1-y0)*n
    for(let k=Math.ceil(Math.min(s,e));k<=Math.max(s,e);k++){
      const x=mix(a.x,b.x,s===e?0:(k-s)/(e-s))-ox
      lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x)
    }
  })
  // A curved hem dips below its corners. Its width stays that of the corners.
  const hem=Math.min(...panel.points.filter(p=>p.y>y1-40).map(p=>p.y))
  return y=>{
    const f=clamp((Math.min(y+oy,hem)-y0)/(y1-y0)*n,0,n),i=Math.min(n-1,Math.floor(f))
    const a=Number.isFinite(lo[i])?i:i+1,b=Number.isFinite(lo[i+1])?i+1:i
    return [mix(lo[a],lo[b],f-i),mix(hi[a],hi[b],f-i)]
  }
}
// Walk down a limb. t is metres from its first joint and may be negative.
function chain(points){
  const parts=points.slice(1).map((b,i)=>({a:points[i],d:unit(sub(b,points[i])),l:Math.hypot(...sub(b,points[i]))}))
  return t=>{
    let i=0
    while(i<parts.length-1&&t>parts[i].l)t-=parts[i++].l
    // Turn gradually through the bend so rings of cloth do not cross.
    const {a,d,l}=parts[i],next=parts[i+1],last=parts[i-1]
    const w=next&&t>l-.06?(t-l+.06)/.12:0,v=last&&t<.06?(.06-t)/.12:0
    return {at:a.map((x,k)=>x+d[k]*t),along:unit(d.map((x,k)=>x+w*((next?.d[k]??x)-x)+v*((last?.d[k]??x)-x)))}
  }
}

// Lay each made-to-measure piece around the part of the body it covers. The
// flat cut (u,v) stays exact. The sewing solver restores its lengths.
export function tailoredArrangement(pattern,{body,frame,item,layer=0}={}){
  const waist=waistHeight(frame),fit=item?.regions?.whole?.fit||{}
  const ease=clamp(1+(fit.ease||0)*.01,.25,2.5),length=clamp((fit.length??100)*.01,.1,3)
  const extra=.001*((fit.offset??3)+Math.max(0,layer)*2.5+5)
  const {at,high}=sections(body,frame,waist,extra),joint=name=>jointOf(body,frame,name)
  const top=['skirt','trousers','shorts'].includes(pattern.tailor.cut)?waist:high+.018
  const neck=joint('neck_01')[2],shoulder=joint('upperarm_l')[1],widths=new Map()
  function girth(y,side){
    const key=Math.round(y*100)*2+side
    if(!widths.has(key)){
      let sum=0,last=at(y,0,side)
      for(let i=1;i<=24;i++){const q=at(y,i/24,side);sum+=Math.hypot(q.x-last.x,q.z-last.z);last=q}
      widths.set(key,sum)
    }
    return widths.get(key)
  }
  const hips=[joint('thigh_l'),joint('thigh_r')],crotch=(hips[0][1]+hips[1][1])/2-.115*(frame.stature||170)/170

  function torso(panel,read,x,y){
    const side=Number(panel.placement==='back'),sign=side?-1:1,h=top-y*.001,[lo,hi]=read(y)
    const half=Math.max(-lo,hi,1),u=.5+x/(2*half),q=at(clamp(h,waist-.3,high-.05),u,side)
    // Cloth wider than the body stands away from it evenly. Keep the side
    // seams of a top close under the arms.
    const free=top===waist?1:smooth((shoulder-.13-h)/.12),wide=free*Math.max(0,half*.002-girth(clamp(h,waist-.3,high-.05),side))/Math.PI
    const dx=q.x-q.cx,dz=q.z-q.cz,l=Math.hypot(dx,dz)||1,out=[q.x+dx/l*wide,h,q.z+dz/l*wide]
    if(top===waist)return out
    // Bridge the shoulders from the neck to the chest.
    const s=clamp((y-Math.max(0,(Math.abs(x)-75)*.32))/120,0,1),t=smooth(s)
    return [mix(x*.001,out[0],t),h+.012*Math.sin(Math.PI*s),mix(neck+sign*.012,out[2],1-(1-s)**2)]
  }
  function leg(panel,read,x,y,left){
    const [a,b]=read(y),h=top-y*.001,inside=left?a:b,outside=left?b:a
    const s=left?'l':'r',J=['thigh_','calf_','foot_'].map(n=>joint(n+s)),down=J[0][1]-h
    const j=h>J[1][1]?0:1,f=clamp((J[j][1]-h)/(J[j][1]-J[j+1][1]),-.5,1.2),c=[0,2].map(k=>mix(J[j][k],J[j+1][k],f))
    const angle=Math.PI*clamp((x-inside)/(outside-inside),0,1),r=Math.max((b-a)/Math.PI*.001,.06),sign=panel.placement==='back'?-1:1
    const ring=[c[0]-(left?1:-1)*r*Math.cos(angle),h,c[1]+sign*r*Math.sin(angle)]
    const t=smooth((crotch+.05-h)/.07)
    if(t===1)return ring
    // Above the crotch both legs share one wrap around the hips.
    const wide=Math.abs(outside)||1,side=Number(sign<0),u=clamp(.5+x/(2*wide),0,1),q=at(clamp(h,waist-.3,waist),u,side)
    // The crotch extension folds under the body between both legs.
    const under=(left?-x:x)>0?(left?-x:x)*.001:0
    const hip=[q.x,h,q.z-sign*under*1.6]
    if(under)hip[0]=left?.004:-.004
    return hip.map((v,k)=>mix(v,ring[k],down<-.05?0:t))
  }
  const arms={}
  function arm(panel,read,x,y,left){
    const s=left?'l':'r',limb=arms[s]??=chain(['upperarm_','lowerarm_','hand_'].map(n=>joint(n+s)))
    const {at:o,along}=limb(y*.001-.018),out=left?1:-1,[a,b]=read(y),half=Math.max(b,-a,1)
    const n=[out,1.2,0],l=dot(n,along),up=unit(n.map((v,k)=>v-l*along[k]))
    // Left sleeves have their front half at negative x, right sleeves mirror it.
    let front=cross(along,up);if(front[2]<0)front=front.map(v=>-v)
    const angle=Math.PI*clamp(-out*x/half,-1,1)*.985,r=Math.max(half/Math.PI*.001,.045)
    return o.map((v,k)=>v+r*(up[k]*Math.cos(angle)+front[k]*Math.sin(angle)))
  }
  return panel=>{
    const ox=panel.layout?.x??0,oy=panel.layout?.y??0,read=borders(panel,ox,oy)
    const place=panel.wrap==='torso'?torso:panel.wrap?.startsWith('leg')?leg:arm,left=panel.wrap?.endsWith('-l')
    const grain=(panel.grain||0)*Math.PI/180,cg=Math.cos(grain),sg=Math.sin(grain)
    return p=>{
      const x=p.x-ox,y=p.y-oy,[X,Y,Z]=place(panel,read,x,y,left),u=x*.001*ease,v=y*.001*length
      return {x:X+(panel.offsetX||0)*.001,y:Y+(panel.offsetY||0)*.001,z:Z+(panel.offsetZ||0)*.001,u:cg*u+sg*v,v:sg*u-cg*v}
    }
  }
}
