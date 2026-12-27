import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Group,Matrix4,Mesh,Quaternion,Vector3} from 'three'
import {actor} from '../../src/app/scene-studio/simulation.js'
import {bentBy,calm,hipsOf,makeBody,makeThing,poseOf,settleBodies,still} from '../../src/app/scene-studio/contact.js'

import {buildField,makeProp,trianglesOf} from '../../src/app/scene-studio/field.js'
import {autoBody,measureBody} from '../../src/app/scene-studio/measure.js'
import {packScene,unpackScene} from '../../src/app/scene-studio/archive.js'

// A drawn stick figure, facing +z, 1.75 m tall.
const base={pelvis:[0,.95,0],spine_02:[0,1.05,0],spine_03:[0,1.15,0],spine_04:[0,1.25,0],spine_05:[0,1.38,0],neck_01:[0,1.48,0],head:[0,1.58,.01]}
for(const [s,k] of [['l',1],['r',-1]])Object.assign(base,{['upperarm_'+s]:[.17*k,1.42,0],['lowerarm_'+s]:[.2*k,1.14,0],['hand_'+s]:[.22*k,.9,.03],['middle_01_'+s]:[.22*k,.81,.04],
  ['thigh_'+s]:[.09*k,.9,0],['calf_'+s]:[.1*k,.5,.01],['foot_'+s]:[.1*k,.09,-.02],['ball_'+s]:[.1*k,.03,.1]})
const forwardArm={upperarm_r:[-.17,1.42,0],lowerarm_r:[-.12,1.36,.27],hand_r:[-.05,1.34,.52],middle_01_r:[-.03,1.34,.62]}
function person(id,x,z,yaw=0,pose={},more={}){
  const p={a:{...actor(id,-1,x),id,z,yaw,...more},hit:calm(),pose,before:null}
  p.body=(rooted=false)=>makeBody({a:p.a,hit:p.hit,rooted,before:p.before,joint(name,out){
    const at=p.pose[name]??base[name]
    if(!at)return null
    return out.fromArray(at).applyAxisAngle(new Vector3(0,1,0),p.a.yaw*Math.PI/180).add(new Vector3(p.a.x,p.a.y,p.a.z))
  }})
  return p
}
function run(list,seconds,{rooted=[],each=()=>{},pulls=[],props=()=>[]}={}){
  const out={touching:[],slipped:[]}
  for(let t=0;t<seconds;t+=1/60){
    each(t)
    const bodies=list.map(p=>p.body(rooted.includes(p)))
    const r=settleBodies(bodies,1/60,{pulls,props:props()})
    list.forEach((p,i)=>{p.before=bodies[i].caps;p.last=bodies[i];const f=Math.exp(-4.5/60);p.a.x+=p.a.vx/60;p.a.z+=p.a.vz/60;p.a.vx*=f;p.a.vz*=f})
    out.touching=r.touching;out.slipped.push(...r.slipped)
  }
  return out
}
const ok=p=>assert.ok([p.a.x,p.a.z,...[...p.hit.joints.values()].flatMap(j=>[...j.o.toArray(),...j.w.toArray()])].every(Number.isFinite))

