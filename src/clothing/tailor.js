import {sections,waistHeight} from './pattern-fit.js'

// Made-to-measure drafting. The block proportions (ease shares, crotch reach,
// armhole depth and neck drop) follow FashionCraft's MIT drafts, see
// public/licenses/FashionCraft.txt. Curves, measuring and placement are ours.
export const cuts={
  tshirt:'T-shirt',longsleeve:'Long-sleeve top',tank:'Tank top',dress:'Dress',skirt:'Skirt',trousers:'Trousers',shorts:'Shorts'
}
export const fits={slim:.55,regular:1,loose:1.9}
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))

function perimeter(points){
  if(points.length<3)return 0
  points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const half=list=>{
    const out=[]
    for(const p of list){
      while(out.length>1){
        const a=out.at(-2),b=out.at(-1)
        if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>0)break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0,-1)
  }
  const hull=[...half(points),...half(points.slice().reverse())]
  return hull.reduce((sum,p,i)=>{const q=hull[(i+1)%hull.length];return sum+Math.hypot(p[0]-q[0],p[1]-q[1])},0)
}

export function jointOf(body,frame,name){
  const i=body.jointNames.indexOf(name)
  if(i<0)throw Error('This body has no '+name+' joint to measure from.')
  return Array.from(frame.joints.slice(3*i,3*i+3))
}

// Tape measurements in mm, taken on the skin in the sewing stance.
export function measureBody(body,frame){
  const waistY=waistHeight(frame),{high}=sections(body,frame,waistY,0),p=frame.positions,t=body.triangles,r=body.regions??{}
  const armed=i=>Math.max(r.bicep?.[i]||0,r.forearm?.[i]||0,r.hand?.[i]||0,r.elbow?.[i]||0,r.wrist?.[i]||0)>.35
  // The tape is the convex outline where a plane cuts the skin.
  function girth(o,n,keep){
    const u=Math.abs(n[1])>.9?[1,0,0]:[0,0,1],d=u[0]*n[0]+u[1]*n[1]+u[2]*n[2],a=u.map((v,i)=>v-d*n[i]),l=Math.hypot(...a)
    for(let i=0;i<3;i++)a[i]/=l
    const b=[n[1]*a[2]-n[2]*a[1],n[2]*a[0]-n[0]*a[2],n[0]*a[1]-n[1]*a[0]],points=[]
    const side=k=>(p[k]-o[0])*n[0]+(p[k+1]-o[1])*n[1]+(p[k+2]-o[2])*n[2]
    for(let i=0;i<t.length;i+=3){
      if(!keep(t[i]))continue
      for(let e=0;e<3;e++){
        const j=3*t[i+e],k=3*t[i+(e+1)%3],f=side(j),g=side(k)
        if((f<0)===(g<0))continue
        const w=f/(f-g),q=[0,1,2].map(h=>p[j+h]+w*(p[k+h]-p[j+h])-o[h])
        points.push([q[0]*a[0]+q[1]*a[1]+q[2]*a[2],q[0]*b[0]+q[1]*b[1]+q[2]*b[2]])
      }
    }
    return perimeter(points)*1000
  }
  const around=y=>girth([0,y,0],[0,1,0],i=>!armed(i))
  const widest=(from,to)=>{
    let best={girth:0,y:from}
    for(let y=from;y<=to;y+=.015){const g=around(y);if(g>best.girth)best={girth:g,y}}
    return best
  }
  const joint=name=>jointOf(body,frame,name),span=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])
  const shoulder=joint('upperarm_l'),elbow=joint('lowerarm_l'),wrist=joint('hand_l'),hip=joint('thigh_l'),knee=joint('calf_l'),ankle=joint('foot_l')
  const between=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f),axis=(a,b)=>a.map((v,i)=>(b[i]-v)/span(a,b))
  let crotch=Infinity
  for(let i=0;i<p.length;i+=3)if(Math.abs(p[i])<.006&&p[i+1]>knee[1]&&p[i+1]<waistY-.08)crotch=Math.min(crotch,p[i+1])
  if(!Number.isFinite(crotch))crotch=hip[1]-.1
  const seat=widest(hip[1]-.012,waistY-.08),bust=widest(waistY+.1,shoulder[1]-.05)
  const limb=(a,b,f,keep)=>girth(between(a,b,f),axis(a,b),keep),left=i=>p[3*i]>.01&&!armed(i)
  const mm=v=>1000*v
  return {waist:around(waistY),hip:seat.girth,bust:bust.girth,hipDepth:mm(waistY-seat.y),rise:mm(waistY-crotch),
    torso:mm(high-waistY),outseam:mm(waistY-ankle[1]),shoulder:2*mm(Math.abs(shoulder[0])),
    upperArm:limb(shoulder,elbow,.48,i=>armed(i)&&p[3*i]>0),wrist:limb(elbow,wrist,.93,i=>armed(i)&&p[3*i]>0),
    thigh:girth([0,crotch-.02,0],[0,1,0],left),calf:limb(knee,ankle,.3,left),arm:mm(span(shoulder,elbow)+span(elbow,wrist))}
}

