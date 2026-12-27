import {AnimationMixer,Box3,BufferAttribute,Euler,Group,MathUtils,Matrix3,Matrix4,Quaternion,Vector3} from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {readLocalGLBAsset} from '../../wardrobe/import.js'
import {actor,simulate,step} from './simulation.js'
import {motionOffset,sample} from './tracks.js'
import {packScene,unpackScene} from './archive.js'
import {matchBones,performanceClip} from '../mocap/characters.js'
import {bentBy,calm,contactJoints,fingerJoints,hipsOf,fingerTurns,leanTurn,makeBody,makeThing,poseOf,rangeOf,settleBodies,still} from './contact.js'
import {buildField,makeProp,trianglesOf} from './field.js'
import {autoBody,autoProp,measureModel} from './measure.js'
import {bite,easeMouth,fitObject,mouthDepth,mouthKeys,mouthShapes,roomOf,validMouth} from './mouth.js'
import {pressUniforms,writePresses,yieldingMaterial} from './press.js'
import {softMotion,validSoft} from './softness.js'
import {readTake,writeTake} from '../mocap/take.js'
import {between,createCigarette,handPose,lipPose} from './cigarette.js'
import {defaults,smokeAt,smokeId,smokeLength} from '../../motion/smoking.js'

function release(source){
  const resources=new Set()
  source.scene.traverse(node=>{
    if(node.geometry)resources.add(node.geometry)
    if(node.skeleton)resources.add(node.skeleton)
    for(const m of [node.material].flat())if(m){
      resources.add(m)
      for(const t of Object.values(m))if(t?.isTexture)resources.add(t)
    }
  })
  for(const resource of resources)resource.dispose()
}
const deg=MathUtils.radToDeg,rad=MathUtils.degToRad
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
function frame(){const g=new Group();g.rotation.order='YXZ';return g}