test('two bodies that start inside each other come apart and come to rest',()=>{
  const a=person('a',0,0),b=person('b',.05,.02,180)
  run([a,b],3);ok(a);ok(b)
  assert.ok(Math.hypot(a.a.x-b.a.x,a.a.z-b.a.z)>.2)
  assert.ok(Math.hypot(a.a.x-b.a.x,a.a.z-b.a.z)<1.2,'nobody is thrown across the room')
  const x=[a.a.x,b.a.x];run([a,b],1)
  assert.ok(Math.abs(a.a.x-x[0])+Math.abs(b.a.x-x[1])<.01,'no jitter');assert.ok(still(a.hit)&&still(b.hit))
})
test('bodies that do not touch keep their animation untouched',()=>{
  const a=person('a',0,0),b=person('b',2,0)
  const r=run([a,b],.5)
  assert.equal(r.touching.length,0);assert.ok(bentBy(a.hit)<1e-6);assert.equal(a.a.x,0)
})
test('a pressed arm gives way, and springs back when it is let go',()=>{
  const a=person('a',0,0),b=person('b',.52,.1,0,{},{locked:false})
  a.a.collide=b.a.collide=true
  const arm={upperarm_r:[-.17,1.42,0],lowerarm_r:[-.4,1.2,0],hand_r:[-.6,1.05,0],middle_01_r:[-.68,1,0]}
  b.pose=arm;b.a.x=.72;b.a.z=0
  run([a,b],1,{rooted:[a,b]});ok(b)
  const bent=bentBy(b.hit);assert.ok(bent>.1,'yielded '+bent)
  b.a.x=3;run([a,b],2.5,{rooted:[a,b]});assert.ok(bentBy(b.hit)<.03,'recovered '+bentBy(b.hit))
})
test('firm joints yield less than loose ones',()=>{
  const bent=firm=>{const a=person('a',0,0),b=person('b',0,.62,180,forwardArm,{firm});run([a,b],1);return bentBy(b.hit)}
  assert.ok(bent(.95)<bent(.05))
})
test('a punch moves the one who is hit further than the one who strikes',()=>{
  const a=person('a',0,0),b=person('b',.05,.78,180)
  run([a,b],1.2,{each(t){const k=Math.min(1,t*5);a.pose=Object.fromEntries(Object.entries(forwardArm).map(([n,p])=>[n,p.map((v,i)=>base[n][i]+(v-base[n][i])*k)]))}})
  assert.ok(b.hit.count>0);assert.ok(b.a.z-.78>.02,'pushed '+(b.a.z-.78));assert.ok(b.a.z-.78>Math.abs(a.a.z))
})
test('elbows never bend backwards',()=>{
  const a=person('a',0,0,0,forwardArm)
  run([a],1.5,{rooted:[a],pulls:[{id:'a',part:'forearm',side:'r',t:1,goal:new Vector3(-.3,.9,.2)}]})
  const at=n=>a.last.nodes[a.last.index.get(n)].cur,u=at('lowerarm_r').clone().sub(at('upperarm_r')).normalize(),f=at('hand_r').clone().sub(at('lowerarm_r')).normalize()
  const node=a.last.nodes[a.last.index.get('lowerarm_r')]
  assert.ok(u.clone().cross(f).dot(node.hinge.clone().applyQuaternion(a.last.nodes[node.p].A))>-.12)
})
test('a pull with the mouse moves the limb there and lets it return',()=>{
  const a=person('a',0,0),goal=new Vector3(.45,1.2,.25)
  run([a],1,{pulls:[{id:'a',part:'hand',side:'l',t:.3,goal}]})
  const c=a.last.caps.find(c=>c.part==='hand'&&c.side==='l')
  assert.ok(c.a.clone().lerp(c.b,.3).distanceTo(goal)<.06)
  run([a],2.5);assert.ok(bentBy(a.hit)<.03)
})
test('a hand keeps hold of a moving arm, and slips when it is torn away',()=>{
  const a=person('a',0,0),b=person('b',.55,.35,-90)
  a.a.holdLeft='b|forearm|l'
  run([a,b],1.2);ok(a);ok(b)
  const gap=()=>{const h=a.last.caps.find(c=>c.part==='hand'&&c.side==='l'),f=b.last.caps.find(c=>c.part==='forearm'&&c.side==='l');return h.a.clone().lerp(h.b,.45).distanceTo(f.a.clone().lerp(f.b,a.hit.grips.l.t))}
  assert.ok(gap()<.12,'gap '+gap());assert.ok(a.hit.curl.l>.9)
  const from=b.a.x;run([a,b],1,{rooted:[a],each(){a.a.x-=.004}});assert.ok(b.a.x<from-.03,'follows '+(b.a.x-from))
  const torn=run([a,b],1.5,{rooted:[a,b],each(){a.a.x-=.03}})
  assert.deepEqual(torn.slipped[0],{id:'a',side:'l'})
})
test('two people holding on to each other come to rest',()=>{
  const a=person('a',0,0),b=person('b',.02,.42,180)
  a.a.holdLeft='b|arm|r';b.a.holdLeft='a|arm|r';a.a.holdRight='b|belly|'
  run([a,b],3)
  let most=0;const x=a.a.x,z=b.a.z
  run([a,b],2,{each(){for(const p of [a,b])for(const j of p.hit.joints.values())most=Math.max(most,j.w.length())}})
  assert.ok(most<.1,'joint speed '+most);assert.ok(still(a.hit)&&still(b.hit));assert.ok(Math.hypot(a.a.x-x,b.a.z-z)<.01)
})
test('an arm that is pushed inwards stops at its own body',()=>{
  const a=person('a',0,0)
  run([a],1.5,{rooted:[a],pulls:[{id:'a',part:'hand',side:'r',t:.4,goal:new Vector3(.05,1.1,0)}]})
  const cap=p=>a.last.caps.find(c=>c.part===p&&(p!=='hand'||c.side==='r')),h=cap('hand'),b=cap('belly')
  const gap=h.a.clone().lerp(h.b,.4).distanceTo(b.a.clone().lerp(b.b,.5));assert.ok(gap>.09,'gap '+gap);ok(a)
})
test('pressed skin is marked on the softer part and fades afterwards',()=>{
  const a=person('a',0,0,0,forwardArm),b=person('b',.05,.72,180)
  run([a,b],.5)
  assert.ok(b.hit.presses.some(p=>p.now>.5&&p.depth>.002));assert.equal(a.hit.presses.filter(p=>p.part==='hand').length,0)
  b.a.z=3;run([a,b],1.5);assert.equal(b.hit.presses.length,0)
})
test('three crowded characters stay finite with extreme settings',()=>{
  const list=[person('a',0,0,0,forwardArm,{firm:0,soft:1}),person('b',.1,.1,90,forwardArm,{firm:1,soft:0,mass:400}),person('c',-.1,.05,200,{},{firm:0,mass:5})]
  list[0].a.holdRight='c|thigh|r';list[2].a.holdLeft='b|shoulders|'
  run(list,4,{each(t){list[1].a.yaw=90+t*200}});list.forEach(ok)
  assert.ok(list.every(p=>Math.hypot(p.a.x,p.a.z)<6))
})