const band=(ratio=.94)=>({enabled:true,ratio,strength:.6})
const quad=(a,c,b,t)=>[0,1].map(k=>(1-t)**2*a[k]+2*t*(1-t)*c[k]+t*t*b[k])
function arc(a,c,b){
  let last=a,sum=0
  for(let i=1;i<=32;i++){const q=quad(a,c,b,i/32);sum+=Math.hypot(q[0]-last[0],q[1]-last[1]);last=q}
  return sum
}

// Draft in named edges: [name, start, control]. An edge ends where the next
// one starts. A mirrored piece runs backwards, so keep its direction for sewing.
const mirrored=edges=>edges.map((e,i)=>{
  const [,end]=edges[(i+1)%edges.length],[name,,c,extra]=e
  return [name,[-end[0],end[1]],c&&[-c[0],c[1]],extra]
}).reverse()
// Complete a symmetric panel from its left half, open at both center points.
function unfold(half,end){
  const back=half.map((e,i)=>{
    const p=(half[i+1]??[null,end])[1],[name,,c,extra]=e
    return [name+'-r',[-p[0],p[1]],c&&[-c[0],c[1]],extra]
  }).reverse()
  return [...half.map(([name,...rest])=>[name+'-l',...rest]),...back]
}
function cutter(){
  const panels=[],seams=[],edges=new Map()
  let right=0
  function panel(id,name,placement,wrap,shape,flip=false){
    const xs=shape.map(e=>e[1][0]),shift=right+40-Math.min(...xs)
    right=shift+Math.max(...xs)+30
    edges.set(id,new Map(shape.map(([name],i)=>[name,{edge:i,back:flip!==name.endsWith('-r')}])))
    const round=v=>Math.round(v*10)/10
    panels.push({id,name,placement,grain:0,wrap,layout:{x:round(shift),y:40},points:shape.map(([,[x,y],c,extra])=>({
      x:round(x+shift),y:round(y+40),...(c&&{cx:round(c[0]+shift),cy:round(c[1]+40)}),...extra}))})
  }
  function sew(a,ea,b,eb,flip=false){
    const p=edges.get(a).get(ea),q=edges.get(b).get(eb),reverse=flip!==(p.back!==q.back)
    seams.push({a:{panel:a,edge:p.edge,start:0,end:1},b:{panel:b,edge:q.edge,start:reverse?1:0,end:reverse?0:1}})
  }
  return {panels,seams,panel,sew}
}

