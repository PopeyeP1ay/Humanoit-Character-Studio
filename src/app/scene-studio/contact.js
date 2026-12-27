// Physical bodies for characters. Each one has a spring at every main joint, over
// whatever animation it plays, and capsules that follow the result. Contacts,
// grips and pulls are solved as positions: joints give way first, then the feet.
// Nothing is driven by a force that could build up, so bodies cannot explode.
// Everything is in scene metres.
import {Quaternion,Vector3} from 'three'
import {massOf} from './simulation.js'

const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(h,x))
const sides=['l','r'],digits=['index','middle','ring','pinky']
// name, parent, inertia about the joint (kg m² at 70 kg and 1.75 m), largest
// yield in radians, furthest turn by hand. Joints without an inertia follow
// their parent.
const plan=[
  ['pelvis',null],['spine_02','pelvis',7,.3,.8],['spine_03','spine_02'],['spine_04','spine_03',4.5,.32,.8],['spine_05','spine_04'],
  ['neck_01','spine_05',.16,.4,.8],['head','neck_01',.12,.4,.8],
  ...sides.flatMap(s=>[
    ['upperarm_'+s,'spine_05',.42,1.35,2.8],['lowerarm_'+s,'upperarm_'+s,.11,1.7,2.6],['hand_'+s,'lowerarm_'+s,.03,.8,1.4],['middle_01_'+s,'hand_'+s],
    ['thigh_'+s,'pelvis',2.6,.7,2.2],['calf_'+s,'thigh_'+s,.55,.9,2.6],['foot_'+s,'calf_'+s,.12,.4,.9],['ball_'+s,'foot_'+s]])
]
export const fingerJoints=sides.flatMap(s=>digits.flatMap(d=>[1,2,3].map(n=>`${d}_0${n}_${s}`)))
export const contactJoints=plan.map(p=>p[0])
// part, joints at both ends, radius as a part of the height, how far the end goes
// past its joint, share of the body behind a blow, joint that carries it.
export const contactCaps=[
  ['hips','','thigh_l','thigh_r',.066,0,1,'pelvis'],['belly','','pelvis','spine_03',.072,0,1,'spine_02'],
  ['shoulders','','upperarm_l','upperarm_r',.052,0,1,'spine_05'],['chest','','spine_03','spine_05',.072,0,1,'spine_04'],
  ['neck','','spine_05','head',.034,0,.6,'neck_01'],['head','','neck_01','head',.05,.9,.45,'head'],
  ...sides.flatMap(s=>[
    ['arm',s,'upperarm_'+s,'lowerarm_'+s,.029,0,.2],['forearm',s,'lowerarm_'+s,'hand_'+s,.023,0,.2],['hand',s,'hand_'+s,'middle_01_'+s,.021,.9,.2],
    ['thigh',s,'thigh_'+s,'calf_'+s,.045,0,.45],['shin',s,'calf_'+s,'foot_'+s,.031,0,.35],['foot',s,'foot_'+s,'ball_'+s,.021,.5,.35]])
]
// Joints a person can set, with the words for them.
export const bendable=[['head','Head'],['neck_01','Neck'],['spine_04','Chest'],['spine_02','Waist'],
  ...sides.flatMap(s=>[['upperarm_','upper arm'],['lowerarm_','elbow'],['hand_','hand'],['thigh_','thigh'],['calf_','knee'],['foot_','foot']].map(([n,l])=>[n+s,(s==='l'?'Left ':'Right ')+l]))]
// What a hand can hold on somebody else.
export const holdParts=[['hand','Hand'],['forearm','Forearm'],['arm','Upper arm'],['shoulders','Shoulder'],['belly','Waist'],['thigh','Thigh'],['shin','Lower leg']]
const soft={hips:1,belly:1,chest:.8,thigh:.9,shoulders:.6,arm:.6,neck:.4,shin:.4,forearm:.4,head:.1,hand:.2,foot:.1}

// What a body remembers between frames.
export const calm=()=>({lean:[0,0],leanRate:[0,0],joints:new Map(),curl:{l:0,r:0},grips:{l:null,r:null},presses:[],touch:new Map(),count:0,stuck:new Map(),shift:new Vector3(),plant:null,seated:false,raised:0,sinking:false,mouth:{open:0,round:0,moving:false}})
const jointOf=(hit,name,rest)=>{
  if(!hit.joints.has(name))hit.joints.set(name,{o:rest.clone(),w:new Vector3()})
  return hit.joints.get(name)
}
const angleOf=q=>2*Math.acos(Math.min(1,Math.abs(q.w)))
export const bentBy=hit=>{let m=Math.max(hit.curl.l,hit.curl.r,hit.shift?.length()??0);for(const {o} of hit.joints.values())m=Math.max(m,angleOf(o));return m}
export const still=hit=>Math.hypot(...hit.lean)+Math.hypot(...hit.leanRate)<.008&&!hit.mouth?.moving&&!hit.sinking&&!hit.shifting&&[...hit.joints.values()].every(j=>j.w.length()<.05)&&
  !hit.presses.some(p=>p.gone&&p.now>.02)&&!Object.values(hit.grips).some(g=>g&&(g.age<1||g.strain>0))

const v=new Vector3(),u=new Vector3(),w=new Vector3(),q=new Quaternion(),axis=new Vector3()
function log(o,out){
  const s=o.w<0?-1:1,size=Math.hypot(o.x,o.y,o.z),angle=2*Math.atan2(size,s*o.w)
  return size<1e-9?out.set(0,0,0):out.set(o.x,o.y,o.z).multiplyScalar(s*angle/size)
}
function exp(r,out){
  const angle=r.length()
  return angle<1e-9?out.identity():out.setFromAxisAngle(axis.copy(r).divideScalar(angle),angle)
}