// A bench seat with a back, built from boxes.
function bench(){
  const g=new Group()
  for(const [w,h,d,x,y,z] of [[1.6,.45,.8,0,.225,0],[1.6,.5,.2,0,.7,-.3]]){const m=new Mesh(new BoxGeometry(w,h,d));m.position.set(x,y,z);g.add(m)}
  return buildField(trianglesOf(g))
}
test('the shape of an object is known inside and out',()=>{
  const f=bench(),n=new Vector3()
  assert.ok(Math.abs(f.sample(new Vector3(0,.6,.2),n)-.15)<.03);assert.ok(n.y>.8)
  assert.ok(f.sample(new Vector3(0,.25,.1),n)<-.1);assert.ok(f.sample(new Vector3(3,1,0),n)>1.5)
  assert.ok(Math.abs(f.volume-.736)<.25)
  const open=new Mesh(new BoxGeometry(1,1,1));open.geometry.setIndex([...open.geometry.index.array].slice(0,30))
  assert.ok(buildField(trianglesOf(open)).sample(new Vector3(0,0,.4),n)>=0,'an open box is a shell')
})
test('a body stops at furniture, rests on a seat and leaves furniture in place',()=>{
  const field=bench(),a={...actor('bench',0,0),kind:'prop',id:'s',height:.95},props=()=>[makeProp({a,field,matrix:new Matrix4()})]
  const p=person('p',0,.55);run([p],2,{props});ok(p)
  for(const c of p.last.caps)for(const s of [0,.5,1])assert.ok(field.sample(c.a.clone().lerp(c.b,s),new Vector3())>c.r-.03,c.part+c.side)
  assert.equal(a.x,0)
  // Dropped from above it lies on the seat instead of falling through.
  const q=person('q',0,.12);q.a.y=.6
  run([q],3,{props,each(){q.a.vy-=9.81/60;q.a.y=Math.max(0,q.a.y+q.a.vy/60)}});ok(q)
  assert.ok(q.a.y>.38&&q.a.y<.6,'rests at '+q.a.y);const y=q.a.y
  run([q],1,{props,each(){q.a.vy-=9.81/60;q.a.y=Math.max(0,q.a.y+q.a.vy/60)}});assert.ok(Math.abs(q.a.y-y)<.01)
})
test('an object that can be pushed gives way',()=>{
  const g=new Group();g.add(new Mesh(new BoxGeometry(.4,.8,.4)));g.children[0].position.y=.4
  const field=buildField(trianglesOf(g)),a={...actor('box',0,0),kind:'prop',id:'b',height:.8,girth:.25,mass:6,pushable:true},p=person('p',0,-.4)
  run([p],1,{each(){p.a.z+=.004},props(){const prop=makeProp({a,field,matrix:new Matrix4().makeTranslation(a.x,a.y,a.z),fixed:false});prop.body=makeThing(a);return [prop]}})
  assert.ok(a.z>.08,'moved '+a.z);ok(p)
})
test('a pulled limb stays where it is left, turns with the body and can be reset',()=>{
  const a=person('a',0,0),goal=new Vector3(.45,1.55,.2),hand=()=>{const c=a.last.caps.find(c=>c.part==='hand'&&c.side==='l');return c.a.clone().lerp(c.b,.3)}
  run([a],1.5,{pulls:[{id:'a',part:'hand',side:'l',t:.3,goal,strength:1,follow:.1}]})
  assert.ok(hand().distanceTo(goal)<.08,'reached '+hand().distanceTo(goal));assert.ok(Math.hypot(a.a.x,a.a.z)<.1)
  const at=hand().sub(new Vector3(a.a.x,0,a.a.z));a.a.pose=poseOf(a.last)
  run([a],3);assert.ok(hand().sub(new Vector3(a.a.x,0,a.a.z)).distanceTo(at)<.02);assert.ok(still(a.hit))
  a.a.yaw=90;run([a],.2);assert.ok(hand().sub(new Vector3(a.a.x,0,a.a.z)).distanceTo(at.clone().applyAxisAngle(new Vector3(0,1,0),Math.PI/2))<.03)
  a.hit=calm();run([a],.05);assert.ok(bentBy(a.hit)>.5,'a reopened scene starts in the pose')
  a.a.pose=null;run([a],3);assert.ok(bentBy(a.hit)<.03)
})
test('joint range and bounce change how a body answers',()=>{
  const far=range=>{const a=person('a',0,0,0,{},{range});run([a],1,{rooted:[a],pulls:[{id:'a',part:'hand',side:'l',t:.3,goal:new Vector3(.5,1.9,.1)}]});return bentBy(a.hit)}
  assert.ok(far(1)>far(.3)+.5)
  const swing=bounce=>{const a=person('a',0,0,0,{},{bounce});run([a],1,{rooted:[a],pulls:[{id:'a',part:'hand',side:'l',t:.3,goal:new Vector3(.2,1.35,.6)}]});let turns=0,last=0;run([a],2,{rooted:[a],each(){const j=a.hit.joints.get('upperarm_l'),s=Math.sign(Math.round(100*j.o.x));if(s&&last&&s!==last)turns++;if(s)last=s}});return turns}
  assert.ok(swing(1)>swing(0))
})
test('automatic physics reads weight and limb thickness from the body',()=>{
  const points=[],index=[],tube=(a,b,r)=>{const A=new Vector3(...a),V=new Vector3(...b).sub(A),q=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),V.clone().normalize()),n=points.length/3
    for(let i=0;i<=12;i++)for(let k=0;k<16;k++)points.push(...new Vector3(r*Math.cos(k*Math.PI/8),V.length()*i/12,r*Math.sin(k*Math.PI/8)).applyQuaternion(q).add(A))
    for(let i=0;i<12;i++)for(let k=0;k<16;k++){const u=n+16*i+k,v=n+16*i+(k+1)%16;index.push(u,u+16,v,v,u+16,v+16)}}
  tube([0,0,0],[0,1.75,0],.13);for(const s of ['l','r'])tube(base['upperarm_'+s],base['lowerarm_'+s],.06)
  const shape=measureBody(new Float32Array(points),index,(n,o)=>base[n]&&o.fromArray(base[n]))
  assert.ok(Math.abs(shape.radii.arml*1.75-.06)<.01,shape.radii.arml*1.75)
  assert.ok(autoBody({height:1.75,sx:1,sz:1},shape).mass>60);assert.ok(autoBody({height:1.9,sx:1,sz:1},null).mass>autoBody({height:1.6,sx:1,sz:1},null).mass)
})
test('scene files keep kept poses and physics, and refuse broken ones',async()=>{
  const lead={...actor('Creator',-1,0),kind:'native',pose:{upperarm_l:[0,0,.6,.8]},stiff:{head:.9},auto:false,range:1.5,bounce:.2,pushable:true}
  const open=async a=>unpackScene(await packScene([],[],0,a).arrayBuffer()).creator
  const back=await open(lead);for(const k of ['pose','stiff','auto','range','bounce','pushable'])assert.deepEqual(back[k],lead[k])
  await assert.rejects(open({...lead,pose:{tail:[0,0,0,1]}}));await assert.rejects(open({...lead,pose:{head:[0,0,0,0]}}));await assert.rejects(open({...lead,range:9}))
  const {auto,pose,stiff,range,bounce,react,pushable,...old}=lead;assert.equal((await open({...old,firm:.9})).auto,false);assert.equal((await open(old)).auto,true)
})