function skirt(m,ease,length){
  const c=cutter(),waist=(m.waist+8)/4,hip=(m.hip+36*ease)/4,depth=clamp(m.hipDepth,90,240)
  const hem=hip+(length-depth)*.17*ease,hold={pin:true,elastic:band()}
  const half=[['waist',[0,0],null,hold],['hip',[waist,0],[waist+(hip-waist)*.8,depth*.45]],['side',[hip,depth]],['hem',[hem,length-6],[hem*.5,length+3]]]
  for(const side of ['front','back'])c.panel(side,side==='front'?'Front':'Back',side,'torso',unfold(half,[0,length]))
  for(const s of ['l','r'])for(const e of ['hip-','side-'])c.sew('front',e+s,'back',e+s)
  return c
}

function trousers(m,ease,length){
  const c=cutter(),waist=(m.waist+8)/4,hip=(m.hip+48*ease)/4,depth=clamp(m.hipDepth,90,240)
  const rise=Math.max(m.rise+12+10*ease,depth+45),hold={pin:true,elastic:band()}
  const t=clamp((length-rise)/Math.max(1,m.outseam-rise),0,1)
  // x runs from the center seam to the wearer's left side.
  const leg=reach=>{
    const thigh=hip+reach,hem=thigh+(104+24*ease-thigh)*Math.pow(t,.8),mid=(hip-reach)/2+4
    const inner=mid-hem/2,outer=mid+hem/2,edge=(a,b,v)=>a+(b-a)*v
    return [
      ['waist',[4,0],null,hold],['hip',[4+waist,0],[4+waist+(hip-4-waist)*.85,depth*.5]],
      ['side',[hip,depth],[hip+2,depth+(length-depth)*.35]],['hem',[outer,length]],
      ['inseam',[inner,length],[edge(-reach,inner,.62),edge(rise,length,.3)]],['crotch',[-reach,rise],[-1,rise-2]],['center',[0,depth]]
    ]
  }
  for(const [side,reach] of [['front',(m.hip+48*ease)/18],['back',(m.hip+48*ease)/10]]){
    const name=side==='front'?'Front':'Back'
    c.panel(side+'-left',name+' left',side,'leg-l',leg(reach))
    c.panel(side+'-right',name+' right',side,'leg-r',mirrored(leg(reach)),true)
    for(const e of ['center','crotch'])c.sew(side+'-left',e,side+'-right',e)
  }
  for(const s of ['left','right'])for(const e of ['hip','side','inseam'])c.sew('front-'+s,e,'back-'+s,e)
  return c
}

