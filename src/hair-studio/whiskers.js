// Grow a beard, a mustache and swept-back hair from the skin of a head. The
// strands use the same editable format as every other hairstyle here.
import {random,smooth} from '../portrait/surface.js'
import {guides,N,stride,settings} from './curves.js'
import {groupFibers,rootHold} from './flow.js'
import {fitDefaults} from './import.js'
import {scalpOrigin} from './scalp-field.js'

const count=20000,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
export const whiskerZones=['Hair','Mustache','Beard']
// Where hair grows, in mm from the middle of the scalp: x to a side, y up, z to
// the nose. Returns how dense it is, 0 to 1.
export function growth(zone,x,y,z){
  const side=Math.abs(x)
  if(zone==='Mustache')return z>85&&z<119-.35*side?smooth(-73,-69,y)*smooth(-52,-58,y)*smooth(37,26,side):0
  if(zone==='Beard'){
    if(z<4)return 0
    // The upper edge falls from the sideburn across the cheek to the mouth and
    // thins out there. A narrow sideburn joins the hair.
    const burn=smooth(62,66,side)*smooth(8,14,z)*smooth(44,34,z)
    const edge=(side>58?-30:-30-34*smooth(58,34,side)-26*smooth(34,24,side))+58*burn
    const lips=side<31&&y>-79&&z>70?smooth(24,31,side)*smooth(-66,-72,y):1
    // Under the jaw only the part near the chin grows, so the neck stays clear.
    const low=-104-26*smooth(48,20,side)*smooth(20,50,z)
    return smooth(edge+7,edge-13,y)**1.6*smooth(low-8,low+4,y)*smooth(-119,-109,y)*smooth(4,20,z)*lips
  }
  // Scalp: above the ears and behind a hairline that has moved back a little.
  const line=82-90*smooth(40,-24,z)-26*smooth(48,76,side)*smooth(30,-6,z)
  return smooth(line,line+12,y)*smooth(24,14,z)
}
function reach(zone,x,y,z,o){
  const side=Math.abs(x)
  if(zone==='Mustache')return 25+17*smooth(3,26,side)
  if(zone==='Hair')return o.hair*(.72+.3*smooth(40,-60,z))*(y<0?.6:1)
  const chin=smooth(60,16,side)*smooth(-58,-98,y)*smooth(20,66,z)
  return 9+(o.beard*.25-4)*smooth(-38,-94,y)*smooth(0,44,z)+o.beard*.72*chin
}
// `skin` is {positions, triangles} of the bare head in portrait metres.
export function growWhiskers(skin,{beard=170,hair=70,seed=4,color='#c4bfb5',accent='#4b443d',dark=.42}={}){
  const {positions:p,triangles:t}=skin,rng=random(seed),spots=whiskerZones.map(()=>({faces:[],sums:[],total:0}))
  const mm=(i,k)=>1000*(p[3*i+k]-scalpOrigin[k]),limit=Math.min(24049,p.length/3)
  for(let f=0;f<t.length;f+=3){
    const [a,b,c]=[t[f],t[f+1],t[f+2]];if(Math.max(a,b,c)>=limit)continue
    const A=[0,1,2].map(k=>mm(a,k)),U=[0,1,2].map(k=>mm(b,k)-A[k]),V=[0,1,2].map(k=>mm(c,k)-A[k])
    const n=[U[1]*V[2]-U[2]*V[1],U[2]*V[0]-U[0]*V[2],U[0]*V[1]-U[1]*V[0]],l=Math.hypot(...n),m=A.map((v,k)=>v+(U[k]+V[k])/3)
    if(!(l>1e-6)||n[0]*m[0]+n[1]*Math.max(-60,m[1])+n[2]*m[2]<=0)continue
    // Inside the mouth and nose the skin lies well behind the face.
    if(m[1]<-40&&Math.abs(m[0])<30&&m[2]<72&&m[1]>-100)continue
    whiskerZones.forEach((zone,z)=>{const g=growth(zone,...m);if(g>.02){const s=spots[z];s.total+=l*g;s.sums.push(s.total);s.faces.push({A,U,V,n:n.map(v=>v/l)})}})
  }
  if(spots.some(s=>!s.total))throw Error('This head has no room for a beard.')
  const share=[hair>0?.26:0,.13,1],fibers=new Float32Array(count*stride),kind=new Uint8Array(count),follicleIds=new Uint32Array(count)
  // A root somewhere in a zone, evenly over its skin.
  function sprout(z){
    const s=spots[z],want=rng()*s.total;let lo=0,hi=s.sums.length-1
    while(lo<hi){const mid=lo+hi>>1;if(s.sums[mid]<want)lo=mid+1;else hi=mid}
    const {A,U,V,n}=s.faces[lo];let u=rng(),v=rng();if(u+v>1){u=1-u;v=1-v}
    const root=A.map((a,k)=>a+u*U[k]+v*V[k])
    // Skin lower than this belongs to the neck, where hair cannot be attached.
    return root[1]>-119?{root,n}:sprout(z)
  }
  const path=new Float64Array(N*3)
  // One hair, leaving the skin nearly flat and then following gravity.
  function grow(z,{root,n},length,phase,loose){
    const zone=whiskerZones[z],q=root.slice(),side=Math.sign(q[0])||1,x0=Math.abs(root[0]),step=length/(N-1),front=smooth(20,70,root[2]),low=smooth(-70,-100,root[1])
    const d=zone==='Hair'?[n[0]*.3,n[1]*.3+.05,n[2]*.3-.8]:zone==='Mustache'?[n[0]*.3+side*(.25+.65*smooth(1,12,x0)),n[1]*.3-.6,n[2]*.24]:
      [n[0]*(.35+.4*low),n[1]*(.35+.4*low)-.75,n[2]*(.35+.4*low)-.25*(1-front)]
    for(let j=0;j<N;j++){
      const w=j/(N-1);let to
      for(let k=0;k<3;k++)path[3*j+k]=q[k]
      if(zone==='Mustache')to=[side*(smooth(1,12,x0)*.95+.1-.75*w),-.8-.9*w,.02-.2*w]
      else if(zone==='Hair')to=[side*.1,q[1]>45?-.1:-1,q[1]>45?-1:-.45*(1-w)]
      else{
        // Falls down and gathers towards the middle, the longer the more.
        const pull=clamp((Math.abs(q[0])-22*(1-w)-6)/60)
        to=[-side*.52*pull*front*smooth(.1,.6,w),-1,.34*(1-w)*front*(.4+.6*low)-.12*(1-front)]
      }
      const wave=(zone==='Hair'?.1:zone==='Beard'?.2+.75*smooth(20,110,length):.16)*smooth(.1,.55,w)*(1+loose)
      to[0]+=wave*Math.sin(phase+w*(5+length*.06));to[2]+=wave*.8*Math.cos(phase*1.7+w*(4+length*.065))
      const turn=j?.2+.12*w:.05,len=Math.hypot(...to)
      for(let k=0;k<3;k++)d[k]+=(to[k]/len-d[k])*turn
      const size=Math.hypot(...d);for(let k=0;k<3;k++)q[k]+=d[k]/size*step
    }
  }
  // Neighbouring strands gather into locks that come together towards the end.
  const locks=whiskerZones.map((zone,z)=>Array.from({length:[90,44,230][z]},()=>{
    const at=sprout(z),length=reach(zone,...at.root,{beard,hair})*(.82+.34*rng())
    grow(z,at,length,6.283*rng(),.35);return {root:at.root,path:path.slice(),length}
  }))
  for(let i=0;i<count;i++){
    const slot=i*7919%count,r=rng(),z=r<share[0]?0:r<share[0]+share[1]?1:2,at=sprout(z),[x,y,w0]=at.root
    let lock=locks[z][0],near=1e9
    for(const l of locks[z]){const d=(l.root[0]-x)**2+(l.root[1]-y)**2+(l.root[2]-w0)**2;if(d<near){near=d;lock=l}}
    const own=reach(whiskerZones[z],...at.root,{beard,hair}),length=(.45*own+.55*Math.min(lock.length,own*1.35))*(.8+.32*rng()),stray=rng()<.07
    grow(z,at,length,6.283*rng(),stray?.9:0)
    const fit=Math.min(1,length/45)
    // A short hair keeps its own place in the lock. A long one closes in on it.
    const k0=slot*stride,hold=stray?.1:.62+.3*rng(),close=.82*smooth(16,75,length),a=6.283*rng(),spread=z===1?1.2:1.4+2.6*rng()
    for(let j=0;j<N;j++){
      const w=j/(N-1),pull=hold*smooth(.05,.7,w),c=fit*spread*Math.cos(a+4*w),e=fit*spread*Math.sin(a+4*w)
      for(let k=0;k<3;k++)fibers[k0+3*j+k]=scalpOrigin[k]+.001*(path[3*j+k]*(1-pull)+(lock.path[3*j+k]+(at.root[k]-lock.root[k])*(1-close*w)+(k===0?c:k===2?e:0)*w)*pull)
    }
    kind[slot]=z;follicleIds[slot]=i
  }
  // Hair, mustache and beard never share a guide.
  const data={strandOnly:true,...groupFibers(fibers,Int32Array.from(kind)),follicleIds},votes=Array.from({length:guides},()=>whiskerZones.map(()=>0))
  data.links.forEach((id,i)=>votes[id][kind[i]]++)
  const groups=whiskerZones.map(name=>({name,guides:[]}))
  votes.forEach((v,id)=>groups[v.indexOf(Math.max(...v))].guides.push(id))
  // Some darker streaks. The mustache and the chin keep the most.
  const tints=[],pins=[]
  for(const [z,g] of groups.entries())for(const id of g.guides){if(rng()<dark*(z?1.2:.5))tints.push([id,+(.35+.5*rng()).toFixed(3)]);if(z)pins.push([id,z===1?1:.88])}
  const edits=[];if(tints.length)edits.push({op:'Tint',t:.5,delta:[0,0,0],hits:tints});if(pins.length)edits.push({op:'Pin',t:.5,delta:[0,0,0],hits:pins})
  const groom={...settings('custom'),title:'Long beard',fit:{...fitDefaults,follow:false},strandOnly:true,pending:false,density:count,clump:0,frizz:0,hold:rootHold(fibers),
    renderMode:'strands',width:92,coverage:120,strandDetail:true,roots:18,tips:8,gloss:26,accent,lockGroups:groups.filter(g=>g.guides.length),edits}
  return {data,groom,color,name:'Long beard'}
}