// ---- mouths
const lips={half:.025,jaw:.029,down:.01,up:.007}
const ball=(r,x,y,z)=>(p,n)=>{n.set(p.x-x,p.y-y,p.z-z);const d=n.length();n.divideScalar(d||1);return d-r}
test('a mouth opens as far as the object between the lips needs',async()=>{
  const {bite}=await import('../../src/app/scene-studio/mouth.js'),{Matrix4}=await import('three'),frame=new Matrix4()
  const small=bite(lips,frame,ball(.006,0,-.005,0)),large=bite(lips,frame,ball(.013,0,-.011,0))
  assert.ok(small.in&&large.in&&large.open>small.open+.25,JSON.stringify([small,large]))
  assert.ok(large.open*lips.jaw+large.round*lips.down>=.0225,'the lower lip clears the object')
  assert.equal(bite(lips,frame,ball(.04,0,-.02,0)),null,'too big')
  assert.equal(bite(lips,frame,ball(.013,0,-.011,.2)),null,'too far')
  assert.equal(bite(lips,frame,ball(.013,0,.03,0)),null,'on the nose')
  const near=bite(lips,frame,ball(.013,0,-.011,.03))
  assert.ok(!near.in&&near.open>0&&near.open<large.open,'gets ready')
  // The same mouth on a character of twice the size takes twice the object.
  const twice=bite(lips,new Matrix4().makeScale(2,2,2),ball(.026,0,-.022,0))
  assert.ok(Math.abs(twice.open-large.open)<.02)
})
test('the thick end of an object goes in, and only when it fits',async()=>{
  const {fitObject}=await import('../../src/app/scene-studio/mouth.js')
  const dots=(r,end)=>{const out=[];for(let i=0;i<2000;i++){const a=i*2.4,y=1-2*i/1999,s=Math.sqrt(1-y*y);out.push(r*s*Math.cos(a),end+r*y,r*s*Math.sin(a))}for(let i=0;i<=60;i++)out.push(.002*Math.cos(i),i/60*.1,.002*Math.sin(i));return new Float32Array(out)}
  const fit=fitObject(lips,dots(.013,.107))
  assert.ok(Math.abs(fit.widest-.026)<.003)
  const tip=new Vector3(0,.12,0).applyQuaternion(fit.turn).add(fit.at),tail=new Vector3().applyQuaternion(fit.turn).add(fit.at)
  assert.ok(tip.z<-.005&&tail.z>.08,'ball inside, stick outside')
  const thin=fitObject(lips,dots(.05,.107));assert.ok(!thin.at||thin.widest<.01,'the ball is too big')
})
test('lips ease open and come to rest',async()=>{
  const {easeMouth}=await import('../../src/app/scene-studio/mouth.js'),now={open:0,round:0}
  easeMouth(now,{open:.7,round:.2},1/60);assert.ok(now.open>.05&&now.open<.3&&now.moving)
  for(let i=0;i<60;i++)easeMouth(now,{open:.7,round:.2},1/60)
  assert.deepEqual([now.open,now.round,now.moving],[.7,.2,false])
  for(let i=0;i<60;i++)easeMouth(now,null,1/60)
  assert.deepEqual([now.open,now.moving],[0,false])
})