// One character for one frame. `joint(name,out)` gives a joint's place in the
// animated pose. `rooted` bodies push others but keep their own place.
// `facing` is how it stands in the scene, `shape` its measured thickness.
export function makeBody({a,hit,joint,before=null,rooted=false,facing=null,shape=null}){
  const nodes=[],index=new Map(),m=massOf(a),scale=m/70*(a.height/1.75)**2,range=a.range??1
  for(const [name,parent,inertia,limit,reach] of plan){
    const T=new Vector3()
    if(!joint(name,T))continue
    let up=parent
    while(up&&!index.has(up))up=plan.find(p=>p[0]===up)[1]
    index.set(name,nodes.length)
    nodes.push({name,p:up?index.get(up):-1,T,cur:T.clone(),A:new Quaternion(),limit:Math.min(3,limit*range),reach:Math.min(3,reach*Math.max(.3,range)),w:inertia?1/(inertia*scale):0,s:null})
  }
  if(!index.has('pelvis')||!index.has('upperarm_l')||!index.has('thigh_l'))return null
  for(const n of nodes){
    n.chain=[]
    for(let k=n;k;k=nodes[k.p])if(k.w)n.chain.push(k)
  }
  const wide=clamp(a.girth/.18,.3,3),caps=[],turn=facing?.clone()??new Quaternion().setFromAxisAngle(axis.set(0,1,0),a.yaw*Math.PI/180)
  for(const [part,side,from,to,r,ext,share,by] of contactCaps){
    const A=nodes[index.get(from)],B=nodes[index.get(to)]
    if(!A||!B)continue
    let carry=by??from
    while(!index.has(carry))carry=plan.find(p=>p[0]===carry)[1]
    caps.push({part,side,share,r:(a.auto!==false&&shape?.radii[part+side]||r*wide)*a.height,A,B,E:new Vector3().subVectors(B.T,A.T).multiplyScalar(ext),node:nodes[index.get(carry)],a:new Vector3(),b:new Vector3()})
  }
  const body={a,hit,nodes,index,caps,m,rooted,turn,x:0,y:0,z:0,forward:new Vector3(0,0,1).applyQuaternion(turn)}
  for(const c of caps){
    // Speed of the animated pose, before any yielding. A jump is not a blow.
    c.Ta=c.A.T.clone();c.Tb=c.B.T.clone().add(c.E)
    const old=before?.find(o=>o.part===c.part&&o.side===c.side)
    c.oa=old?.Ta;c.ob=old?.Tb
  }
  hinges(body)
  // Bends belong to the body. They turn with it.
  if(hit.face&&Math.abs(hit.face.dot(turn))<1-1e-10){
    const d=turn.clone().multiply(hit.face.clone().invert()),back=d.clone().invert()
    hit.shift.applyQuaternion(d)
    for(const j of hit.joints.values()){j.o.premultiply(d).multiply(back);j.w.applyQuaternion(d)}
  }
  hit.face=turn
  const out=turn.clone().invert()
  for(const n of nodes)if(n.w){
    n.rest=new Quaternion()
    if(a.pose?.[n.name]){n.rest.fromArray(a.pose[n.name]).premultiply(turn).multiply(out).normalize();within(n,n.rest)}
    n.s=jointOf(hit,n.name,n.rest)
    const firm=a.stiff?.[n.name]??a.firm??.5
    n.spring=springOf(firm,a.bounce??.5);n.w*=giveOf(firm)/giveOf(a.firm??.5)
    // A joint that is let go far out comes back smoothly instead of jumping.
    n.most=Math.max(n.limit,away(n))
  }
  forward(body)
  return body
}
const spare=new Quaternion()
// How far a joint is from where it wants to be.
const away=n=>angleOf(spare.copy(n.rest).conjugate().premultiply(n.s.o))
// The pose a body is in now, for the joints that are away from their animation.
export function poseOf(body){
  const out={},back=body.turn.clone().invert(),old=body.a.pose??{}
  for(const n of body.nodes)if(n.s){
    if(away(n)<.02){if(old[n.name])out[n.name]=old[n.name];continue}
    const q=n.s.o.clone().premultiply(back).multiply(body.turn).normalize()
    if(angleOf(q)>.02)out[n.name]=q.toArray().map(v=>+v.toFixed(5))
  }
  return Object.keys(out).length?out:null
}
// Bends of one joint that its anatomy allows, in the body's own directions.
export function rangeOf(body,name){
  const n=body?.nodes[body.index.get(name)]
  if(!n?.s)return null
  return {reach:n.reach,hinge:n.hinge?.clone().applyQuaternion(body.turn.clone().invert()),min:-Math.max(0,(n.bend??0)-.05),max:Math.max(0,Math.min(n.reach,2.5-(n.bend??0)))}
}
// Elbows and knees bend one way.
function hinges(body){
  const {nodes,index}=body
  for(const s of sides)for(const [top,mid,end,sign] of [['upperarm_','lowerarm_','hand_',1],['thigh_','calf_','foot_',-1]]){
    const [A,B,C]=[top,mid,end].map(n=>nodes[index.get(n+s)])
    if(!A||!B||!C)continue
    const along=u.subVectors(B.T,A.T).normalize(),next=w.subVectors(C.T,B.T).normalize()
    // Almost straight limbs have no bend to read, so use where they can go.
    const h=new Vector3().crossVectors(along,next),guess=v.crossVectors(along,body.forward).multiplyScalar(sign)
    if(guess.length()<.3)guess.crossVectors(along,axis.set(0,sign,0))
    B.hinge=h.addScaledVector(guess.normalize(),.06).normalize()
    B.bend=Math.acos(clamp(along.dot(next),-1,1))
  }
}
const none=new Vector3(),spotA=new Vector3(),spotB=new Vector3(),undo=new Quaternion()
// Palms and soles hold better than the back of an arm.
const roughness={hand:1.3,foot:1,forearm:.6}
const own=(node,point,out)=>out.copy(point).sub(node.cur).applyQuaternion(undo.copy(node.A).conjugate())
function forward(body){
  for(const n of body.nodes){
    const p=body.nodes[n.p]
    if(!p)n.cur.copy(n.T).add(body.hit?.shift??none),n.cur.x+=body.x,n.cur.y+=body.y,n.cur.z+=body.z,n.A.identity()
    else{
      n.cur.subVectors(n.T,p.T).applyQuaternion(p.A).add(p.cur)
      n.A.copy(p.A)
    }
    if(n.s)n.A.multiply(n.s.o)
  }
  for(const c of body.caps){c.a.copy(c.A.cur);c.b.copy(c.E).applyQuaternion(c.node.A).add(c.B.cur)}
}
const theta=new Vector3()
function within(n,o){
  log(o,theta)
  if(n.hinge){
    const along=theta.dot(n.hinge)
    theta.addScaledVector(n.hinge,-along).multiplyScalar(.2)
    theta.addScaledVector(n.hinge,clamp(along,-Math.max(0,n.bend-.05),Math.max(0,Math.min(n.reach,2.5-n.bend))))
  }
  const size=theta.length()
  if(size>n.reach)theta.multiplyScalar(n.reach/size)
  exp(theta,o)
}
const rest=new Quaternion()
function limit(n){
  within(n,n.s.o)
  if(n.free)return
  const far=away(n)
  if(far<=n.most)return
  log(rest.copy(n.rest).conjugate().premultiply(n.s.o),theta)
  exp(theta.multiplyScalar(n.most/far),n.s.o).multiply(n.rest)
}