// The one scene document. `lead` is the character open in the editor and is
// drawn by the studio figure. Every other entity is an item drawn from here.
// Deleted items stay shelved until undo can no longer reach them.
export function cast({solve=null,library=()=>null,leadJoints=()=>null,leadShape=()=>null,leadTurn=()=>null,leadMouth=()=>null,leadSoft=()=>null,leadSmoke=()=>null,leadMotion=()=>null}={}){
  const root=new Group(),items=[],assets=[],shelf=new Set()
  // Recorded performances by id. Any character can play any of them.
  const takes=new Map()
  root.name='Humanoit scene'
  const lead={a:{...actor('Creator',-1,0),kind:'native'},group:frame(),height:1.75,clip:-1,hit:calm()}
  root.add(lead.group)
  const all=()=>[lead,...items]
  const find=id=>all().find(i=>i.a.id===id)
  let clock=0,upright=false
  const lean=new Quaternion()
  // Place a character in the scene, tipped by the last hit it took. Outside the
  // Scene workspace the open character is the fixed point and stays upright.
  function place(item){
    const {a,group}=item
    if(item!==lead)group.visible=a.visible
    const [lift,turn]=motionOffset(a,clock),y=a.height/item.height
    group.position.set(a.x,a.y+lift,a.z)
    group.rotation.set(rad(a.pitch),rad(a.yaw)+turn,rad(a.roll))
    group.scale.set(y*a.sx,y,y*a.sz)
    if(!(item===lead&&upright))group.quaternion.premultiply(leanTurn(item.hit.lean,lean))
  }
  // A motion that loops from the moment this character started it.
  const phase=(a,length)=>length>0?((clock-a.takeStart)*a.speed%length+length)%length:0
  const bonesOf=item=>{
    if(item.named)return item.named
    const list=[];item.node.traverse(o=>{if(o.isBone)list.push(o)})
    const names=matchBones(list.map(b=>b.name))
    return item.named=new Map(list.filter(b=>names.has(b.name)).map(b=>[names.get(b.name),b]))
  }
  // How thick a character is, read once from its mesh.
  function shapeOf(item){
    if(item===lead)return leadShape()
    if(!item.asset.rigged)return null
    if(item.asset.shape===undefined)try{item.asset.shape=measureModel(item.node,bonesOf(item))}catch(e){item.asset.shape=null;console.warn(e)}
    return item.asset.shape
  }
  // Automatic physics keeps its numbers in step with the body.
  function tune(item){
    const {a}=item,field=item.asset?.field
    if(!a.auto||item!==lead&&!item.asset.rigged&&!field)return
    const shape=field?null:shapeOf(item),key=[a.height,a.sx,a.sz].join()
    if(item.tuned===key&&item.tunedBy===shape)return
    item.tuned=key;item.tunedBy=shape
    Object.assign(a,field?autoProp(a,field):autoBody(a,shape))
  }
  const limbed=item=>item.a.visible&&!item.a.parent&&(item===lead||item.asset.rigged&&['pelvis','upperarm_l','thigh_l'].every(n=>bonesOf(item).has(n)))
  const stance=new Euler()
  const facing=({a})=>new Quaternion().setFromEuler(stance.set(rad(a.pitch),rad(a.yaw)+motionOffset(a,clock)[1],rad(a.roll),'YXZ'))
  const twist=new Quaternion(),own=new Quaternion()
  function pose(item){
    place(item);tune(item)
    if(!item.mixer)return
    unbend(item);animate(item)
    if(item.asset.rigged&&bentBy(item.hit)>1e-3)bend(item)
  }
  // Back to the animated pose, before the mixer compares its values.
  function unbend(item){
    for(const [bone,q,p] of item.bent??[]){bone.quaternion.copy(q);if(p)bone.position.copy(p)}
    item.bent=null
  }
  function animate(item){
    const {a,mixer}=item
    const motion=a.play&&!takes.has(a.take)?library(a):null
    if(motion!==item.motion){
      item.motion=motion
      if(!item.rested){
        item.rested=[]
        item.node.traverse(o=>{if(o.isBone)item.rested.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()])})
      }
      mixer.stopAllAction();item.clip=undefined;item.live=null
      for(const [o,p,q,s] of item.rested){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s)}
      if(motion)try{item.live=solve(item,motion)}catch(e){item.a.play=null;item.motion=null;item.problem=e.message}
    }
    if(item.live){
      if(a.visible)item.live.pose(phase(a,item.live.length))
      return
    }
    const wanted=takes.has(a.take)?a.take:a.clip
    if(wanted!==item.clip){
      mixer.stopAllAction()
      if(item.performed){mixer.uncacheClip(item.performed);item.performed=null}
      item.clip=wanted
      if(typeof wanted==='string'){
        try{item.performed=performanceClip(takes.get(wanted).take,item.asset.source.scene).clip}catch(e){item.a.take=null;item.clip=-1;console.warn(e)}
        if(item.performed)mixer.clipAction(item.performed).play()
      }else if(wanted>=0)mixer.clipAction(item.asset.source.animations[wanted]).play()
    }
    if(!a.visible)return
    if(item.performed)mixer.setTime(Math.max(0,(clock-a.takeStart)*a.speed)%takes.get(wanted).take.length)
    else if(a.clip>=0)mixer.setTime(clock*a.speed)
  }
  // Turn the joints that gave way, over the animated pose.
  function bend(item){
    const bones=bonesOf(item),turns=new Map([...item.hit.joints].filter(([,j])=>Math.abs(j.o.w)<1-1e-7).map(([n,j])=>[n,j.o]))
    item.group.updateWorldMatrix(true,true)
    const spin=scene3()
    for(const [name,o] of fingerTurns(item.hit,(n,out)=>{const b=bones.get(n);return b&&out.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inverse)}))turns.set(name,o)
    const plan=[]
    for(const [name,o] of turns){
      const bone=bones.get(name)
      if(!bone)continue
      bone.parent.matrixWorld.decompose(tmp,twist,tmp2);twist.premultiply(spin)
      plan.push([bone,twist.clone(),o])
    }
    item.bent=[]
    const hips=item.hit.shift.lengthSq()>1e-10&&bones.get('pelvis')
    if(hips){
      item.bent.push([hips,hips.quaternion.clone(),hips.position.clone()])
      // The shift is in scene directions. The bone lives in its parent's.
      const M=new Matrix4().multiplyMatrices(inverse,hips.parent.matrixWorld).invert(),zero=new Vector3().applyMatrix4(M)
      hips.position.add(item.hit.shift.clone().applyMatrix4(M).sub(zero))
    }
    for(const [bone,parent,o] of plan){
      item.bent.push([bone,bone.quaternion.clone()])
      bone.quaternion.premultiply(own.copy(parent).invert().multiply(o).multiply(parent))
    }
  }
  const inverse=new Matrix4(),place3=new Matrix4(),tmp=new Vector3(),tmp2=new Vector3(),spin3=new Quaternion()
  // World to scene. The scene is moved around the open character outside Scene.
  function scene3(){inverse.copy(root.matrixWorld).invert();return spin3.setFromRotationMatrix(inverse)}
  // Where this character's joints are now, in scene space.
  function reader(item){
    if(item===lead){
      const joints=leadJoints()
      if(!joints)return null
      place3.multiplyMatrices(inverse,lead.group.matrixWorld)
      const space=place3.clone()
      return (name,out)=>{const p=joints(name);return p&&out.fromArray(p).applyMatrix4(space)}
    }
    if(!item.asset.rigged)return null
    const bones=bonesOf(item)
    return (name,out)=>{const bone=bones.get(name);return bone&&out.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse)}
  }
  // ---- mouths
  function mouthOf(item){
    if(item===lead)return leadMouth()
    const {asset}=item
    if(asset.mouth===undefined){
      asset.mouth=null
      asset.source.scene.traverse(o=>{const m=o.userData?.humanoitMouth;if(validMouth(m))asset.mouth=m})
    }
    return asset.mouth
  }
  // The lips in the scene. The head has its animated turn, then what contact added.
  // `stood` is where the open character stood, `bent` skips what the bones already show.
  function lipsOf(item,mouth,stood=null,bent=false){
    const m=new Matrix4()
    if(item===lead){
      const joints=leadJoints(),q=leadTurn('head'),at=joints?.('head')
      if(!q||!at)return null
      m.compose(tmp.fromArray(at),own.fromArray(q).normalize(),tmp2.set(1,1,1)).premultiply(stood??place3.multiplyMatrices(inverse,lead.group.matrixWorld))
    }else{
      const bone=bonesOf(item).get('head');if(!bone)return null
      m.multiplyMatrices(inverse,bone.matrixWorld)
    }
    const node=item.body?.nodes[item.body.index.get('head')]
    if(node&&!bent)m.premultiply(new Matrix4().makeTranslation(tmp.copy(node.T).negate())).premultiply(new Matrix4().makeRotationFromQuaternion(node.A)).premultiply(new Matrix4().makeTranslation(node.cur))
    return m.multiply(new Matrix4().fromArray(mouth.at))
  }
  const eater=item=>item.a.visible&&item.a.lips!==false&&item.a.collide!==false&&item.body
  // An object held by the lips keeps its place between them.
  function carry(item,lips){
    const at=new Vector3(),turn=new Quaternion(),size=new Vector3(),{group,a}=item
    lips.decompose(at,turn,size)
    group.position.fromArray(a.bite.at).applyMatrix4(lips);group.quaternion.fromArray(a.bite.at,3).normalize().premultiply(turn)
    read(item);place(item);group.updateMatrixWorld(true)
  }
  const relative=(item,lips)=>{
    const at=new Vector3(),turn=new Quaternion(),size=new Vector3();lips.decompose(at,turn,size)
    return [...item.group.position.clone().applyMatrix4(lips.clone().invert()).toArray(),...turn.invert().multiply(item.group.quaternion).toArray()].map(v=>+v.toFixed(5))
  }
  const bitten=(item,held)=>item.a.bite&&!item.a.parent&&item.a.visible&&!held?.has(item)?find(item.a.bite.to):null
  function mouths(props,dt,held,collide){
    const faces=new Map(),small=props.filter(p=>p.a.height<3)
    for(const p of props)p.item.inMouth=null
    if(small.length)for(const item of all()){
      if(!eater(item)||!small.some(p=>bitten(p.item,held)===item||p.bounds.distanceToPoint(item.body.nodes[item.body.index.get('head')]?.cur??tmp.set(1e6,0,0))<.4*item.a.height))continue
      const mouth=mouthOf(item),lips=mouth&&lipsOf(item,mouth)
      if(lips)faces.set(item,{mouth,lips})
    }
    for(const p of small){
      const by=bitten(p.item,held),face=faces.get(by)
      if(face){carry(p.item,face.lips);p.move(new Matrix4().multiplyMatrices(inverse,p.item.group.matrixWorld))}
    }
    for(const item of all()){
      const face=faces.get(item);let to=null
      if(face)for(const p of small){
        const own=bitten(p.item,held)===item
        if(!collide&&!own)continue
        const found=bite(face.mouth,face.lips,p.sample)
        if(own||found)(item.body.eats??=new Set()).add(p.a.id)
        if(!found)continue
        if(found.in)p.item.inMouth={to:item.a.id,at(){
          // Let go of, it slides down until the upper teeth are clear.
          const at=relative(p.item,face.lips),room=roomOf(face.mouth).low-(found.low??0)
          if(found.clash>0&&room>0)at[1]=+(at[1]-Math.min(found.clash,room)).toFixed(5)
          return at
        }}
        to=Object.fromEntries(mouthKeys.map(k=>[k,Math.max(to?.[k]??0,found[k]??0)]))
      }
      easeMouth(item.hit.mouth,to,dt)
    }
    return faces
  }
  function showMouth(item){
    item.lips??=(()=>{const list=[];item.node.traverse(o=>{const d=o.morphTargetDictionary;if(d&&mouthShapes[0] in d)list.push([o,mouthShapes.map(n=>d[n])])});return list})()
    for(const [mesh,ids] of item.lips)ids.forEach((id,i)=>{if(id!==undefined)mesh.morphTargetInfluences[id]=item.hit.mouth[mouthKeys[i]]??0})
  }
  // ---- soft regions follow the finished pose
  function jointNow(item,name,stood,here){
    if(item!==lead){const bone=bonesOf(item).get(name);return bone&&new Matrix4().multiplyMatrices(inverse,bone.matrixWorld)}
    const node=lead.body?.nodes[lead.body.index.get(name)],q=leadTurn(name),p=leadJoints()?.(name)
    if(!node||!q||!p)return null
    const {x,y,z}=lead.body,m=new Matrix4().compose(new Vector3().fromArray(p),new Quaternion().fromArray(q).normalize(),new Vector3(1,1,1)).premultiply(stood)
    m.premultiply(new Matrix4().makeTranslation(-node.T.x,-node.T.y,-node.T.z)).premultiply(new Matrix4().makeRotationFromQuaternion(node.A)).premultiply(new Matrix4().makeTranslation(node.cur.x-x,node.cur.y-y,node.cur.z-z))
    return m.premultiply(stood.clone().invert()).premultiply(here)
  }
  function sway(dt,stood){
    root.updateMatrixWorld(true)
    const here=new Matrix4().multiplyMatrices(inverse,lead.group.matrixWorld)
    for(const item of all()){
      const parts=item.body&&item.a.sway>0?item===lead?leadSoft()?.parts:item.asset.soft:null
      if(!parts){item.soft=null;continue}
      if(item.soft?.of!==parts)item.soft=Object.assign(softMotion(parts),{of:parts})
      item.soft.step(dt,name=>jointNow(item,name,stood,here),item.a.sway)
    }
  }
  const swaying=item=>!!item.soft&&item.soft.moves.some(m=>m.lengthSq()>1e-7)
  // ---- cigarettes. They follow the finished pose and are drawn with the scene.
  const smokers=new Map(),playsSmoke=item=>(item===lead&&leadMotion()||{id:item.a.play}).id===smokeId
  // The smoking motion always brings one along.
  const smokeOf=item=>(item===lead?leadSmoke():item.a.smoke)??(playsSmoke(item)?defaults:null)
  const canSmoke=item=>(item===lead||item.asset.rigged)&&!!mouthOf(item)
  function smoke(dt){
    const live=all().filter(item=>item.a.visible&&!item.a.parent&&smokeOf(item)&&canSmoke(item))
    for(const [item,c] of smokers)if(!live.includes(item)){c.dispose();smokers.delete(item)}
    if(!live.length)return 0
    root.updateMatrixWorld(true);scene3()
    const here=new Matrix4().multiplyMatrices(inverse,lead.group.matrixWorld)
    clock2+=dt
    for(const [n,item] of live.entries()){
      const settings=smokeOf(item)
      const joint=name=>{
        if(item!==lead){const b=bonesOf(item).get(name);return b?new Matrix4().multiplyMatrices(inverse,b.matrixWorld):null}
        const q=leadTurn(name),p=leadJoints()?.(name)
        return item.body&&jointNow(lead,name,stoodAt??here,here)||(p&&q?new Matrix4().compose(new Vector3().fromArray(p),new Quaternion().fromArray(q).normalize(),new Vector3(1,1,1)).premultiply(here):null)
      }
      const head=joint('head');if(!head)continue
      const lips=head.multiply(new Matrix4().fromArray(mouthOf(item).at)),hand=joint('hand_r'),size=lips.getMaxScaleOnAxis()
      // Contact moves whole hands. Their fingers keep their place in them.
      let fix=null
      if(item===lead&&hand&&item.body){const p=leadJoints()?.('hand_r'),q=leadTurn('hand_r');if(p&&q)fix=hand.clone().multiply(new Matrix4().compose(new Vector3().fromArray(p),new Quaternion().fromArray(q).normalize(),new Vector3(1,1,1)).invert())}
      const at=name=>{
        if(item!==lead){const b=bonesOf(item).get(name);return b?new Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(inverse):null}
        const p=leadJoints()?.(name);return p?new Vector3().fromArray(p).applyMatrix4(fix??here):null
      }
      const played=item===lead?leadMotion():null,own=played?played.id:item.a.play
      const u=own!==smokeId?null:played?played.time/smokeLength%1:item.a.then?.length||item.a.take?null:phase(item.a,smokeLength)/smokeLength
      const state=smokeAt(clock2+3.7*n,settings.every,u),grip=state.hand>0?handPose(at,'r',size):null
      if(!grip)state.hand=0
      let c=smokers.get(item)
      if(!c){c=createCigarette();smokers.set(item,c);root.add(c.group)}
      c.update(dt,{pose:between(lipPose(lips),grip,state.hand),lips,state,settings})
    }
    return live.length
  }
  let clock2=0,stoodAt=null
  // The nearest mouth that is there for an object, and how it would sit in it.
  function feed(item){
    if(!item.asset?.field)return {problem:'This works with objects that have no skeleton.'}
    root.updateMatrixWorld(true);scene3()
    let best=null
    for(const one of all()){
      if(one===item||!limbed(one)||one.a.lips===false)continue
      const mouth=mouthOf(one),lips=mouth&&lipsOf(one,mouth);if(!lips)continue
      const d=tmp.setFromMatrixPosition(lips).distanceTo(item.group.position)
      if(!best||d<best.d)best={d,one,mouth,lips}
    }
    if(!best)return {problem:'No character here has a mouth that can open.'}
    const {a}=item,s=a.height/item.height,dots=item.asset.field.dots(),scale=new Vector3()
    for(let i=0;i<dots.length;i+=3){dots[i]*=s*a.sx;dots[i+1]*=s;dots[i+2]*=s*a.sz}
    best.lips.decompose(new Vector3(),new Quaternion(),scale)
    const fit=fitObject(best.mouth,dots,scale.x)
    if(!fit.at)return {problem:`Too big for this mouth. Its thinner end is ${(100*fit.least).toFixed(1)} cm thick and the mouth opens ${(100*fit.cap).toFixed(1)} cm. Make the object smaller.`}
    return {bite:{to:best.one.a.id,at:[...fit.at.toArray(),...fit.turn.toArray()].map(v=>+v.toFixed(5))}}
  }
  // One frame of contact, from the animated pose of everybody.
  function contact(dt,{held=new Set(),pulls=[],collide=true,sink=false}={}){
    for(const item of items)unbend(item)
    root.updateMatrixWorld(true);scene3()
    const list=[],props=[]
    for(const item of all()){
      const joint=item.a.visible&&!item.a.parent?reader(item):null
      const body=joint&&makeBody({a:item.a,hit:item.hit,joint,before:item.before,rooted:held.has(item)||item.a.locked||item.a.keys.length>0,facing:facing(item),shape:item.a.auto?shapeOf(item):null})
      item.before=body?.caps;item.body=body
      if(body)list.push(body)
      else item.hit=calm()
      const {a}=item,field=item.asset?.field
      if(!field||!a.visible||a.collide===false)continue
      const loose=a.pushable&&!a.bite&&!a.parent&&!a.locked&&!held.has(item)&&!a.keys.length
      const prop=makeProp({a,field,matrix:new Matrix4().multiplyMatrices(inverse,item.group.matrixWorld),fixed:!loose})
      prop.item=item
      if(loose)prop.body=makeThing(a)
      props.push(prop)
    }
    const faces=mouths(props,dt,held,collide),before0=new Matrix4().multiplyMatrices(inverse,lead.group.matrixWorld),before=before0.clone()
    const result=settleBodies(list,dt,{pulls,props,collide,sink})
    for(const item of held)item.hit.lean=[0,0],item.hit.leanRate=[0,0]
    for(const item of all())place(item)
    for(const item of items){if(item.body&&bentBy(item.hit)>1e-3)bend(item);if(item.asset.rigged)showMouth(item)}
    // What the lips hold goes where the head went.
    for(const item of items){
      const by=bitten(item,held),face=faces.get(by);if(!face)continue
      root.updateMatrixWorld(true)
      if(by===lead){
        const {x,y,z}=lead.body,shift=new Matrix4().makeTranslation(-x,-y,-z)
        carry(item,new Matrix4().multiplyMatrices(inverse,lead.group.matrixWorld).multiply(before.invert()).multiply(shift).multiply(lipsOf(lead,face.mouth,before0)))
      }else carry(item,lipsOf(by,face.mouth,null,true))
    }
    sway(dt,before0);stoodAt=before0.clone()
    return result
  }
  // Dents for the characters drawn here, once everything has its final place.
  function showPresses(){
    for(const item of items)if(item.press){
      writePresses(item.press,item.hit.presses,root.matrixWorld)
      item.press.softMove.value.forEach((v,i)=>item.soft?v.copy(item.soft.moves[i]).applyMatrix3(new Matrix3().setFromMatrix4(root.matrixWorld)):v.set(0,0,0))
    }
  }
  // What the open character needs to draw itself, in its own space.
  function leadYield(){
    const {hit,body}=lead,soft=body&&swaying(lead)?{weights:leadSoft().weights,moves:null}:null
    if(soft){
      root.updateMatrixWorld(true);scene3()
      const back=new Matrix3().setFromMatrix4(new Matrix4().multiplyMatrices(inverse,lead.group.matrixWorld).invert())
      soft.moves=lead.soft.moves.map(m=>m.clone().applyMatrix3(back))
    }
    if(!body||bentBy(hit)<1e-3&&!hit.presses.length)return {turns:[],presses:[],soft}
    root.updateMatrixWorld(true);scene3()
    // The body was solved where it stood before the contact moved its feet.
    const space=place3.multiplyMatrices(inverse,lead.group.matrixWorld).clone(),into=space.clone().invert()
    const R=new Quaternion().setFromRotationMatrix(space),Ri=R.clone().invert(),local=p=>p.clone().applyMatrix4(into)
    const turned=q=>Ri.clone().multiply(q).multiply(R)
    const joints=leadJoints(),from=name=>new Vector3().fromArray(joints(name))
    // Solve forward again in its own space, so the feet stay where they are.
    const places=new Map(),turns=[]
    for(const n of body.nodes){
      const p=body.nodes[n.p],at=from(n.name)
      const A=turned(n.A),to=p?at.clone().sub(places.get(p).from).applyQuaternion(places.get(p).A).add(places.get(p).to):at.clone().add(hit.shift.clone().applyMatrix3(new Matrix3().setFromMatrix4(into)))
      places.set(n,{A,from:at,to});turns.push({name:n.name,A,from:at,to})
    }
    for(const [name,o] of fingerTurns(hit,(n,out)=>{const p=joints(n);return p&&out.fromArray(p).applyMatrix4(space)})){
      const parts=name.match(/^(\w+)_0(\d)_(.)$/),up=turns.find(t=>t.name===(+parts[2]>1?`${parts[1]}_0${parts[2]-1}_${parts[3]}`:'hand_'+parts[3]))
      const at=from(name)
      turns.push({name,A:up.A.clone().multiply(turned(o)),from:at,to:at.clone().sub(up.from).applyQuaternion(up.A).add(up.to)})
    }
    const scale=space.getMaxScaleOnAxis()
    return {turns,soft,presses:hit.presses.map(p=>({...p,a:local(p.a),b:local(p.b),n:p.n.clone().applyQuaternion(Ri),r:p.r/scale,depth:p.depth/scale}))}
  }
  // Copy a gizmo or reparenting result from the group back into the record.
  function read(item){
    const {a,group}=item,[lift,turn]=motionOffset(a,clock)
    a.x=clamp(group.position.x,-10000,10000)
    a.y=clamp(group.position.y-lift,-10000,10000)
    a.z=clamp(group.position.z,-10000,10000)
    a.pitch=deg(group.rotation.x);a.yaw=deg(group.rotation.y-turn);a.roll=deg(group.rotation.z)
    const y=Math.max(1e-4,Math.abs(group.scale.y))
    a.height=clamp(y*item.height,.001,1000)
    a.sx=clamp(Math.abs(group.scale.x)/y,.0001,10000)
    a.sz=clamp(Math.abs(group.scale.z)/y,.0001,10000)
    a.vx=a.vy=a.vz=0
  }
  function showParts(item){
    item.node?.traverse(o=>{if(o.isMesh)o.visible=!item.a.hidden.includes(o.name)})
  }
  function relink(){
    for(const item of all())(find(item.a.parent)?.group??root).add(item.group)
  }
  function setParent(item,parent){
    for(let up=parent;up;up=find(up.a.parent))if(up===item)throw Error('An object cannot be its own parent.')
    for(const i of all()){i.hit=calm();place(i)}
    root.updateMatrixWorld(true)
    ;(parent?.group??root).attach(item.group)
    item.a.parent=parent?.a.id??null
    read(item)
  }
  function add(a){
    const asset=assets[a.asset]
    if(a.clip>=asset.source.animations.length)throw Error('Unknown animation.')
    const node=clone(asset.source.scene)
    const group=frame(),offset=new Group()
    offset.add(node);group.add(offset)
    offset.position.copy(asset.origin)
    const materials=new Map(),press=pressUniforms()
    function own(m){if(!materials.has(m))materials.set(m,yieldingMaterial(m.clone(),press));return materials.get(m)}
    node.traverse(o=>{
      if(o.isCamera||o.isLight)o.visible=false
      if(o.material)o.material=Array.isArray(o.material)?o.material.map(own):own(o.material)
      // Bind-pose bounds would cull a character whose clip moves it away.
      if(o.isSkinnedMesh)o.frustumCulled=false
    })
    const item={a,asset,group,node,mixer:new AnimationMixer(node),clip:-1,motion:null,hit:calm(),press,materials,height:asset.height}
    items.push(item);relink();showParts(item);pose(item)
    return item
  }
  async function load(bytes,centered=true){
    const source=await readLocalGLBAsset(bytes)
    const box=new Box3().setFromObject(source.scene),tall=box.max.y-box.min.y
    if(!(tall>0)||![...box.min,...box.max].every(Number.isFinite)){
      release(source);throw Error('The GLB needs a visible mesh with finite bounds.')
    }
    const origin=box.min.clone().add(box.max).multiplyScalar(-.5)
    origin.y=-box.min.y
    // Native characters keep the studio's own origin between their feet.
    // Soles below the floor lift the character, as they do in the editor.
    let height=tall
    if(!centered){
      origin.set(0,Math.max(0,-box.min.y),0)
      source.scene.traverse(o=>{const h=o.userData.humanoitRest?.height;if(h>.1&&h<10)height=h})
    }
    let rigged=false,field=null
    source.scene.traverse(o=>{rigged||=!!o.isSkinnedMesh})
    let mouth=null,head=null
    source.scene.updateMatrixWorld(true)
    source.scene.traverse(o=>{const m=o.userData.humanoitMouth;if(validMouth(m))mouth=m;if(o.isBone&&o.name==='head')head??=o})
    if(mouth&&head)source.scene.traverse(o=>{
      if(!o.isMesh||!(mouthShapes[0] in (o.morphTargetDictionary??{})))return
      const lips=o.matrixWorld.clone().invert().multiply(head.matrixWorld).multiply(new Matrix4().fromArray(mouth.at))
      o.geometry.setAttribute('mouthDepth',new BufferAttribute(mouthDepth(o.geometry.attributes.position.array,lips),1))
    })
    box.translate(origin)
    if(!rigged)try{field=buildField(trianglesOf(source.scene,origin))}catch(e){console.warn('Collision shape',e)}
    // Weights arrive as one attribute. Two halves read as zero where there are none.
    let soft=null
    source.scene.traverse(o=>{
      if(validSoft(o.userData.humanoitSoft))soft=o.userData.humanoitSoft
      const w=o.isMesh&&o.geometry.getAttribute('_soft')
      if(!w||w.itemSize!==4)return
      const bust=new Float32Array(2*w.count),seat=new Float32Array(2*w.count)
      for(let i=0;i<w.count;i++){bust[2*i]=w.getX(i);bust[2*i+1]=w.getY(i);seat[2*i]=w.getZ(i);seat[2*i+1]=w.getW(i)}
      o.geometry.setAttribute('softBust',new BufferAttribute(bust,2));o.geometry.setAttribute('softSeat',new BufferAttribute(seat,2));o.geometry.deleteAttribute('_soft')
    })
    return assets.push({source,bytes,origin,height,box,rigged,field,soft})-1
  }
  function shelve(item){
    if(item===lead)return
    // Children survive their parent and keep their place in the world.
    for(const child of all())if(child.a.parent===item.a.id)setParent(child,find(item.a.parent))
    item.group.removeFromParent();items.splice(items.indexOf(item),1);shelf.add(item)
  }
  function destroy(item){
    shelf.delete(item)
    item.mixer.stopAllAction();item.mixer.uncacheRoot(item.node)
    item.node.traverse(o=>o.skeleton?.dispose())
    for(const material of item.materials.values())material.dispose()
    const known=[...items,...shelf]
    if(known.some(i=>i.asset===item.asset))return
    const id=assets.indexOf(item.asset)
    release(item.asset.source);assets.splice(id,1)
    for(const i of known)i.a.asset=assets.indexOf(i.asset)
  }
  function remove(item){shelve(item);destroy(item)}
  function dispose(){
    for(const c of smokers.values())c.dispose()
    smokers.clear()
    while(items.length)remove(items.at(-1))
    for(const item of [...shelf])destroy(item)
    for(const asset of assets)release(asset.source)
    assets.length=0;root.removeFromParent()
  }
  const copy=a=>({...structuredClone(a),asset:a.asset})
  return {lead,all,find,root,items,assets,takes,
    // An edited performance must be solved again for everyone who plays it.
    setTake(id,entry){
      if(entry)takes.set(id,entry);else takes.delete(id)
      for(const item of all()){
        if(item.a.take!==id)continue
        if(!entry)item.a.take=null
        if(item!==lead){item.clip=undefined;pose(item)}
      }
    },
    pose,read,setParent,showParts,add,load,shelve,remove,dispose,relink,
    async import(bytes,name){
      const id=await load(bytes),asset=assets[id]
      const n=items.length+1
      const a=actor(name.replace(/\.glb$/i,'').slice(0,100)||'Model',id,Math.ceil(n/2)*(n%2?1:-1))
      const h=asset.height
      // Files in centimetres arrive hundreds of metres tall. Keep plausible sizes.
      if(asset.rigged){if(h>=.25&&h<=5)a.height=h}
      else{
        a.kind='prop'
        a.height=h>.001&&h<=50?h:1
        const size=asset.box.max.clone().sub(asset.box.min)
        a.girth=clamp(Math.max(size.x,size.z)/2/h,.0001,10000)
        // Small things roll away, furniture stays where it is put.
        if(asset.field)a.pushable=autoProp(a,asset.field).mass<15
      }
      return add(a)
    },
    duplicate({a}){
      return add({...copy(a),id:actor().id,keys:a.keys.map(k=>({...k,x:k.x+.85})),
        name:a.name.slice(0,92)+' copy',locked:false,bite:null,x:a.x+.85})
    },
    // Changing the studio body must not change the lead's scale in the scene.
    setNatural(height){
      if(!(height>0)||Math.abs(height-lead.height)<1e-5)return
      lead.a.height*=height/lead.height;lead.height=height;pose(lead)
    },
    snapshot(){return {items:[...items],data:new Map(all().map(i=>[i,copy(i.a)]))}},
    apply({items:list,data}){
      for(const item of [...items])if(!list.includes(item)){
        item.group.removeFromParent();items.splice(items.indexOf(item),1);shelf.add(item)
      }
      items.splice(0,items.length,...list)
      for(const item of list)shelf.delete(item)
      for(const [item,a] of data){
        const {asset}=item.a
        Object.assign(item.a,copy(a),{asset})
      }
      relink()
      for(const item of all()){showParts(item);pose(item)}
    },
    // Release deleted items that no remaining undo step refers to.
    sweep(steps){
      const kept=new Set(steps.flatMap(s=>s.items))
      for(const item of [...shelf])if(!kept.has(item))destroy(item)
    },
    phase,
    // Limb colliders for display, in scene space.
    shapes(){
      root.updateMatrixWorld(true);scene3()
      return new Map(all().map(item=>{
        if(!item.a.visible||!item.a.collide||item.a.parent)return [item,null]
        const joint=reader(item),body=item.body??(joint&&makeBody({a:item.a,hit:calm(),joint,facing:facing(item),shape:item.a.auto?shapeOf(item):null}))
        return [item,body?.caps]
      }))
    },
    contact,leadYield,feed,smoke,smokers,canSmoke,smokeOf,
showPresses,
    // The joints as they are now, to keep them there.
    hipsOf:item=>item.body?hipsOf(item.body):item.a.hips,
    poseOf:item=>item.body?poseOf(item.body):item.a.pose,
    rangeOf(item,name){
      root.updateMatrixWorld(true);scene3()
      const joint=item.body?null:reader(item)
      return rangeOf(item.body??(joint&&makeBody({a:item.a,hit:calm(),joint,facing:facing(item)})),name)
    },
    get posed(){return all().some(i=>i.a.pose||i.a.hips||i.hit.shift.lengthSq()>1e-8||i.a.bite||i.hit.mouth.open>0||i.hit.mouth.moving)},
    // A kept pose that is not on screen yet.
    get waiting(){return items.some(i=>i.a.bite&&!i.inMouth)||all().some(i=>(i.a.pose||i.a.hips&&!i.hit.shift.lengthSq())&&!i.hit.joints.size&&limbed(i))},
    set upright(v){upright=v},
    // Forget the last positions, so a jump in time is not taken for a blow.
    rest(){for(const item of all()){item.body=item.before=item.inMouth=item.soft=null;item.hit=calm();if(item.mixer)unbend(item);item.a.vx=item.a.vy=item.a.vz=0}},
    get swaying(){return swaying(lead)},
    get settled(){return all().every(i=>still(i.hit)&&!(i.soft?.speed>.004)&&Math.hypot(i.a.vx,i.a.vz)<.02)},
    get shelved(){return shelf.size},
    get time(){return clock},
    seek(t){clock=t;for(const item of all()){sample(item.a,t);pose(item)}},
    tick(physics,{held=new Set(),paused=false}={}){
      if(!paused){
        clock+=step
        for(const item of all())sample(item.a,clock)
      }
      // Children follow their parent. Keyed actors push others but hold their path.
      if(physics)simulate(all().filter(i=>!i.a.parent).map(i=>i.a.keys.length||i.a.bite||held.has(i)?{...i.a,locked:true}:i.a),step,{gravity:!paused,bodies:new Set(all().filter(limbed).map(i=>i.a.id)),shaped:new Set(items.filter(i=>i.asset.field).map(i=>i.a.id))})
    },
    save(projects=new Map()){
      const list=[...projects.values()],keys=[...projects.keys()]
      // Deleted entities stay in memory for undo but never enter the file.
      const used=[...new Set(items.map(i=>i.asset))]
      const row=item=>({...item.a,asset:item===lead?-1:used.indexOf(item.asset),project:keys.indexOf(item)})
      const played=[...takes].filter(([id])=>all().some(i=>i.a.take===id)).map(([id,{label,take}])=>({id,label,bytes:new TextEncoder().encode(writeTake(take))}))
      return packScene(items.map(row),used.map(a=>a.bytes),clock,row(lead),list,played)
    },
    async restore(bytes){
      if(items.length||assets.length)throw Error('Load into an empty cast.')
      const data=unpackScene(bytes)
      try{
        for(const [i,bytes] of data.assets.entries()){
          await load(bytes,data.actors.find(a=>a.asset===i)?.kind!=='native')
        }
        clock=data.time
        for(const {id,label,bytes} of data.takes)takes.set(id,{label,take:readTake(bytes)})
        if(data.creator){lead.a=data.creator;pose(lead)}
        for(const a of data.actors)add(a)
        relink()
      }catch(e){dispose();throw e}
      return {projects:data.projects,creatorProject:data.creatorProject,actorProjects:data.actorProjects}
    }}
}