// ---- hips
const footAt=(p,s='l')=>p.last.nodes[p.last.index.get('foot_'+s)].cur.clone()
const hipAt=p=>p.last.nodes[0].cur.clone()
test('pulled hips go down while the feet stay and the knees bend',()=>{
  const p=person('p',0,0);run([p],.1);const foot=footAt(p)
  run([p],1.5,{pulls:[{id:'p',part:'hips',side:'',t:.5,goal:new Vector3(0,.45,-.2),strength:.8}]});ok(p)
  assert.ok(hipAt(p).y<.58,'hips at '+hipAt(p).y);assert.ok(footAt(p).distanceTo(foot)<.05,'feet moved '+footAt(p).distanceTo(foot))
  const knee=p.last.nodes[p.last.index.get('calf_l')].cur
  assert.ok(knee.z>hipAt(p).z+.2,'knees point forward');assert.ok(p.last.nodes[p.last.index.get('head')].cur.z>hipAt(p).z+.05,'leans to keep balance')
  // Kept after letting go, and back up when reset.
  p.a.pose=poseOf(p.last);p.a.hips=hipsOf(p.last);const low=hipAt(p).y
  run([p],1.5);assert.ok(Math.abs(hipAt(p).y-low)<.03&&footAt(p).y<foot.y+.04,'kept '+hipAt(p).y+' '+footAt(p).y);assert.ok(still(p.hit))
  p.a.pose=p.a.hips=null;run([p],2.5);assert.ok(Math.abs(hipAt(p).y-.95)<.01&&bentBy(p.hit)<.05,'stands')
})
test('hips pulled far away take the feet along, never off the floor',()=>{
  const p=person('p',0,0);run([p],2,{pulls:[{id:'p',part:'hips',side:'',t:.5,goal:new Vector3(1.4,1.6,0),strength:1}]});ok(p)
  assert.ok(Math.abs(hipAt(p).x-1.4)<.1&&hipAt(p).y<1);assert.ok(footAt(p).y<.13&&p.a.x>.9&&p.a.y<.01)
})
test('hips pulled down onto a seat sit on it with the feet on the floor',()=>{
  const field=bench(),a={...actor('bench',0,0),kind:'prop',id:'s',height:.95},props=()=>[makeProp({a,field,matrix:new Matrix4()})]
  const top=field.box.max.y,p=person('p',0,.62);let goal=new Vector3(0,.95,.62)
  run([p],2.5,{props,pulls:[{id:'p',part:'hips',side:'',t:.5,goal,strength:.8}],each(t){goal.set(0,Math.max(.3,1.05-Math.max(0,t-1)),Math.max(.05,.62-t*.6))}});ok(p)
  assert.ok(p.hit.seated,'rests on the seat');assert.ok(hipAt(p).y>.42&&hipAt(p).y<.8,'hips at '+hipAt(p).y+' of '+top);assert.ok(footAt(p).y<.2,'feet at '+JSON.stringify([footAt(p),hipAt(p),p.a.x,p.a.y,p.a.z,p.hit.shift,p.hit.plant,p.last.nodes[p.last.index.get('calf_l')].cur]))
})

// ---- friction and weight
test('a resting hand takes the other body along, and slides when skin is slippery',()=>{
  const drag=grip=>{
    const a=person('a',0,0,0,forwardArm,{grip}),b=person('b',.02,.66,180,{},{grip})
    run([a,b],.6,{rooted:[a]});const z=b.a.z,x=b.a.x
    run([a,b],.5,{rooted:[a],each(){a.a.x+=.3/60}});ok(a);ok(b)
    const spine=n=>b.last.nodes[b.last.index.get(n)].cur.x-x
    return Math.max(Math.abs(spine('spine_04')),Math.abs(b.a.x-x))
  }
  const firm=drag(1.5),loose=drag(0)
  assert.ok(firm>loose+.004,`held ${firm}, slippery ${loose}`)
})
test('a heavy body follows the hand more slowly than a light one',()=>{
  const far=mass=>{const p=person('p',0,0,0,{},{mass});run([p],.12,{pulls:[{id:'p',part:'hips',side:'',t:.5,goal:new Vector3(0,.4,-.2),strength:.8}]});return .95-hipAt(p).y}
  assert.ok(far(50)>1.15*far(140),far(50)+' '+far(140))
})