// Nearest points of two segments, as positions along each one.
const U=new Vector3(),V=new Vector3(),W=new Vector3()
export function nearest(p,o){
  U.subVectors(p.b,p.a);V.subVectors(o.b,o.a);W.subVectors(p.a,o.a)
  const A=U.dot(U),B=U.dot(V),C=V.dot(V),D=U.dot(W),E=V.dot(W),n=A*C-B*B
  let s=n>1e-9*Math.max(1e-9,A*C)?clamp((B*E-C*D)/n):0
  const t=C>1e-12?clamp((B*s+E)/C):0
  s=A>1e-12?clamp((B*t-D)/A):0
  return [s,t]
}

// How easily a point of a body gives way along a direction. A joint that has
// already yielded far resists more, and then the whole body is moved.
const J=new Vector3(),back=new Quaternion()
const ease=n=>Math.max(0,1-(n.free?angleOf(n.s.o)/n.reach:away(n)/n.most))**2+.002
function mobility(body,node,p,dir,give){
  let sum=body.rooted?0:(body.slip??1)*(body.lift?dir.y*dir.y*(body.seat?9:1):dir.x*dir.x+dir.z*dir.z)/body.m
  for(const n of node.chain)sum+=give*ease(n)*n.w*J.subVectors(p,n.cur).cross(dir).lengthSq()
  return sum
}
function move(body,node,p,dir,amount,give){
  if(!body.rooted){const k=(body.slip??1)*amount/body.m;if(body.lift&&body.seat)body.hit.shift.y+=9*dir.y*k;else if(body.lift)body.y+=dir.y*k;else{body.x+=dir.x*k;body.z+=dir.z*k}}
  for(const n of node.chain){
    J.subVectors(p,n.cur).cross(dir).multiplyScalar(give*ease(n)*n.w*amount)
    if(J.length()>.25)J.setLength(.25)
    const up=body.nodes[n.p]
    if(up)J.applyQuaternion(back.copy(up.A).conjugate())
    n.s.o.premultiply(exp(J,q)).normalize();limit(n)
  }
  forward(body)
}
const minus=new Vector3()
// Bring two points closer by C along n, which goes from the first to the second.
function solve(A,na,pa,ga,B,nb,pb,gb,n,C){
  minus.copy(n).negate()
  const sum=(A?mobility(A,na,pa,n,ga):0)+(B?mobility(B,nb,pb,minus,gb):0)
  if(sum<1e-9)return
  const amount=C/(sum+1e-6),there=minus.clone()
  if(A)move(A,na,pa,n,amount,ga)
  if(B)move(B,nb,pb,there,amount,gb)
}
// Firm joints hold their animation, loose ones follow whatever touches them.
const giveOf=firm=>.08+1.2*(1-firm)**2
const springOf=(firm,bounce)=>{const f=1.1+3.4*firm;return [(2*Math.PI*f)**2,2*(1.25-bounce)*2*Math.PI*f]}

const pa=new Vector3(),pb=new Vector3(),n=new Vector3(),va=new Vector3(),vb=new Vector3(),t3=new Vector3(),v3=new Vector3()
function speed(c,s,dt,out){
  if(!c.oa||!(dt>0))return out.set(0,0,0)
  out.lerpVectors(c.Ta,c.Tb,s).sub(t3.lerpVectors(c.oa,c.ob,s)).divideScalar(dt)
  return out.length()>16?out.set(0,0,0):out
}
// Raise a rate along a direction to a wanted speed, but never add blow on blow:
// one punch touches for several frames.
function kick(rate,x,z,wanted){
  const now=rate[0]*x+rate[1]*z
  if(wanted>now){rate[0]+=x*(wanted-now);rate[1]+=z*(wanted-now)}
}
function strike(body,node,p,dir,wanted){
  let sum=0,now=0
  for(const k of node.chain){J.subVectors(p,k.cur).cross(dir);sum+=k.w*J.lengthSq();now+=k.s.w.dot(J)}
  if(sum<1e-9||wanted<=now)return
  for(const k of node.chain)k.s.w.addScaledVector(J.subVectors(p,k.cur).cross(dir),k.w*(wanted-now)/sum).clampLength(0,9)
}