function upper(m,ease,length,{sleeve=0,flare=0,strap=false}){
  const c=cutter(),chest=(m.bust+(sleeve?72:46)*ease)/4,shoulder=(strap?.43:.535)*m.shoulder,neck=(strap?.29:.225)*m.shoulder
  const drop=strap?20:34,under=drop+Math.max(135,(m.bust+72*ease)*(sleeve?.185:.165))
  const waistY=m.torso+15,hipY=waistY+clamp(m.hipDepth,90,240)
  const waist=Math.min(chest,(m.waist+(100+40*flare)*ease)/4),hip=(m.hip+(44+16*flare)*ease)/4
  const long=length>hipY+60
  const cut=(length-waistY)/(hipY-waistY)
  const hem=long?hip+(length-hipY)*(.08+.17*flare)*ease:cut<0?waist:waist+(hip-waist)*Math.min(1.1,cut)
  for(const side of ['front','back']){
    const back=side==='back',deep=back?(strap?75:20):(strap?130:78)
    const half=[
      ['neck',[0,deep],[neck*.92,deep],{elastic:band(.95)}],['shoulder',[neck,0]],
      ['armhole',[shoulder,drop],[shoulder-(back?4:14),under-8],...(sleeve?[]:[{elastic:band(.93)}])],
      ...(long?[['bodice',[chest,under],[waist-3,(under+waistY)/2+12]],['hip',[waist,waistY],[hip-3,waistY+(hipY-waistY)*.5]],['side',[hip,hipY]]]:
        [['side',[chest,under],[Math.min(chest,(waist+hem)/2)-3,(under+length)/2]]]),
      ['hem',[hem,length-(long?6:0)],[hem*.5,length+(long?3:0)]]
    ]
    c.panel(side,back?'Back':'Front',side,'torso',unfold(half,[0,length]))
  }
  for(const s of ['l','r'])for(const e of ['shoulder-',...(long?['bodice-','hip-']:[]),'side-'])c.sew('front',e+s,'back',e+s)
  if(sleeve){
    const line=(b,h)=>arc([-b,h],[-b*.5,h*.02],[0,0])
    const hole=arc([shoulder,drop],[shoulder-9,under-8],[chest,under])*1.015
    const width=Math.min(hole*.93,(m.upperArm+40*ease)/2)
    // Match the crown to the armhole by raising its height.
    let low=5,high=hole
    for(let i=0;i<40;i++){const h=(low+high)/2;if(line(width,h)<hole)low=h;else high=h}
    const end=Math.max(low+45,sleeve),t=clamp(sleeve/m.arm,0,1),cuff=width+(clamp(m.wrist*.5+22*ease,75,190)-width)*Math.pow(t,.85)
    const shape=[
      ['cap-front',[-width,low],[-width*.5,low*.02]],['cap-back',[0,0],[width*.5,low*.02]],
      ['under-back',[width,low]],['hem',[cuff,end]],['under-front',[-cuff,end]]
    ]
    for(const [s,name] of [['l','left'],['r','right']]){
      const id='sleeve-'+name
      c.panel(id,name==='left'?'Left sleeve':'Right sleeve','front','arm-'+s,s==='l'?shape:mirrored(shape),s==='r')
      c.sew('front','armhole-'+s,id,'cap-front',true)
      c.sew('back','armhole-'+s,id,'cap-back')
      c.sew(id,'under-back',id,'under-front',true)
    }
  }
  return c
}

// A length of 100 is the usual length of this cut on this body.
export function draftGarment(cut,measure,{fit='regular',length=100}={}){
  if(!Object.hasOwn(cuts,cut))throw Error('Choose a garment to draft.')
  const m=measure,ease=fits[fit]??1,l=clamp(length,60,140)/100
  for(const key of ['waist','hip','bust','torso','outseam','shoulder'])
    if(!(m[key]>100&&m[key]<3000))throw Error('Could not measure this body.')
  const leg=m.outseam-m.rise,shirt=m.torso+m.rise*.7,knee=m.rise+leg*.42
  const made=cut==='skirt'?skirt(m,ease,clamp(knee*l,m.hipDepth+90,m.outseam-15)):
    cut==='trousers'?trousers(m,ease,clamp((m.outseam-32)*l,m.rise+180,m.outseam+15)):
    cut==='shorts'?trousers(m,ease*1.15,clamp((m.rise+leg*.27)*l,m.rise+70,m.outseam)):
    cut==='dress'?upper(m,ease,clamp(m.torso+knee*l,m.torso+m.rise+80,m.torso+m.outseam-15),{flare:1}):
    upper(m,ease,clamp(shirt*l,m.torso*.75,m.torso+m.rise*1.4),{strap:cut==='tank',sleeve:cut==='tshirt'?m.arm*.42:cut==='longsleeve'?m.arm*1.01:0})
  const area=made.panels.reduce((sum,p)=>{
    const xs=p.points.map(q=>q.x),ys=p.points.map(q=>q.y)
    return sum+(Math.max(...xs)-Math.min(...xs))*(Math.max(...ys)-Math.min(...ys))*.82
  },0)
  return {kind:'custom',tailor:{cut,fit:Object.hasOwn(fits,fit)?fit:'regular',length:Math.round(l*100)},
    panels:made.panels,seams:made.seams,pins:[],spacing:Math.round(clamp(Math.sqrt(area/4600),11,24))}
}