// A bent arm stays outside its own body. Contact that is already part of the
// animation, such as hands on hips, is left as it is.
const lower=['hand','forearm'],trunk=['hips','belly','chest','thigh']
function ownBody(body){
  if(![...body.hit.joints.values()].some(j=>Math.abs(j.o.w)<1-1e-6))return
  body.own??=body.caps.filter(c=>lower.includes(c.part)).flatMap(p=>body.caps.filter(c=>trunk.includes(c.part)).map(o=>{
    const P={a:p.Ta,b:p.Tb},O={a:o.Ta,b:o.Tb},[s,t]=nearest(P,O)
    return {p,o,allowed:Math.max(.008,p.r+o.r-pa.lerpVectors(P.a,P.b,s).distanceTo(pb.lerpVectors(O.a,O.b,t)))}
  }))
  const {rooted}=body
  body.rooted=true
  for(const {p,o,allowed} of body.own){
    const [s,t]=nearest(p,o)
    pa.lerpVectors(p.a,p.b,s);pb.lerpVectors(o.a,o.b,t);n.subVectors(pa,pb)
    const d=n.length(),C=p.r+o.r-d-allowed
    if(C<=0||d<1e-5)continue
    solve(body,p.node,pa.clone(),1,null,null,null,0,n.divideScalar(d).clone(),Math.min(C,.04)*.8)
  }
  body.rooted=rooted
}

const capOf=(body,part,side)=>body.caps.find(c=>c.part===part&&c.side===(side||''))
// ---- hips held by the mouse. They move on their own. The feet stay planted,
// knees and ankles follow, and the back leans to keep the weight over the feet.
const onHips=part=>part==='hips'||part==='thigh'
const home=new Vector3(),hold=new Vector3(),aimed=new Vector3(),leg=new Vector3(),shin=new Vector3(),bow=new Quaternion(),inv=new Quaternion()
const hipsHome=(body,out)=>body.a.hips?out.fromArray(body.a.hips).multiplyScalar(body.a.height).applyQuaternion(body.turn):out.set(0,0,0)
export const hipsOf=body=>{
  const at=body.hit.shift.clone().applyQuaternion(body.turn.clone().invert()).divideScalar(body.a.height)
  return at.length()>.004?at.toArray().map(v=>+v.toFixed(5)):null
}
// A heavy body follows the hand more slowly.
const heavy=body=>clamp(Math.sqrt(70/Math.max(1,body.a.mass??70)),.35,1.4)
function pullHips(body,p,h){
  const {hit,a}=body,c=capOf(body,p.part,p.side),root=body.nodes[0]
  forward(body)
  hit.plant??=Object.fromEntries(sides.map(s=>{const f=body.nodes[body.index.get('foot_'+s)];return [s,f?f.cur.clone().sub(f.T):new Vector3()]}))
  hold.lerpVectors(c.a,c.b,p.t);hold.subVectors(p.goal,hold)
  const far=hold.length(),go=Math.min(far*(1-Math.exp(-h*(6+22*(p.strength??1))*heavy(body))),3.2*h*heavy(body))
  if(far>1e-6)hit.shift.addScaledVector(hold,go/far)
  // Not higher than standing, not lower than sitting on the floor.
  const low=Math.max(0,a.y>0?0:-a.y)+c.r-root.T.y
  hit.shift.y=clamp(hit.shift.y,Math.min(0,low),.012*a.height)
  legs(body)
}
// Is there room for a lower leg that stands here?
const probe=new Vector3(),aside=new Vector3()
const roomFor=(body,x,y,z)=>!body.props?.some(prop=>[.02,.14,.26].some(up=>prop.sample(probe.set(x,y+up*body.a.height,z),aside)<.036*body.a.height))
function legs(body){
  const {hit,index,nodes}=body
  forward(body)
  // Hips out of reach take the feet along, unless something is in the way.
  // Then the hips go around the feet: backwards means down, onto the seat.
  for(let round=0;round<2;round++)for(const s of sides){
    const [T,K,F]=['thigh_','calf_','foot_'].map(n=>nodes[index.get(n+s)])
    if(!T?.s||!K?.s||!F?.s)continue
    const at=hit.plant[s],most=.997*(T.T.distanceTo(K.T)+K.T.distanceTo(F.T))
    aimed.copy(F.T).add(at);aimed.x+=body.x;aimed.y+=body.y;aimed.z+=body.z
    leg.subVectors(aimed,T.cur);const far=leg.length()
    if(far<=most)continue
    const flat=Math.hypot(leg.x,leg.z),drop=clamp(leg.y,-most,most),k=flat>1e-6?1-Math.min(1,Math.sqrt(Math.max(0,most*most-drop*drop))/flat):0
    const x=leg.x*k,z=leg.z*k
    if(roomFor(body,aimed.x-x,aimed.y,aimed.z-z)||!roomFor(body,aimed.x,aimed.y,aimed.z)){at.x-=x;at.z-=z}
    else{hit.shift.addScaledVector(leg,(far-most)/far);forward(body)}
  }
  const lean=nodes[index.get('spine_02')]
  if(lean?.s){
    // A seat carries the weight, so nobody has to lean.
    const mid=home.addVectors(hit.plant.l,hit.plant.r).multiplyScalar(.5),behind=-(hold.subVectors(hit.shift,mid).dot(body.forward))/body.a.height
    const amount=hit.seated?0:clamp(behind/.26,-.25,1)*.85
    bow.setFromAxisAngle(axis.set(1,0,0).applyQuaternion(body.turn),amount).multiply(lean.rest)
    lean.s.o.slerp(bow,.09)
  }
  for(const s of sides){
    const [T,K,F]=['thigh_','calf_','foot_'].map(n=>nodes[index.get(n+s)])
    if(!T?.s||!K?.s||!F?.s||!K.hinge)continue
    const at=hit.plant[s],up=nodes[T.p],one=T.T.distanceTo(K.T),two=K.T.distanceTo(F.T),most=.997*(one+two)
    aimed.copy(F.T).add(at);aimed.x+=body.x;aimed.y+=body.y;aimed.z+=body.z
    leg.subVectors(aimed,T.cur)
    const d=clamp(leg.length(),.18*(one+two),most),bend=Math.PI-Math.acos(clamp((one*one+two*two-d*d)/(2*one*two),-1,1))
    K.s.o.setFromAxisAngle(K.hinge,bend-K.bend)
    shin.subVectors(F.T,K.T).applyQuaternion(K.s.o).add(K.T).sub(T.T).normalize()
    inv.copy(up.A).conjugate()
    T.s.o.setFromUnitVectors(shin,leg.applyQuaternion(inv).normalize())
    // The sole stays flat.
    F.s.o.copy(up.A).multiply(T.s.o).multiply(K.s.o).conjugate()
    for(const n of [T,K,F])within(n,n.s.o)
  }
  forward(body)
}
// The character stands where its feet are.
function follow(body){
  const {a,hit}=body,{l,r}=hit.plant,x=(l.x+r.x)/2,z=(l.z+r.z)/2
  a.x+=x;a.z+=z;hit.shift.x-=x;hit.shift.z-=z
  for(const p of [l,r]){p.x-=x;p.z-=z}
  for(const n of body.nodes){n.cur.x-=x;n.cur.z-=z}
}
export const readHold=text=>{const [to,part,side]=text.split('|');return {to,part,side}}
const palm=(c,out)=>out.lerpVectors(c.a,c.b,.45)

// Points along a limb that are close to an object, as flat surfaces for one step.
const spot=new Vector3(),out=new Vector3()
function surfaces(bodies,props){
  const found=[]
  for(const body of bodies){
    if(!body.a.visible||body.a.collide===false)continue
    for(const prop of props){
      if(prop.a===body.a)continue
      for(const cap of body.caps){
        // What fits between the lips does not push the head away.
        if(body.eats?.has(prop.a.id)&&(cap.part==='head'||cap.part==='neck'))continue
        const reach=cap.r+.04,{min,max}=prop.bounds
        if(['x','y','z'].some(k=>Math.min(cap.a[k],cap.b[k])-reach>max[k]||Math.max(cap.a[k],cap.b[k])+reach<min[k]))continue
        const steps=clamp(Math.ceil(cap.a.distanceTo(cap.b)/(1.3*cap.r)),1,5)
        for(let i=0;i<=steps;i++){
          const s=i/steps;spot.lerpVectors(cap.a,cap.b,s)
          const d=prop.sample(spot,out)
          if(d<reach)found.push({body,cap,prop,s,d,n:out.clone(),p:spot.clone(),px:prop.body?.x??0,py:prop.body?.y??0,pz:prop.body?.z??0,touched:false})
        }
      }
    }
  }
  return found
}
const nobody={chain:[]}
// An object that can be pushed: an upright capsule with a weight.
export function makeThing(a){
  const r=Math.min(a.girth*a.height,a.height/2),lo={T:new Vector3(a.x,a.y+r,a.z),cur:new Vector3(a.x,a.y+r,a.z),A:new Quaternion(),p:-1},hi={T:new Vector3(a.x,a.y+a.height-r,a.z),cur:new Vector3(a.x,a.y+a.height-r,a.z),A:new Quaternion(),p:-1}
  return {a,m:massOf(a),nodes:[lo,hi],x:0,y:0,z:0,caps:[{part:'object',side:'',r,A:lo,B:hi,E:new Vector3(),node:{chain:[],A:new Quaternion()},a:lo.cur.clone(),b:hi.cur.clone()}]}
}

// One frame for everybody. `pulls` are points held by the mouse:
// {id,part,side,t,goal,strength,follow}. `props` are objects with a shape. Moves the records apart and returns what touched and
// which grips slipped.
export function settleBodies(bodies,dt,{pulls=[],props=[],collide=true,sink=false}={}){
  const list=bodies.filter(Boolean),pairs=[]
  for(const b of list)b.props=collide&&b.a.collide!==false?props.filter(p=>p.fixed&&p.a.id!==b.a.bite):null
  const touching=[],slipped=[]
  dt=clamp(dt,1e-3,1/20)
  const things=props.map(p=>p.body).filter(Boolean),movers=[...list,...things]
  for(const p of pulls){
    const body=list.find(b=>b.a.id===p.id),cap=body&&capOf(body,p.part,p.side)
    for(const k of cap?.node.chain??[])k.free=true
    if(cap&&onHips(p.part)&&p.part==='hips'){body.hipped=p;for(const k of body.nodes)if(k.s&&/^(thigh|calf|foot|spine_02)/.test(k.name))k.free=true}
  }
  // ---- grips
  const grips=[]
  for(const body of list)for(const side of sides){
    const text=body.a[side==='l'?'holdLeft':'holdRight'],hold=text&&readHold(text)
    const other=hold&&list.find(o=>o.a.id===hold.to&&o!==body),hand=capOf(body,'hand',side),part=other&&capOf(other,hold.part,hold.side)
    if(!hand||!part||!body.a.visible||!other.a.visible){body.hit.grips[side]=null;continue}
    let g=body.hit.grips[side]
    if(g?.text!==text){
      palm(hand,pa)
      const [,t]=nearest({a:pa,b:pa},part)
      const gap=pa.distanceTo(pb.lerpVectors(part.a,part.b,t))
      g=body.hit.grips[side]={text,t:clamp(t,.12,.88),gap,age:0,strain:0}
    }
    g.age+=dt
    grips.push({g,body,other,hand,part,side,rest:part.r+.55*hand.r})
  }
  for(const body of list)for(const s of sides)body.hit.curl[s]+=((body.hit.grips[s]?1:0)-body.hit.curl[s])*(1-Math.exp(-9*dt))
  const gripped=(A,p,B,o)=>grips.some(g=>g.body===A&&g.other===B&&g.part===o&&p.side===g.side&&(p.part==='hand'||p.part==='forearm')||
    g.body===B&&g.other===A&&g.part===p&&o.side===g.side&&(o.part==='hand'||o.part==='forearm'))
  // ---- pairs that can touch in this frame
  for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
    const A=list[i],B=list[j]
    if(!collide||!A.a.visible||!B.a.visible||A.a.collide===false||B.a.collide===false)continue
    if(Math.hypot(A.a.x-B.a.x,A.a.z-B.a.z)>1.1*(A.a.height+B.a.height))continue
    for(const p of A.caps)for(const o of B.caps){
      if(gripped(A,p,B,o))continue
      const reach=.5*(p.a.distanceTo(p.b)+o.a.distanceTo(o.b))+p.r+o.r+.15
      pa.addVectors(p.a,p.b).multiplyScalar(.5);pb.addVectors(o.a,o.b).multiplyScalar(.5)
      if(pa.distanceTo(pb)<reach)pairs.push({A,B,p,o,ga:1,gb:1,depth:0,first:true})
    }
  }
  const measure=c=>{
    const [s,t]=nearest(c.p,c.o)
    pa.lerpVectors(c.p.a,c.p.b,s);pb.lerpVectors(c.o.a,c.o.b,t);n.subVectors(pb,pa)
    const d=n.length()
    if(d>1e-5)n.divideScalar(d)
    else n.set(c.B.a.x-c.A.a.x,0,c.B.a.z-c.A.a.z).normalize()
    if(n.lengthSq()<.5)n.set(1,0,0)
    // Two trunks cannot slip past each other up or down.
    if(c.p.share===1&&c.o.share===1){
      n.y=0
      if(n.length()<.2)n.set(c.B.a.x-c.A.a.x,0,c.B.a.z-c.A.a.z)
      if(n.length()<1e-6)n.set(1,0,0)
      n.normalize()
    }
    c.s=s;c.t=t
    return c.p.r+c.o.r-d
  }
  // Leaning on somebody is not hitting them. Only a new contact is a blow.
  const fresh=c=>!c.A.hit.touch.has(c.B.a.id+c.p.part+c.p.side+c.o.part+c.o.side)
  const steps=2,h=dt/steps,rubbed=new Map(),carried=new Set()
  for(let step=0;step<steps;step++){
    for(const body of list){
      for(const node of body.nodes)if(node.s){
        const {s,spring:[k,c]}=node
        node.start??=new Quaternion();node.start.copy(s.o)
        log(rest.copy(node.rest).conjugate().premultiply(s.o),theta)
        s.w.addScaledVector(theta,-h*k).divideScalar(1+h*c+h*h*k)
        s.o.premultiply(exp(theta.copy(s.w).multiplyScalar(h),q)).normalize();limit(node)
      }
      body.sx=body.x;body.sz=body.z
      if(body.hipped)pullHips(body,body.hipped,h)
      else{hipsHome(body,home);body.hit.shift.lerp(home,1-Math.exp(-9*h))}
      forward(body)
    }
    for(const t of things){t.sx=t.x;t.sz=t.z}
    const near=collide?surfaces(movers,props):[]
    for(let round=0;round<6;round++){
      for(const body of list)ownBody(body)
      for(const c of pairs){
        // Skin gives before the joints do.
        const depth=measure(c),yielding=.016*((c.A.a.soft??.5)*soft[c.p.part]+(c.B.a.soft??.5)*soft[c.o.part]),C=depth-yielding
        c.depth=depth
        if(depth<=0)continue
        if(c.first){
          c.first=false
          speed(c.p,c.s,dt,va);speed(c.o,c.t,dt,vb)
          // A limb that is being swung into somebody is backed by its motion.
          c.ga=giveOf(c.A.a.firm??.5)/(1+3*Math.max(0,va.dot(n)));c.gb=giveOf(c.B.a.firm??.5)/(1+3*Math.max(0,-vb.dot(n)))
          c.n=n.clone();c.at=pa.clone().lerp(pb,.5)
          if(fresh(c)&&!grips.some(g=>g.body===c.A&&g.other===c.B||g.body===c.B&&g.other===c.A))blow(c,(va.x-vb.x)*n.x+(va.y-vb.y)*n.y+(va.z-vb.z)*n.z)
        }
        if(C<=0)continue
        minus.copy(n).negate()
        solve(c.A,c.p.node,pa,c.ga,c.B,c.o.node,pb,c.gb,minus.clone(),Math.min(C,.05)*.8)
        // Skin on skin: what slides over a body takes it along a little.
        // Up to a limit it does not slide at all: the two spots stay together.
        // A hold keeps its own place.
        if(grips.some(g=>g.body===c.A&&g.other===c.B||g.body===c.B&&g.other===c.A))continue
        const key=c.B.a.id+c.p.part+c.p.side+c.o.part+c.o.side,stuck=c.A.hit.stuck
        const rub=Math.sqrt((c.A.a.grip??1)*(c.B.a.grip??1))*Math.max(roughness[c.p.part]??.45,roughness[c.o.part]??.45)
        let hold=stuck.get(key)
        if(!hold)stuck.set(key,hold={a:own(c.p.node,pa,new Vector3()),b:own(c.o.node,pb,new Vector3())})
        hold.left=.1
        spotA.copy(hold.a).applyQuaternion(c.p.node.A).add(c.p.node.cur);spotB.copy(hold.b).applyQuaternion(c.o.node.A).add(c.o.node.cur)
        const slide=spotA.clone().sub(spotB);slide.addScaledVector(n,-slide.dot(n))
        const far=slide.length(),most=rub*Math.min(depth,.03)
        if(far>most){
          // Slipping: the spots follow, as far behind as the friction reaches.
          own(c.o.node,spotB.addScaledVector(slide,1-most/far),hold.b)
          slide.multiplyScalar(most/far)
        }
        const drag=Math.min(far,most)
        if(drag>1e-4)solve(c.A,c.p.node,pa.clone(),c.ga,c.B,c.o.node,pb.clone(),c.gb,slide.normalize().negate().clone(),drag*.3)
      }
      for(const {g,body,other,hand,part,rest} of grips){
        palm(hand,pa);pb.lerpVectors(part.a,part.b,g.t);n.subVectors(pb,pa)
        const d=n.length(),allowed=rest+Math.max(0,g.gap-rest)*(1-clamp(g.age/.45))
        g.over=d-allowed
        if(d<1e-5||Math.abs(g.over)<.001)continue
        n.divideScalar(d)
        // The hand reaches out more readily than the held part gives way.
        solve(body,hand.node,pa.clone(),1.3*giveOf(body.a.firm??.5),other,part.node,pb.clone(),giveOf(other.a.firm??.5),n.clone(),clamp(g.over,-.05,.06)*.8)
      }
      for(const p of pulls){
        const body=list.find(b=>b.a.id===p.id),c=body&&capOf(body,p.part,p.side)
        if(!c||body.hipped===p)continue
        pa.lerpVectors(c.a,c.b,p.t);n.subVectors(p.goal,pa)
        const d=n.length()
        if(d<1e-4)continue
        // The limb moves first. The rest of the body follows when it is stretched.
        body.slip=p.follow??1
        solve(body,c.node,pa.clone(),1,null,null,null,0,n.divideScalar(d).clone(),Math.min(d,.05)*.7*(p.strength??1)*heavy(body))
        body.slip=1
      }
      for(const c of near){
        const {body,cap,prop}=c,other=prop.body
        pa.lerpVectors(cap.a,cap.b,c.s);v3.subVectors(pa,c.p)
        if(other){v3.x-=other.x-c.px;v3.y-=other.y-c.py;v3.z-=other.z-c.pz}
        const depth=cap.r-.006*(body.a.soft??.5)*(soft[cap.part]??0)-c.d-c.n.dot(v3)
        if(depth<=0)continue
        c.touched=true;rubbed.set(c.body.a.id+cap.part+cap.side+prop.a.id,c)
        // Hips that were lowered by hand rest on a seat with the feet on the floor.
        body.seat=onHips(cap.part)&&(body.hipped||!!body.a.hips)
        body.lift=c.n.y>.5&&!(body.hipped&&!onHips(cap.part));if(body.lift&&onHips(cap.part))body.rests=true
        if(body.lift)carried.add(body)
        solve(body,cap.node,pa.clone(),1,other,nobody,pa,1,c.n.clone(),Math.min(depth,.05)*.8)
        body.lift=body.seat=false
      }
    }
    // What stands against a surface stops there, and what lies on it rests.
    for(const {body,prop,n,touched} of near)if(touched)for(const [{a},s] of [[body,1],...(prop.body?[[prop.body,-1]]:[])]){
      const into=s*(a.vx*n.x+a.vz*n.z+(a.vy||0)*n.y)
      // Whoever rests on something grips it and does not slide down its round edges.
      if(s===1&&n.y>.5){a.vy=Math.max(0,a.vy||0);const grip=Math.exp(-9*h);a.vx*=grip;a.vz*=grip}
      else if(into<0){a.vx-=s*into*n.x;a.vz-=s*into*n.z;a.vy=(a.vy||0)-s*into*n.y}
    }
    for(const t of things){
      const x=t.x-t.sx,z=t.z-t.sz,far=Math.hypot(x,z),most=2.2*h
      if(far>most){t.x=t.sx+x*most/far;t.z=t.sz+z*most/far;forward(t)}
    }
    for(const body of list)if(body.hipped){
      // Feet stopped by something stand where it left them.
      if(near.some(c=>c.touched&&c.body===body&&(c.cap.part==='shin'||c.cap.part==='foot')))for(const s of sides){
        const foot=body.nodes[body.index.get('foot_'+s)],at=body.hit.plant?.[s]
        if(foot&&at){at.x=foot.cur.x-foot.T.x-body.x;at.z=foot.cur.z-foot.T.z-body.z}
      }
      legs(body)
    }
    for(const body of list){
      // Feet do not shoot away, however deep an overlap was.
      const x=body.x-body.sx,z=body.z-body.sz,far=Math.hypot(x,z),most=2.2*h
      if(far<1e-5){body.x=body.sx;body.z=body.sz;forward(body)}
      if(far>most){body.x=body.sx+x*most/far;body.z=body.sz+z*most/far;forward(body)}
      for(const node of body.nodes)if(node.s){
        q.copy(node.start).conjugate().premultiply(node.s.o)
        log(q,node.s.w).divideScalar(h).clampLength(0,9)
        // Held joints come to rest instead of trading tiny corrections.
        const slow=node.s.w.length()
        if(slow<.35)node.s.w.multiplyScalar(slow/.35)
      }
    }
  }
  function blow(c,closing){
    if(closing<.2)return
    const fromA=va.dot(n)>=-vb.dot(n),power=closing*(fromA?c.p.share:c.o.share)
    c.blow=power
    for(const [body,cap,part,sign,mine] of [[c.A,c.p,c.p.part,-1,!fromA],[c.B,c.o,c.o.part,1,fromA]]){
      const rival=body===c.A?c.B:c.A,force=power*clamp(rival.m/body.m,.4,2.5)*(mine?1:.25)
      const dir=c.n.clone().multiplyScalar(sign),flat=Math.hypot(dir.x,dir.z),x=flat>.1?dir.x/flat:0,z=flat>.1?dir.z/flat:0
      const high=clamp((c.at.y-body.a.y)/body.a.height)
      if(mine)strike(body,cap.node,c.at,dir,Math.min(3.2,(part==='head'?3.2:2.4)*force)*(body.a.react??1))
      if(!body.rooted&&flat>.1){
        const go=[body.a.vx,body.a.vz];kick(go,x,z,Math.min(2.4,.9*force*flat)*(body.a.react??1));[body.a.vx,body.a.vz]=go
        // Above the hips a blow tips the body back, at the shins it takes the legs away.
        const lift=high>.3?1:-1
        kick(body.hit.leanRate,x*lift,z*lift,Math.min(3,2.2*force*flat*Math.abs(high-.3)/.5)*(body.a.react??1))
      }
      if(mine&&force>.12)body.hit.count++
    }
  }
  for(const c of pairs)if(!c.first){
    measure(c)
    touching.push({a:c.A.a.id,b:c.B.a.id,parts:[c.p.part,c.o.part],depth:c.depth,blow:c.blow??0})
  }
  for(const {hit:{stuck}} of list)for(const [key,hold] of stuck)if((hold.left-=dt)<=0)stuck.delete(key)
  for(const {body,cap,prop} of rubbed.values())touching.push({a:body.a.id,b:prop.a.id,parts:[cap.part,'surface'],depth:0,blow:0})
  for(const body of list)for(const [key,left] of body.hit.touch)if(left<=dt)body.hit.touch.delete(key);else body.hit.touch.set(key,left-dt)
  for(const c of pairs)if(!c.first)c.A.hit.touch.set(c.B.a.id+c.p.part+c.p.side+c.o.part+c.o.side,.12)
  // ---- dents. The larger, softer part takes the shape of the other.
  const marks=new Map(list.map(b=>[b,[]]))
  const mark=(on,part,by,cap,s,depth)=>{
    if(depth<.001||!(on.a.soft??.5))return
    marks.get(on).push({key:by.a.id+cap.part+cap.side+part.part,cap,depth:Math.min(depth,.05),n:n.clone(),s,part:part.part})
  }
  for(const c of pairs){
    if(c.first)continue
    const depth=measure(c)+.004
    if(soft[c.o.part]*c.o.r>=soft[c.p.part]*c.p.r)mark(c.B,c.o,c.A,c.p,c.s,depth)
    else{n.negate();mark(c.A,c.p,c.B,c.o,c.t,depth)}
  }
  for(const {g,body,other,hand,part} of grips){
    palm(hand,pa);pb.lerpVectors(part.a,part.b,g.t);n.subVectors(pb,pa)
    const d=n.length();n.divideScalar(d||1)
    mark(other,part,body,hand,.45,part.r+hand.r-d)
  }
  for(const [body,now] of marks)press(body,now,dt)
  // ---- write the feet back, and see whether a hold still reaches
  for(const body of list){
    if(!body.rooted){body.a.x+=body.x;body.a.z+=body.z;body.a.y=Math.max(Math.min(0,body.a.y),body.a.y+body.y)}
    // What a surface lifted comes down again when nothing is under it any more.
    // `sink` is for a paused scene, which has no gravity.
    const {hit}=body,rests=carried.has(body)
    if(!body.rooted)hit.raised=Math.min(Math.max(0,body.a.y),Math.max(0,hit.raised+body.y))
    hit.sinking=sink&&!body.rooted&&!rests&&hit.raised>.001
    if(hit.sinking){const down=Math.min(hit.raised,.6*dt);hit.raised-=down;body.a.y-=down}
    hit.seated=!!body.rests
    if(body.hipped)follow(body)
    else hit.plant=null
    for(const n of body.nodes)if(body.hipped&&n.s&&n.free)n.s.w.setScalar(0)
    hit.shifting=!body.hipped&&!body.rests&&hit.shift.distanceTo(hipsHome(body,home))>.002
    recoverLean(hit,dt)
  }
  for(const t of things){t.a.x+=t.x;t.a.z+=t.z;t.a.y=Math.max(Math.min(0,t.a.y),t.a.y+t.y)}
  for(const {g,body,side} of grips){
    g.strain=g.age>.6&&g.over>.09?g.strain+dt:0
    if(g.strain>.35){slipped.push({id:body.a.id,side});body.hit.grips[side]=null}
  }
  return {touching,slipped}
}
// Skin comes back slower than it is pressed in.
const most=6
function press(body,now,dt){
  const old=body.hit.presses
  for(const m of now){
    const was=old.find(p=>p.key===m.key),amount=(was?.now??0)+(1-(was?.now??0))*(1-Math.exp(-22*dt))
    const data={key:m.key,part:m.part,now:amount,gone:false,depth:m.depth,n:m.n,a:m.cap.a.clone(),b:m.cap.b.clone(),r:m.cap.r}
    if(was)Object.assign(was,data);else old.push(data)
  }
  for(const p of old)if(!now.some(m=>m.key===p.key)){p.gone=true;p.now*=Math.exp(-7*dt)}
  old.sort((x,y)=>y.depth*y.now-x.depth*x.now)
  body.hit.presses=old.filter((p,i)=>i<most&&p.now>.02)
}
function recoverLean({lean,leanRate},dt){
  for(let left=dt;left>1e-6;){
    const h=Math.min(left,1/120);left-=h
    for(const i of [0,1]){leanRate[i]+=(-46*lean[i]-8*leanRate[i])*h;lean[i]+=leanRate[i]*h}
  }
  const size=Math.hypot(...lean)
  if(size>.42)for(const i of [0,1])lean[i]*=.42/size
}
export function leanTurn([x,z],out){
  const angle=Math.hypot(x,z)
  return angle<1e-4?out.identity():out.setFromAxisAngle(axis.set(z/angle,0,-x/angle),angle)
}
// Fingers close around what a hand holds. Returns turns in scene directions.
export function fingerTurns(hit,joint){
  const out=new Map(),at=(name,to)=>joint(name,to)
  for(const s of sides){
    if(hit.curl[s]<.02)continue
    const first=new Vector3(),last=new Vector3()
    if(!at('index_01_'+s,first)||!at('pinky_01_'+s,last))continue
    const across=last.sub(first).normalize()
    for(const d of digits){
      const [a,b,c]=[1,2,3].map(k=>{const o=new Vector3();return at(`${d}_0${k}_${s}`,o)?o:null})
      if(!a||!b||!c)continue
      const bend=new Vector3().crossVectors(b.clone().sub(a),c.sub(b)).dot(across),sign=Math.abs(bend)>1e-7?Math.sign(bend):s==='l'?1:-1
      for(const [k,amount] of [[1,.7],[2,.8],[3,.5]])out.set(`${d}_0${k}_${s}`,new Quaternion().setFromAxisAngle(across,sign*amount*hit.curl[s]))
    }
  }
  return out
}
