import {Box3,Points,PointsMaterial,BoxGeometry,BufferAttribute,BufferGeometry,CylinderGeometry,EdgesGeometry,Group,LineBasicMaterial,LineSegments,Matrix4,Mesh,MeshBasicMaterial,Object3D,Plane,Quaternion,Raycaster,SkeletonHelper,Vector2,Vector3} from 'three'
import {TransformControls} from 'three/addons/controls/TransformControls.js'
import {resetPoint} from '../reset.js'
import {project} from '../models.js'
import {bodyPreset} from '../studio-presets.js'
import {openPreset} from '../runtime.js'
import {bundle,readProject} from '../storage.js'
import {download,readFile,slug} from '../ui.js'
import {captureCharacter,lipsOfModel} from './native.js'
import {facePlayer} from '../../motion/face-player.js'
import {openMouth} from '../../head/mouth.js'
import {normals} from '../../math/mesh.js'
import {entityProperties} from './properties.js'
import {cast} from './runtime.js'
import {liveMotion} from './live.js'
import {locate} from '../workspaces.js'
import {performanceClip} from '../mocap/characters.js'
import {soundPlayer} from '../mocap/sound.js'
import {actor,radius,step} from './simulation.js'
import {bentBy,holdParts,readHold,still} from './contact.js'
import {yieldingFigure} from './press.js'
import {measureBody} from './measure.js'
import {mouthKeys} from './mouth.js'
import {sequenceClip} from '../../motion/sequence.js'
import {softOf} from './softness.js'
import {defaults as smokeDefaults} from '../../motion/smoking.js'

export const entityKey=item=>'entity:'+item.a.id
const accent=0x54f7d9

// Owns the scene for the whole editor session. Workspaces change what can be
// edited; they never create, detach or reset the scene.
//
// The character tools solve their figure at the origin. In the Scene workspace
// the figure moves to its place in the scene. In every other workspace it stays
// at the origin and the scene is laid out around it, so sculpting, overlays,
// hair and Play keep their coordinates while all characters stay visible.
export function sceneController(ctx){
  // Library motions by id. A clip that has to load first joins in when it arrives.
  const loaded=new Map()
  function motionClip(id){
    if(!loaded.has(id)){
      loaded.set(id,ctx.motion?.libraryClip(id)??null)
      if(!loaded.get(id))ctx.motion?.loadLibrary(id).then(clip=>{
        loaded.set(id,clip)
        for(const item of scene.all())scene.pose(item)
        if(world&&!raf)perform()
        refresh()
      }).catch(()=>{})
    }
    return loaded.get(id)
  }
  // What a character plays: one motion, or several with a smooth change between.
  const sequences=new Map()
  function motionOf(a){
    if(!a.play||!a.then.length)return a.play?motionClip(a.play):null
    const first=motionClip(a.play),rest=a.then.map(s=>motionClip(s.play)),key=JSON.stringify([a.play,a.then])
    if(!first||rest.some(c=>!c))return first
    const old=sequences.get(a.id);if(old?.key===key)return old.clip
    const clip=sequenceClip([{clip:first,at:0,blend:Math.min(.4,a.then.at(-1).blend)},...a.then.map((s,i)=>({clip:rest[i],at:s.at,blend:s.blend}))])
    sequences.set(a.id,{key,clip});return clip
  }
  const motionLength=item=>{const {a}=item,take=scene.takes.get(a.take)?.take;return take?.length??motionOf(a)?.length??0}
  // The open character. Its player asks for the solved body right after posing
  // and before drawing, so what is seen is never a frame behind.
  let target=null,pending=null,figure=null,shaped=false
  function yieldFrame(frame){
    target={joints:Float32Array.from(frame.joints),rotations:frame.rotations&&Float32Array.from(frame.rotations)}
    if(pending)solveBodies()
    if(!physics&&!scene.posed)return frame
    if(figure?.body!==ctx.runtime.root)figure={body:ctx.runtime.root,apply:yieldingFigure(ctx.runtime.root)}
    const {turns,presses,soft}=scene.leadYield()
    return figure.apply(frame,turns,presses,soft)
  }
  // How the hand tool works. Kept in this browser.
  const hand={keep:true,strength:.6,smooth:.35,follow:.2}
  try{for(const [k,v] of Object.entries(JSON.parse(localStorage.getItem('humanoit.hand')||'{}')))if(typeof v===typeof hand[k])hand[k]=v}catch{}
  // The limb follows the pointer, evened out.
  function steady(dt){
    pull.goal.lerp(pull.aim,1-Math.exp(-dt/(.004+.3*hand.smooth**2)))
    pull.strength=.15+1.1*hand.strength;pull.follow=hand.follow
    return pull
  }
  let touching=[]
  function solveBodies(){
    const {dt,hands}=pending;pending=null
    const result=scene.contact(dt,{held:hands,pulls:pull?[steady(dt)]:[],collide:physics,sink:!raf})
    touching=result.touching
    for(const {id,side} of result.slipped){
      const item=scene.find(id),key=side==='l'?'holdLeft':'holdRight'
      if(!item?.a[key])continue
      item.a[key]=null;ctx.notify(nameOf(item)+' lost the grip.');ctx.inspector.refresh()
    }
  }
  // Everyone is posed. Solve, and draw the open character with the result.
  function contact(dt,hands,draw=()=>{}){
    pending={dt,hands};draw()
    const playing=world&&ctx.motion.performing
    // Its picture did not change on its own, so ask for it again.
    if(playing&&pending)ctx.motion.redraw()
    if(pending)solveBodies()
    if(world&&!playing)standing()
    scene.showPresses()
  }
  // A character without a motion is drawn from its edited pose.
  // A full outfit is slow to fit exactly. While he settles it follows with its quick
  // fit, and gets the exact one when everything is at rest.
  let exact=true,slowFit=false
  function standing(){
    const {hit}=scene.lead,on=bentBy(hit)>1e-3||hit.presses.length>0||!!leadMouth()||scene.swaying
    if(!on&&!shaped||ctx.motion.active)return
    shaped=on
    const frame=on?yieldFrame(speaking(ctx.model)):ctx.model
    drawn=null
    const began=performance.now(),quick=slowFit&&!exact?{playPreview:true,playFastCloth:true}:null
    stage.update(on?{...frame,...quick,hairPlayback:true}:ctx.dynamics.update(ctx.model,0,true),ctx.s.look,false)
    if(on&&!quick&&performance.now()-began>120)slowFit=true
    drawn=stage.model
  }
  function straighten(){
    pull=null;scene.rest()
    if(shaped&&stage&&!ctx.motion.active&&ctx.model){shaped=false;stage.update(ctx.dynamics.update(ctx.model,0,true),ctx.s.look,false)}
  }
  // The mouth of the open character while something is in it.
  const leadMouth=()=>{const m=scene.lead.hit.mouth;return mouthKeys.some(k=>m[k]>.002)?m:null}
  let face=null,lips=null
  function speaking(model){
    const wide=leadMouth();if(!wide)return model
    if(face?.of!==model)face={of:model,play:facePlayer(ctx.runtime.root,model,ctx.s.head,false),raw:new Float32Array(263)}
    if(!face.play)return model
    const frame={...model,...face.play(openMouth(ctx.runtime.root.head.rawControls,model.head.raw,wide,face.raw))}
    frame.normals=normals(frame.positions,ctx.runtime.root.triangles,face.shades??=new Float32Array(frame.positions.length))
    return frame
  }
  function leadLips(){
    if(!ctx.model?.head)return null
    if(lips?.of!==ctx.model){
      let found=null
      try{found=lipsOfModel(ctx,ctx.model)?.lips??null}catch(e){console.warn(e)}
      lips={of:ctx.model,found}
    }
    return lips.found
  }
  let soft=null
  function leadSoft(){
    if(soft?.of!==ctx.model){
      let found=null
      try{found=ctx.model?.rest&&softOf(ctx.body,ctx.model.rest,ctx.s.detail)}catch(e){console.warn('Soft regions',e)}
      soft={of:ctx.model,found}
    }
    return soft.found
  }
  // What is on screen. The motion hands over its solved body only when the scene
  // takes part, otherwise the picture's own frame is the pose.
  const posed=()=>!ctx.motion?.active?ctx.model:ctx.motion.yields&&target?.rotations?target:stage?.model?.joints&&stage.model.rotations?stage.model:ctx.model
  function leadTurn(name){
    const m=posed(),i=joints.get(name)
    return i===undefined||!m?.rotations?null:Array.from(m.rotations.slice(4*i,4*i+4))
  }
  let pull=null,measured=null,drawn=null
  // The body of the open character as it was made, without a motion.
  function leadShape(){
    const m=ctx.model,body=ctx.body
    if(!m?.positions||!m.joints||!body?.jointNames||!body.triangles)return null
    if(measured?.of!==m){
      let shape=null
      try{shape=measureBody(m.positions,body.triangles,(name,to)=>{const i=body.jointNames.indexOf(name);return i<0?null:to.fromArray(m.joints,3*i)})}catch(e){console.warn(e)}
      measured={of:m,shape}
    }
    return measured.shape
  }
  const joints=new Map()
  function leadJoints(){
    const m=posed(),names=ctx.body?.jointNames
    if(!m?.joints||!names)return null
    if(joints.names!==names){joints.clear();joints.names=names;names.forEach((n,i)=>joints.set(n,i))}
    return name=>{const i=joints.get(name);return i===undefined?null:[m.joints[3*i],m.joints[3*i+1],m.joints[3*i+2]]}
  }
  const newCast=()=>cast({solve:(item,clip)=>liveMotion(item,clip,ctx.runtime.root),library:motionOf,leadJoints,leadShape,leadTurn,leadMouth:leadLips,leadSoft,leadSmoke:()=>ctx.s?.look.smoke??null,
    // In the Scene everyone plays from the scene's own record.
    leadMotion:()=>world?null:ctx.motion?.active?{id:ctx.motion.id,time:ctx.motion.time}:{id:null,time:0}})
  let scene=newCast(),stage=null,canvas=null,world=false,busy=false
  let mode='translate',space='world',snap=false,physics=true,guides=false,around=true
  let raf=0,previous=0,carry=0,dirty=false
  const selected=new Set()            // entity ids, last one is primary
  const listeners=new Set()
  const joining=new Map()             // session -> record for a new scene character
  const overlays=new Group()
  overlays.name='Scene overlays'
  const primary=()=>scene.find([...selected].at(-1))
  const chosen=()=>[...selected].map(scene.find).filter(Boolean)
  const nameOf=item=>item===scene.lead?ctx.s?.name||'Character':item.a.name
  const changed=()=>{for(const fn of listeners)fn()}

  // ---- layout, called by the stage before every draw
  const lead=new Matrix4(),identity=new Matrix4()
  function layout({nodes,floor,others,still}){
    const {root}=scene
    // An edit drew the plain body again. Bring its kept pose back.
    if(world&&shaped&&!still&&!ctx.motion?.active&&drawn&&stage.model!==drawn){drawn=null;settle()}
    if(!ctx.motion?.active&&!shaped)scene.setNatural(stage?.figure.geometry.boundingBox?.max.y)
    root.matrixAutoUpdate=false
    root.matrix.identity()
    root.updateMatrixWorld(true)
    lead.copy(scene.lead.group.matrixWorld)
    for(const node of nodes){
      if(world&&(others||still))lead.decompose(node.position,node.quaternion,node.scale)
      else identity.decompose(node.position,node.quaternion,node.scale)
      node.visible=!(world&&others&&!scene.lead.a.visible)
    }
    // The contact shadow is solved under the character's own feet.
    if(floor){
      const {a}=scene.lead,on=world&&(others||still)
      floor.position.x=on?lead.elements[12]:0;floor.position.z=on?lead.elements[14]:0
      floor.rotation.z=on?a.yaw*Math.PI/180:0
    }
    root.visible=others&&(world||around)
    overlays.visible=root.visible&&!still
    if(!world)root.matrix.copy(lead).invert()
    root.updateMatrixWorld(true)
    smoulder()
    if(overlays.visible)drawOverlays()
  }
  // Smoke moves by itself, so a smoker keeps the picture going while nothing else
  // does. It is drawn at half rate then, to leave the computer some rest.
  let smokedAt=0,ember=0
  function smoulder(){
    if(!scene.root.visible||ctx.loading)return
    const now=performance.now(),dt=Math.min(.1,(now-smokedAt)/1000);smokedAt=now
    if(!scene.smoke(dt)||ember)return
    const next=()=>{
      ember=requestAnimationFrame(at=>{
        if(!stage||!scene.smokers.size){ember=0;return}
        if(ctx.loading||at-smokedAt<30)return next()
        ember=0;stage.render()
      })
    }
    next()
  }
  // The open character keeps its cigarette in its project, the others in the scene.
  const smokeOf=item=>(item===scene.lead?ctx.s.look.smoke:item.a.smoke)??null
  function setSmoke(item,change,phase='commit'){
    const next=change&&{...smokeDefaults,...smokeOf(item),...change}
    if(item===scene.lead)ctx.edit(s=>{if(next)s.look.smoke=next;else delete s.look.smoke},phase,{scene:false})
    else if(phase==='drag')tweak(()=>{item.a.smoke=next})
    else{if(before){item.a.smoke=next;tweaked()}else edit(()=>{item.a.smoke=next})}
    stage?.render();ctx.inspector.refresh();changed()
  }
  const moved=()=>{scene.root.updateMatrixWorld(true);return !scene.lead.group.matrixWorld.equals(identity)}
  // Carry the camera across so the character does not jump between workspaces.
  function carryView(into,view){
    const m=new Matrix4().copy(leadWorld());if(!into)m.invert()
    const move=p=>new Vector3().fromArray(p).applyMatrix4(m).toArray()
    return {...view,position:move(view.position),target:move(view.target)}
  }
  function leadWorld(){
    const keep=scene.root.matrix.clone()
    scene.root.matrix.identity();scene.root.updateMatrixWorld(true)
    const out=scene.lead.group.matrixWorld.clone()
    scene.root.matrix.copy(keep);scene.root.updateMatrixWorld(true)
    return out
  }
  function setWorld(next){
    if(world===next)return
    straighten();world=next;scene.upright=!next
    if(!next)pause()
    if(stage&&!leadWorld().equals(identity)){
      const to=carryView(next,{position:stage.camera.position.toArray(),target:stage.orbit.target.toArray()})
      stage.camera.position.fromArray(to.position);stage.orbit.target.fromArray(to.target)
      stage.orbit.update()
    }
    syncGizmo();toolbar?.sync();stage?.render()
  }

  // ---- selection overlays
  const wire=new MeshBasicMaterial({color:accent,wireframe:true,depthTest:false,transparent:true,opacity:.38})
  const cylinder=new CylinderGeometry(1,1,1,16)
  const cube=new EdgesGeometry(new BoxGeometry(1,1,1))
  const edge=new LineBasicMaterial({color:accent,depthTest:false,transparent:true,opacity:.75})
  const boneLine=new LineBasicMaterial({color:0xffd166,depthTest:false,transparent:true})
  const boxes=new Group(),bodies=new Group(),skeletons=new Map(),size=new Vector3(),middle=new Vector3(),local=new Matrix4(),tilt=new Quaternion(),up=new Vector3(0,1,0)
  const shells=new Map(),dot=new PointsMaterial({color:accent,size:2.5,sizeAttenuation:false,depthTest:false,transparent:true,opacity:.6})
  overlays.add(boxes,bodies)
  function naturalBox(item){
    return item===scene.lead?stage.figure.geometry.boundingBox:item.asset.box
  }
  const matrixOf=item=>item===scene.lead&&!world?identity:item.group.matrixWorld
  function pool(group,n,make){
    while(group.children.length>n)group.children.at(-1).removeFromParent()
    while(group.children.length<n){const o=make();o.matrixAutoUpdate=false;o.renderOrder=999;o.raycast=()=>{};group.add(o)}
  }
  function drawOverlays(){
    const picks=world?chosen().filter(i=>i.a.visible):[]
    pool(boxes,picks.length,()=>new LineSegments(cube,edge))
    picks.forEach((item,i)=>{
      const box=naturalBox(item);if(!box)return
      box.getSize(size);box.getCenter(middle)
      boxes.children[i].matrix.copy(matrixOf(item)).multiply(local.makeTranslation(middle)).scale(size)
      boxes.children[i].updateMatrixWorld(true)
    })
    // Objects show the surface that bodies touch.
    for(const [item,points] of shells)if(!guides||!scene.items.includes(item)||!item.a.visible||!item.a.collide){points.removeFromParent();points.geometry.dispose();shells.delete(item)}
    if(guides)for(const item of scene.items)if(item.asset.field&&item.a.visible&&item.a.collide){
      let points=shells.get(item)
      if(!points){
        points=new Points(new BufferGeometry().setAttribute('position',new BufferAttribute(item.asset.field.dots(),3)),dot)
        points.matrixAutoUpdate=false;points.frustumCulled=false;points.renderOrder=999;points.raycast=()=>{};shells.set(item,points);overlays.add(points)
      }
      points.matrix.copy(matrixOf(item));points.updateMatrixWorld(true)
    }
    // A character shows its limb colliders, any other model one upright cylinder.
    const solid=[]
    if(guides)for(const [{a,asset},shape] of scene.shapes()){
      if(asset?.field)continue
      if(shape?.length)for(const p of shape)solid.push([p.a,p.b,p.r])
      else if(a.visible&&a.collide&&!a.parent)solid.push([new Vector3(a.x,a.y,a.z),new Vector3(a.x,a.y+a.height,a.z),radius(a)])
    }
    pool(bodies,solid.length,()=>new Mesh(cylinder,wire))
    solid.forEach(([from,to,r],i)=>{
      const m=bodies.children[i].matrix
      middle.subVectors(to,from);const length=Math.max(1e-4,middle.length())
      tilt.setFromUnitVectors(up,middle.divideScalar(length))
      m.copy(scene.root.matrixWorld).multiply(local.compose(middle.addVectors(from,to).multiplyScalar(.5),tilt,size.set(r,length,r)))
      bodies.children[i].updateMatrixWorld(true)
    })
    for(const [item,helper] of skeletons)if(!scene.all().includes(item)||!item.a.skeleton){
      helper.removeFromParent();helper.geometry.dispose();if(item!==scene.lead)helper.material.dispose();skeletons.delete(item)
    }
    for(const item of scene.all())if(item.a.skeleton){
      let helper=skeletons.get(item)
      if(!helper){
        if(item===scene.lead)helper=new LineSegments(new BufferGeometry(),boneLine)
        else{
          if(!item.asset.rigged)continue
          helper=new SkeletonHelper(item.node);helper.material.depthTest=false
        }
        helper.frustumCulled=false;helper.renderOrder=998;helper.raycast=()=>{};helper.matrixAutoUpdate=false
        skeletons.set(item,helper);overlays.add(helper)
      }
      helper.visible=item.a.visible
      if(item===scene.lead)leadBones(helper)
    }
  }
  function leadBones(helper){
    const m=ctx.motion?.model??stage.model,{parents}=ctx.body
    if(!m?.joints||!parents)return
    const at=[];for(let i=0;i<parents.length;i++)if(parents[i]>=0)at.push(i,parents[i])
    let p=helper.geometry.attributes.position
    if(p?.count!==at.length){p=new BufferAttribute(new Float32Array(at.length*3),3);helper.geometry.setAttribute('position',p)}
    at.forEach((j,i)=>p.setXYZ(i,m.joints[3*j],m.joints[3*j+1],m.joints[3*j+2]))
    p.needsUpdate=true
    helper.matrix.copy(matrixOf(scene.lead));helper.updateMatrixWorld(true)
  }

  // ---- history. Scene steps share the editor's undo stack.
  function record(before){
    dirty=true
    ctx.remember({cast:before,origin:ctx.origin})
    scene.sweep([...ctx.undo,...ctx.redo].map(e=>e.cast).filter(Boolean))
    ctx.dom?.update()
  }
  function edit(write){
    const before=scene.snapshot()
    write()
    // Typing a place takes an object out of a mouth.
    for(const {a} of scene.items){const b=before.data.get(scene.find(a.id));if(a.bite&&b?.bite&&['x','y','z','pitch','yaw','roll','parent'].some(k=>a[k]!==b[k]))a.bite=null}
    for(const item of scene.all())scene.pose(item)
    record(before);home=null
    if(world&&!raf)perform()
    syncGizmo();refresh();settle()
  }
  function applyStep(entry){
    pause();home=null;straighten()
    const now=scene.snapshot()
    scene.apply(entry.cast)
    if(world)perform()
    prune();syncGizmo();refresh()
    return {cast:now,origin:entry.origin}
  }

  // ---- selection. Entities, bones and face marks share the one inspector.
  function prune(){
    for(const id of selected)if(!scene.find(id))selected.delete(id)
    const key=ctx.inspector.selection?.key
    if(!key?.startsWith('entity:'))return
    if(!selected.size)ctx.inspector.select(null)
    else if(key!==entityKey(primary()))inspect()
  }
  let switching=false
  function inspect(){
    const item=primary();if(!item)return
    switching=true
    try{
      ctx.inspector.select({...entityProperties(ctx,api,item),release(){
        if(switching)return
        selected.clear();syncGizmo();changed();stage?.render()
      }},{reveal:true})
    }finally{switching=false}
  }
  function select(item,{toggle=false}={}){
    if(!item){
      selected.clear()
      if(ctx.inspector.selection?.key.startsWith('entity:'))ctx.inspector.select(null)
    }else{
      const {id}=item.a
      if(toggle&&selected.has(id)&&selected.size>1)selected.delete(id)
      else{if(!toggle)selected.clear();selected.delete(id);selected.add(id)}
      inspect()
    }
    syncGizmo();refresh()
  }

  // ---- gizmo. It moves a pivot, and the pivot moves every selected entity.
  let gizmo=null,helper=null,dragging=false,start=null,orbiting=true,down=null
  const pivot=new Object3D(),delta=new Matrix4(),inverse=new Matrix4()
  // A selected child already follows a selected parent.
  const movable=()=>chosen().filter(i=>{
    if(i.a.locked||!i.a.visible)return false
    for(let p=scene.find(i.a.parent);p;p=scene.find(p.a.parent))if(selected.has(p.a.id))return false
    return true
  })
  function syncGizmo(){
    if(!gizmo||dragging)return
    const list=world&&!['select','pull'].includes(mode)?movable():[]
    gizmo.camera=stage.camera
    if(!list.length){gizmo.detach();helper.visible=false;return}
    scene.root.matrix.identity();scene.root.updateMatrixWorld(true)
    const main=list.at(-1)
    main.group.matrixWorld.decompose(pivot.position,pivot.quaternion,pivot.scale)
    if(list.length>1){
      const box=new Vector3()
      for(const i of list)box.add(new Vector3().setFromMatrixPosition(i.group.matrixWorld))
      pivot.position.copy(box.divideScalar(list.length))
    }
    pivot.scale.set(1,1,1);pivot.updateMatrixWorld(true)
    helper.visible=true
    gizmo.setMode(mode);gizmo.setSpace(mode==='scale'?'local':space)
    gizmo.setTranslationSnap(snap?.1:null)
    gizmo.setRotationSnap(snap?Math.PI/12:null)
    gizmo.setScaleSnap(snap?.1:null)
    if(gizmo.object!==pivot)gizmo.attach(pivot)
  }
  function begin(){
    // Playback goes on while a character is moved or turned by hand. Paths,
    // turntables and scaling need a scene that holds still.
    if(mode==='scale'||movable().some(i=>i.a.keys.length||i.a.motion!=='none'))pause()
    pivot.updateMatrixWorld(true)
    start={before:scene.snapshot(),pivot:pivot.matrixWorld.clone().invert(),
      list:movable().map(item=>({item,world:item.group.matrixWorld.clone()}))}
    settle()
  }
  function drag(){
    if(!start)return
    if(mode==='scale'){
      // Characters and mixed selections keep their proportions. A single prop
      // may stretch along one axis.
      const {x,y,z}=pivot.scale
      if(start.list.length>1||start.list[0].item.a.kind!=='prop'){
        const s=Math.max(.01,[x,y,z].reduce((a,b)=>Math.abs(b-1)>Math.abs(a-1)?b:a))
        pivot.scale.set(s,s,s)
      }else pivot.scale.set(Math.max(.01,x),Math.max(.01,y),Math.max(.01,z))
    }
    pivot.updateMatrixWorld(true)
    delta.multiplyMatrices(pivot.matrixWorld,start.pivot)
    for(const {item,world:from} of start.list){
      const {group}=item
      inverse.copy(group.parent.matrixWorld).invert().multiply(delta).multiply(from)
        .decompose(group.position,group.quaternion,group.scale)
      scene.read(item);scene.pose(item)
    }
    ctx.inspector.refresh()
  }
  function end(){
    const done=start;start=null
    if(!done)return
    const same=[...done.before.data].every(([i,a])=>JSON.stringify(a)===JSON.stringify(i.a))
    if(!same){
      // Let go between the lips and it stays there. Drag it out to take it back.
      for(const {item} of done.list)if(item.asset?.field){
        const had=item.a.bite,now=item.inMouth
        item.a.bite=now?{to:now.to,at:now.at()}:null
        if(now&&had?.to!==now.to)ctx.notify('Held in the mouth. Drag it out to take it back.')
      }
      record(done.before);home=null;ranFrom=raf?scene.snapshot():null}
    syncGizmo();refresh()
  }
  function setTool(next){mode=next;syncGizmo();toolbar?.sync();stage?.render()}
  function setSpace(next){space=next;syncGizmo();toolbar?.sync();stage?.render()}
  function setSnap(next){snap=next;syncGizmo();toolbar?.sync()}

  // ---- picking
  const ray=new Raycaster(),point=new Vector2()
  const hit=e=>pick(e)?.item
  function pick(e){
    const rect=canvas.getBoundingClientRect()
    point.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2)
    ray.setFromCamera(point,stage.camera)
    let best=null
    for(const item of scene.all()){
      if(!item.a.visible)continue
      const meshes=[]
      ;(item===scene.lead?stage.figure.group:item.group).traverseVisible(o=>{
        // Strand and instanced shaders place their vertices on the GPU.
        const owner=item===scene.lead||nearest(o)===item
        if(owner&&o.isMesh&&!o.isInstancedMesh&&!o.geometry.isInstancedBufferGeometry&&o.geometry.attributes.position?.itemSize===3)meshes.push(o)
      })
      for(const mesh of meshes)if(mesh.isSkinnedMesh)mesh.computeBoundingSphere()
      const found=ray.intersectObjects(meshes,false)[0]
      if(found&&(!best||found.distance<best.distance))best={item,distance:found.distance,point:found.point}
    }
    return best
  }
  function nearest(o){
    for(;o;o=o.parent){const item=scene.items.find(i=>i.group===o);if(item)return item}
  }
  // ---- pull a limb with the mouse
  const goal=new Vector3(),facing=new Vector3(),grabbed=new Vector3(),plane=new Plane()
  function takeLimb(e){
    const found=pick(e);if(!found)return false
    const {item}=found,shape=scene.shapes().get(item)
    if(!shape?.length){ctx.notify('This object has no joints to pull.');return false}
    const at=found.point.clone().applyMatrix4(new Matrix4().copy(scene.root.matrixWorld).invert()),seg=new Vector3(),near=new Vector3()
    let best=null
    for(const c of shape){
      seg.subVectors(c.b,c.a)
      const t=Math.max(0,Math.min(1,near.subVectors(at,c.a).dot(seg)/Math.max(1e-9,seg.lengthSq()))),d=near.copy(c.a).addScaledVector(seg,t).distanceTo(at)-c.r
      if(!best||d<best.d)best={d,c,t}
    }
    // The seat, the top of a thigh and the lowest part of the belly are the hips.
    if(best.c.part==='thigh'&&best.t<.42||best.c.part==='belly'&&best.t<.45){const c=shape.find(c=>c.part==='hips');if(c)best={d:0,c,t:.5}}
    near.lerpVectors(best.c.a,best.c.b,best.t);grabbed.subVectors(at,near)
    plane.setFromNormalAndCoplanarPoint(stage.camera.getWorldDirection(facing),found.point)
    pull={id:item.a.id,part:best.c.part,side:best.c.side,t:best.t,goal:near.clone(),aim:near.clone()}
    const before=scene.snapshot(),from={x:e.clientX,y:e.clientY};let used=false
    orbiting=stage.orbit.enabled;stage.orbit.enabled=false
    canvas.setPointerCapture?.(e.pointerId)
    const follow=e=>{
      used||=Math.hypot(e.clientX-from.x,e.clientY-from.y)>3
      const rect=canvas.getBoundingClientRect()
      point.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);ray.setFromCamera(point,stage.camera)
      if(pull&&ray.ray.intersectPlane(plane,goal)){
        pull.aim.copy(goal).applyMatrix4(new Matrix4().copy(scene.root.matrixWorld).invert()).sub(grabbed)
        pull.aim.y=Math.max(.02,pull.aim.y)
      }
    }
    const release=()=>{
      canvas.removeEventListener('pointermove',follow);for(const n of ['pointerup','pointercancel','lostpointercapture'])canvas.removeEventListener(n,release)
      pull=null
      if(stage)stage.orbit.enabled=orbiting
      const kept=used&&hand.keep&&scene.find(item.a.id)===item
      if(kept){item.a.pose=scene.poseOf(item);item.a.hips=scene.hipsOf(item)}
      if(kept||!raf&&[...before.data].some(([{a},b])=>Math.hypot(a.x-b.x,a.z-b.z)>.01)){record(before);refresh()}
    }
    canvas.addEventListener('pointermove',follow);for(const n of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(n,release)
    settle();return true
  }
  function pointerDown(e){
    if(world&&mode==='pull'&&e.button===0&&!e.altKey&&!ctx.loading&&takeLimb(e)){e.preventDefault();e.stopImmediatePropagation();return}
    down=world&&e.button===0&&!dragging&&!gizmo?.axis&&!ctx.loading?{x:e.clientX,y:e.clientY}:null
  }
  function pointerUp(e){
    const from=down;down=null
    if(!from||e.button!==0||dragging||Math.hypot(e.clientX-from.x,e.clientY-from.y)>5)return
    if(e.altKey)return
    const item=hit(e)
    if(item||!e.shiftKey)select(item??null,{toggle:e.shiftKey})
  }
  // The preview toolbar calls this before its own shortcuts.
  function shortcut(e){
    if(!world||ctx.loading||e.target.closest?.('input,textarea,select,[contenteditable]'))return false
    const k=e.key.toLowerCase(),tool={q:'select',g:'translate',r:'rotate',s:'scale',t:'pull'}[k]
    if(e.altKey||e.repeat)return false
    if(e.shiftKey){if(k==='d'&&selected.size){e.preventDefault();duplicate();return true}return false}
    if(tool)setTool(tool)
    else if(k==='f'&&selected.size)frame()
    else if(k==='h'&&selected.size)toggleVisible()
    else if((k==='delete'||k==='x')&&selected.size)remove()
    else if(k===' '&&!e.target.closest?.('button,summary,a'))play()
    else return false
    e.preventDefault()
    return true
  }

  // ---- commands
  function toggleVisible(list=chosen()){
    if(!list.length)return
    const on=!list.every(i=>i.a.visible)
    edit(()=>{for(const i of list)i.a.visible=on})
  }
  function rename(item,value){
    const name=value.trim().slice(0,100)
    if(!name||name===nameOf(item))return
    if(item===scene.lead)return ctx.edit(s=>{s.name=name},'commit',{scene:false})
    edit(()=>{item.a.name=name})
    if(item.parked)item.parked.state.name=name
    if(item.session?.parked)item.session.parked.state.name=name
    ctx.repaint()
  }
  function remove(list=chosen()){
    const own=list.filter(i=>i!==scene.lead&&!i.a.locked)
    if(!own.length)return ctx.notify(list.includes(scene.lead)?
      'This character is open in the editor. Edit another character first, then delete it.':'Unlock the selection before deleting it.')
    // Its project stays open in the project bar with every edit.
    edit(()=>{for(const i of own)scene.shelve(i)})
    prune();refresh()
  }
  async function guarded(label,fn,resume=true){
    if(busy||ctx.loading)return
    if(ctx.hairPreview)return ctx.notify('Apply or leave the hairstyle preview first.')
    const on=going()
    pause();busy=true
    try{return await ctx.task(label,fn)}
    finally{busy=false;refresh();if(resume)wake(on)}
  }
  function freshName(base){
    const used=new Set([...scene.all().map(nameOf),...ctx.files.projects().map(p=>p.name)])
    let name=base
    for(let i=2;used.has(name);i++)name=base.slice(0,90)+' '+i
    return name
  }
  function parkedCopy(state,name){
    const next=structuredClone(state)
    next.name=name
    delete next.hairHistoryId
    return {state:next,origin:resetPoint(next),modified:true,tab:'Body',sub:'Params',tabs:{},undo:[],redo:[],
      collection:'studio',prevCollection:'studio',query:''}
  }
  // A copy of a native character is its own editable project from the start.
  function duplicate(list=chosen()){
    if(!list.length)return
    return guarded('Duplicating…',async()=>{
      const before=scene.snapshot(),made=[]
      for(const item of list){
        let next
        if(item===scene.lead){
          straighten()
          const asset=await scene.load(await captureCharacter(ctx),false)
          next=scene.add({...structuredClone(item.a),id:actor().id,name:nameOf(item),asset,smoke:structuredClone(ctx.s.look.smoke??null),parent:item.a.parent,x:item.a.x+.85,locked:false,hidden:[]})
          next.parked=parkedCopy(ctx.snapshot(),freshName(ctx.s.name.slice(0,90)+' copy'))
        }else{
          next=scene.duplicate(item)
          const doc=item.session?.parked??item.parked
          if(doc)next.parked=parkedCopy(doc.state,freshName(nameOf(item).slice(0,90)+' copy'))
        }
        if(next.parked){
          next.a.name=next.parked.state.name
          next.session=ctx.files.add(next.parked)
        }
        made.push(next)
      }
      record(before)
      selected.clear();for(const i of made)selected.add(i.a.id)
      inspect();syncGizmo();ctx.repaint()
      return made
    })
  }
  async function importFile(file){
    file??=await readFile('.glb')
    if(!file)return
    return guarded('Importing '+file.name+'…',async()=>{
      const bytes=await file.arrayBuffer(),before=scene.snapshot()
      const item=await scene.import(bytes,file.name)
      record(before);select(item)
      return item
    })
  }
  // Male and female bases use the Creator solver, like Body → Advanced.
  function addCharacter(kind){
    return guarded('Creating character…',async()=>{
      const card=bodyPreset(kind)
      const state=card?await openPreset(kind,'epic',ctx.library,{shown:ctx.model,onWarning:message=>ctx.notify(message,true)}):project('neutral')
      state.name=freshName(card?.name??(kind==='male'?'Male study 01':'Female study 01'))
      if(!card)state.targets={28:kind==='male'?-1.71:1.71}
      const n=scene.all().length,x=Math.ceil(n/2)*(n%2?1:-1)
      const session=ctx.files.add({state,origin:resetPoint(state),modified:true,tab:'Body',sub:'Params'})
      joining.set(session,{...actor(state.name,-1,x),kind:'native',play:card?.motion??null,takeStart:scene.time})
      const view=stage&&ctx.view.save(ctx.crop,ctx.side)
      try{if(!await ctx.files.enter(session,[ctx.tab,ctx.sub]))return}
      finally{joining.delete(session)}
      if(view&&world)ctx.view.restore(view)
      select(scene.lead)
      return true
    })
  }
  // One click: the whole character in the Scene, dressed and already moving.
  async function loadCharacter(id){
    if(!world)document.querySelector('[data-workspace="Scene"]')?.click()
    if(!await addCharacter(id))return
    frame([scene.lead]);if(!raf)run()
  }
  // A main character opened from its card brings its motion along.
  function presetMotion(id){
    const motion=bodyPreset(id)?.motion
    if(motion&&!scene.lead.a.play&&!scene.lead.a.take){Object.assign(scene.lead.a,{play:motion,then:[],takeStart:scene.time});if(world&&!raf)perform()}
  }
  function editCharacter(item=primary(),page){
    if(!item||item===scene.lead||item.a.kind!=='native')return
    return guarded('Opening '+nameOf(item)+'…',async()=>{
      item.session??=ctx.files.add(item.parked)
      const at=[ctx.tab,ctx.sub],view=ctx.view.save(ctx.crop,ctx.side)
      if(!await ctx.files.enter(item.session,page??at))return
      if(world)ctx.view.restore(view)
      select(scene.lead)
    })
  }
  // The project bar and Scene share one way to change the live character.
  // Capture the outgoing one before its figure is reused.
  async function leave(from,to,closing){
    const target=scene.items.find(i=>i.session===to),joins=joining.get(to)
    if(!target&&!joins)return {commit:refresh}
    const on=going()
    pause()
    const old={...structuredClone(scene.lead.a),smoke:structuredClone(ctx.s.look.smoke??null)},oldName=ctx.s.name
    if(!closing)straighten()
    // Keep the asset itself: removing the target can shift asset indices.
    const captured=closing?null:scene.assets[await scene.load(await captureCharacter(ctx),false)]
    return {commit(){
      dirty=true
      // Entity ids stay with their characters. The incoming record moves to the
      // lead, and the outgoing character becomes an item under its own id.
      scene.lead.a={...(target?.a??joins),asset:-1,clip:-1,hidden:[]}
      scene.lead.height=target?.height??scene.lead.a.height
      if(target){if(target.a.smoke)ctx.s.look.smoke=structuredClone(target.a.smoke);else delete ctx.s.look.smoke}
      scene.lead.a.smoke=null
      if(target){target.a={...target.a,id:target.a.id+'-old'};scene.remove(target)}
      if(captured)scene.add({...old,name:oldName,asset:scene.assets.indexOf(captured),clip:-1}).session=from
      scene.relink()
      for(const item of scene.all())scene.pose(item)
      home=null;shaped=false;straighten()
      prune();syncGizmo();refresh()
      if(!busy)wake(on)
    }}
  }
  function forgetSession(session){
    const item=scene.items.find(i=>i.session===session)
    if(item){item.parked=session.parked;item.session=null}
  }

  // ---- files
  async function serialize(){
    const {lead}=scene,projects=new Map()
    scene.lead.a.name=nameOf(lead).slice(0,100)
    projects.set(lead,await bundle(ctx.snapshot(true)))
    for(const item of scene.items){
      const doc=item.session?.parked??item.parked
      if(doc)projects.set(item,await bundle(doc.state))
    }
    return scene.save(projects)
  }
  const saveScene=()=>guarded('Packing scene…',async()=>{
    const {confirmHairExport}=await import('../../hair-studio/export-terms.js')
    for(const state of [ctx.s,...scene.items.map(i=>(i.session?.parked??i.parked)?.state).filter(Boolean)])
      if(!await confirmHairExport(state.look?.groom,undefined,state.attachments?.groom?.id))return
    // Covered: character terms apply because the file contains their meshes.
    if(await download(await serialize(),slug(ctx.s.name)+'.uhscene','application/octet-stream',{covered:true}))
    {
      dirty=false
      ctx.notify('Scene saved with '+scene.all().length+' entities.')
    }
  })
  async function openScene(file){
    file??=await readFile('.uhscene')
    if(!file)return
    if(scene.items.length&&!confirm('Replace the current scene? Save it first to keep your changes.'))return
    return guarded('Opening scene…',async()=>load(await file.arrayBuffer()),false)
  }
  async function load(bytes){
    const next=newCast()
    next.upright=!world
    const {projects,creatorProject,actorProjects}=await next.restore(bytes)
    try{
      const read=i=>i<0?null:readProject(new Uint8Array(projects[i]),ctx.library)
      const lead=await read(creatorProject),docs=[]
      for(const i of actorProjects)docs.push(await read(i))
      if(lead&&!await ctx.files.enter(ctx.files.add({state:lead,origin:resetPoint(lead),modified:true,tab:ctx.tab,sub:ctx.sub})))return next.dispose()
      docs.forEach((state,i)=>{
        const item=next.items[i]
        if(state)item.parked={...parkedCopy(state,state.name),state}
        // Without its project this is only a mesh. Never offer to edit it.
        else if(item.a.kind==='native')item.a.kind='model'
      })
    }catch(e){next.dispose();throw e}
    // The saved size already includes this body's natural height.
    const natural=stage?.figure.geometry.boundingBox?.max.y
    if(lead&&natural>0){next.lead.height=natural;next.pose(next.lead)}
    selected.clear();prune();dirty=false
    for(const [item,o] of skeletons){o.removeFromParent();skeletons.delete(item)}
    // Recordings made in this session outlive the scene they were used in.
    for(const [id,entry] of scene.takes)if(!next.takes.has(id))next.takes.set(id,entry)
    scene.dispose();scene=next
    for(const [id,entry] of next.takes)ctx.motion?.remember(id,entry)
    for(const stack of [ctx.undo,ctx.redo])stack.splice(0,stack.length,...stack.filter(e=>!e.cast))
    if(stage)stage.scene.add(scene.root)
    syncGizmo();ctx.repaint();refresh()
    return true
  }

  // ---- view
  function bounds(list){
    const box=new Box3()
    for(const item of list){
      const own=naturalBox(item)
      if(own)box.union(new Box3().copy(own).applyMatrix4(matrixOf(item)))
    }
    return box
  }
  function frame(list=chosen()){
    if(!stage)return
    if(!list.length)list=scene.all().filter(i=>i.a.visible)
    layoutNow()
    const box=bounds(list);if(box.isEmpty())return
    ctx.view.stop()
    const center=box.getCenter(new Vector3()),dims=box.getSize(new Vector3())
    const {camera,orbit}=stage,tan=Math.tan(camera.fov*Math.PI/360)
    const distance=Math.max(dims.y/2/tan,Math.max(dims.x,dims.z)/2/tan/camera.aspect)*1.2+Math.max(dims.x,dims.z)/2
    orbit.maxDistance=Math.max(orbit.maxDistance,distance*1.5)
    const dir=camera.position.clone().sub(orbit.target).normalize()
    orbit.target.copy(center);camera.position.copy(center).addScaledVector(dir,distance)
    orbit.update();stage.render()
  }
  function layoutNow(){
    scene.root.matrix.copy(identity);scene.root.updateMatrixWorld(true)
    if(!world){scene.root.matrix.copy(leadWorld()).invert();scene.root.updateMatrixWorld(true)}
  }

  // ---- shared playback
  // The character open in the editor plays its performance with the full body
  // solver. Everyone else plays a clip baked for their own skeleton.
  const sounds=new Map()
  let solo=false,home=null,ranFrom=null
  function perform(){
    const {a}=scene.lead,entry=scene.takes.get(a.take),clip=!entry?motionOf(a):null
    if(!world||ctx.loading)return
    if(clip)ctx.motion.perform(clip.steps?'Sequence':a.play,null,scene.phase(a,clip.length),clip.steps?clip:null)
    else if(entry)ctx.motion.perform(a.take,entry,Math.max(0,(scene.time-a.takeStart)*a.speed)%entry.take.length)
    else if(ctx.motion.performing)ctx.motion.stop()
    // One voice per recording, however many characters play it.
    const heard=new Map()
    for(const {a} of scene.all())if(a.visible&&scene.takes.has(a.take)&&!heard.has(a.take))heard.set(a.take,a)
    for(const [id,player] of sounds)if(!heard.has(id)){player.dispose();sounds.delete(id)}
    for(const [id,a] of heard){
      const {take}=scene.takes.get(id)
      if(!take.sound)continue
      if(!sounds.has(id))sounds.set(id,soundPlayer())
      const time=(scene.time-a.takeStart)*a.speed
      sounds.get(id).sync(take.sound,time%take.length,!!raf&&time>=0,a.speed)
    }
  }
  function pause(){
    for(const player of sounds.values())player.pause()
    if(!raf)return
    cancelAnimationFrame(raf);raf=0;carry=0;solo=false
    changed()
  }
  const held=()=>new Set(dragging&&start?start.list.map(i=>i.item):[])
  // Set while a frame of the running scene is drawn.
  let rolling=false
  function advance(now){
    raf=0
    // Outside the Scene workspace the open character's own player leads.
    if(ctx.motion.playing)solo=false
    if(!stage||ctx.loading||!world&&!solo&&!ctx.motion.playing){solo=false;changed();return}
    if(!document.hidden){
      const dt=Math.min(.1,(now-previous)/1000),hands=held()
      carry+=dt
      while(carry>=step){scene.tick(physics,{held:hands});carry-=step}
      for(const item of scene.all())scene.pose(item)
      rolling=true
      try{if(physics||scene.posed||pull)contact(dt,hands,perform);else perform()}finally{rolling=false}
      syncGizmo();ctx.inspector.refresh();clock?.()
      stage.renderer.shadowMap.needsUpdate=true
      if(world||!ctx.motion.playing)stage.render()
    }
    previous=now;raf=requestAnimationFrame(advance)
  }
  function run(){
    if(raf)return
    if(!world)scene.rest()
    if(world){ranFrom=scene.snapshot();home??=new Map(scene.all().map(({a})=>[a.id,{x:a.x,y:a.y,z:a.z}]))}
    previous=performance.now();raf=requestAnimationFrame(advance);changed()
  }
  function play(){
    if(!raf)return run()
    pause()
    // Collisions moved somebody: one undo puts everyone back.
    const from=ranFrom;ranFrom=null
    if(from&&[...from.data].some(([{a},b])=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>.01)){record(from);refresh()}
  }
  // Everyone goes on when another character is opened or the workspace changes.
  const going=()=>!!raf||!!ctx.motion?.playing&&!!motionClip(ctx.motion.id)
  function wake(on){
    const next=()=>{
      if(ctx.loading||busy)return setTimeout(next,30)
      // Paused: show the motion at the time the scene stands at.
      if(!on){if(world&&!raf&&stage){perform();refresh()}return}
      if(world)return run()
      if(ctx.tab!=='Animation'||ctx.sub!=='Library')return
      const {a}=scene.lead,clip=a.play&&motionClip(a.play)
      if(clip)ctx.motion.start(a.play,1,scene.phase(a,clip.length))
      else if(scene.items.some(i=>i.a.play||i.a.take||i.a.clip>=0)){solo=true;run()}
    }
    setTimeout(next,0)
  }
  // The open character started a motion in the library. The scene remembers it,
  // and the others keep time with it.
  function leadPlays(id,time,rate){
    if(world||!motionClip(id))return
    const {a}=scene.lead
    Object.assign(a,{play:id,then:a.play===id?a.then:[],take:null,speed:rate,takeStart:scene.time-time/(rate||1)})
    if(scene.items.length||scene.posed)run()
  }
  function setMotion(item,id){
    edit(()=>{Object.assign(item.a,{play:id||null,takeStart:scene.time});if(id)item.a.take=null})
    if(item.problem){ctx.notify(item.problem,true);item.problem=null}
    if(!world&&item===scene.lead&&ctx.tab==='Animation'){if(id)ctx.motion.start(id,1,0);else ctx.motion.stop()}
  }
  // While the scene is paused, moving or turning a character still pushes the
  // others. It runs until everyone is steady again.
  let settling=0
  function settle(){
    if(settling||raf||!physics&&!scene.posed&&!pull||!world||!stage)return
    let last=performance.now(),rest=0,quiet=0
    const frame=now=>{
      settling=0
      if(raf||!world||!stage||ctx.loading||document.hidden)return
      const dt=Math.min(.1,Math.max(.001,(now-last)/1000)),hands=held();last=now;rest+=dt
      while(rest>=step){scene.tick(physics,{held:hands,paused:true});rest-=step}
      exact=quiet>=19&&!dragging&&!pull&&scene.settled
      try{contact(dt,hands)}finally{exact=true}
      quiet=dragging||pull||!scene.settled?0:quiet+1
      ctx.inspector.refresh();stage.renderer.shadowMap.needsUpdate=true;stage.render()
      if(quiet<20)settling=requestAnimationFrame(frame)
      else syncGizmo()
    }
    settling=requestAnimationFrame(frame)
  }
  // ---- grips. A hand holds a part of somebody else until it slips or lets go.
  const holdKey=side=>side==='l'?'holdLeft':'holdRight'
  function holdChoices(item){
    const out=[]
    for(const [other,shape] of scene.shapes())if(other!==item&&shape?.length)for(const [part,label] of holdParts)for(const c of shape)
      if(c.part===part)out.push([other.a.id+'|'+part+'|'+c.side,nameOf(other)+' · '+(c.side?(c.side==='l'?'left ':'right ')+label.toLowerCase():label)])
    return out
  }
  function reaches(shoulder,hand,held){
    const arm=shoulder.a.distanceTo(shoulder.b)*2+hand.a.distanceTo(hand.b)
    return shoulder.a.distanceTo(held.a.clone().lerp(held.b,.5))<=arm+held.r+.12
  }
  function hold(item,side,text){
    if(!text)return edit(()=>{item.a[holdKey(side)]=null})
    if(!physics)return ctx.notify('Turn on Gravity and body collisions first.')
    const shapes=scene.shapes(),hand=shapes.get(item)?.find(c=>c.part==='hand'&&c.side===side),shoulder=shapes.get(item)?.find(c=>c.part==='arm'&&c.side===side)
    const {to,part,side:s}=readHold(text),held=shapes.get(scene.find(to))?.find(c=>c.part===part&&c.side===s)
    if(!hand||!held)return ctx.notify('This character has no hand to hold with.')
    if(!reaches(shoulder,hand,held))return ctx.notify('Too far to reach. Move the characters closer first.')
    edit(()=>{item.a[holdKey(side)]=text})
  }
  function holdNearest(item,side){
    const shapes=scene.shapes(),hand=shapes.get(item)?.find(c=>c.part==='hand'&&c.side===side),shoulder=shapes.get(item)?.find(c=>c.part==='arm'&&c.side===side)
    let best=null
    if(hand)for(const [id] of holdChoices(item)){
      const {to,part,side:s}=readHold(id),c=shapes.get(scene.find(to)).find(c=>c.part===part&&c.side===s)
      const d=c.a.clone().lerp(c.b,.5).distanceTo(hand.b)-c.r
      if(reaches(shoulder,hand,c)&&(!best||d<best.d))best={d,id}
    }
    if(best)hold(item,side,best.id);else ctx.notify('Nobody else is close enough to hold.')
  }
  // Put an object between the lips of the nearest character, or take it out.
  function feed(item){
    if(item.a.bite)return edit(()=>{const {a}=item,yaw=(scene.find(a.bite.to)?.a.yaw??0)*Math.PI/180;a.bite=null;a.z+=.12*Math.cos(yaw);a.x+=.12*Math.sin(yaw);a.vx=a.vy=a.vz=0})
    const {bite,problem}=scene.feed(item)
    if(problem)return ctx.notify(problem)
    edit(()=>{item.a.bite=bite;item.a.parent=null})
  }
  function restart(){
    const on=!!raf,places=home
    pause()
    if(places)edit(()=>{for(const {a} of scene.all())if(!a.bite)Object.assign(a,places.get(a.id),{vx:0,vy:0,vz:0})})
    seek(0);home=places
    if(on)run()
  }
  function stepOnce(){
    pause()
    for(let i=0;i<4;i++)scene.tick(physics)
    for(const item of scene.all())scene.pose(item)
    if(physics||scene.posed)contact(4*step,held(),perform);else perform()
    refresh()
  }
  function seek(t){pause();straighten();scene.seek(t);perform();refresh()}
  let clock=null,toolbar=null
  function refresh(){
    if(stage){stage.renderer.shadowMap.needsUpdate=true;stage.render()}
    ctx.inspector.refresh();changed()
    if(world&&!raf&&scene.waiting)settle()
  }
  // ---- physics settings. A slider shows its effect while it is dragged and
  // leaves one undo step.
  let before=null
  function tweak(write){before??=scene.snapshot();write();for(const item of scene.all())scene.pose(item);dirty=true;settle();stage?.render()}
  function tweaked(){const from=before;before=null;if(from){record(from);refresh()}}
  // The physics panel of one entity, from anywhere in the editor.
  function openPhysics(item){
    if(!world)document.querySelector('[data-workspace="Scene"]')?.click()
    select(item)
    requestAnimationFrame(()=>{
      const box=document.getElementById('scene-physics');if(!box)return
      box.open=true;box.scrollIntoView({block:'start',behavior:'smooth'})
    })
  }
  function resetJoints(list=chosen(),name=null){
    list=list.filter(i=>i.a.pose||i.a.hips)
    if(!list.length)return ctx.notify(chosen().length?'These joints are already at rest.':'Select a character first.')
    edit(()=>{for(const {a} of list){
      if(!name){a.pose=a.hips=null;continue}
      if(!a.pose)continue
      const {[name]:gone,...left}=a.pose;a.pose=Object.keys(left).length?left:null
    }})
  }

  // ---- stage lifetime
  function attach(next){
    if(stage===next)return
    if(stage)detach()
    stage=next
    canvas=stage.renderer.domElement
    stage.scene.add(scene.root,overlays,pivot)
    stage.setLayout(layout)
    gizmo=new TransformControls(stage.camera,canvas)
    gizmo.setSize(.85)
    helper=gizmo.getHelper();helper.visible=false
    overlays.add(helper)
    gizmo.addEventListener('dragging-changed',e=>{
      dragging=e.value
      if(e.value){down=null;orbiting=stage.orbit.enabled;stage.orbit.enabled=false;begin()}
      else{stage.orbit.enabled=orbiting;end()}
    })
    gizmo.addEventListener('objectChange',drag)
    gizmo.addEventListener('change',()=>{
      if(dragging)stage.renderer.shadowMap.needsUpdate=true
      stage?.render()
    })
    canvas.addEventListener('pointerdown',pointerDown,true)
    canvas.addEventListener('pointerup',pointerUp)
    syncGizmo()
  }
  function detach(){
    if(!stage)return
    pause()
    canvas.removeEventListener('pointerdown',pointerDown,true)
    canvas.removeEventListener('pointerup',pointerUp)
    if(dragging)stage.orbit.enabled=orbiting
    dragging=false;start=null
    gizmo.detach();helper.removeFromParent();gizmo.dispose();gizmo=helper=null
    stage.setLayout(null)
    scene.root.removeFromParent();overlays.removeFromParent();pivot.removeFromParent()
    stage=null
  }
  function sync(){
    const before=world
    setWorld(ctx.s?.engine==='epic'&&locate(ctx.tab,ctx.sub).workspace.id==='Scene')
    // Show the open character where its motion is, not in its rest pose.
    if(world&&!before&&!ctx.loading)perform()
    if(gizmo)gizmo.camera=stage.camera
    toolbar?.sync()
  }
  const api={
    attach,detach,sync,select,edit,rename,remove,duplicate,importFile,addCharacter,loadCharacter,presetMotion,editCharacter,toggleVisible,
    smokeOf,setSmoke,canSmoke:item=>scene.canSmoke(item),
    motionLength,get softens(){return !!scene.lead.soft&&(world||!!raf)&&physics},frame,play,pause,seek,restart,going,wake,leadPlays,setMotion,motionClip,yieldFrame,holdChoices,hold,holdNearest,feed,leadMouth,tweak,tweaked,resetJoints,openPhysics,
    get hand(){return {...hand}},setHand(k,v){hand[k]=v;try{localStorage.setItem('humanoit.hand',JSON.stringify(hand))}catch{}},
    get touching(){return touching},
    // Other characters are on screen, so the open one is posed live as well.
    get crowd(){return scene.items.length>0||scene.posed},
    stepOnce,setTool,setSpace,setSnap,shortcut,applyStep,leave,forgetSession,saveScene,openScene,
    load,serialize,nameOf,
    notify:message=>ctx.notify(message,true),
    togglePart(item,names){
      const list=[names].flat(),hide=list.some(n=>!item.a.hidden.includes(n))
      edit(()=>{item.a.hidden=item.a.hidden.filter(n=>!list.includes(n)).concat(hide?list:[]);scene.showParts(item)})
    },
    refresh,carryView,
    // Performances the user can hand to any character.
    get takes(){return scene.takes},
    setTake(id,entry){scene.setTake(id,entry);refresh()},
    applyTake(id,item=scene.lead){
      const entry=scene.takes.get(id)
      if(!entry)return null
      let report={joints:ctx.body?.jointNames?.length??0,missing:[],unsupported:[]}
      if(item!==scene.lead)report=performanceClip(entry.take,item.asset.source.scene).report
      edit(()=>{item.a.take=id;item.a.takeStart=0})
      return report
    },
    setParent(item,parent){
      if(item===parent)return
      const before=scene.snapshot()
      scene.root.matrix.identity()
      try{scene.setParent(item,parent)}catch(e){return ctx.notify(e.message,true)}
      record(before);syncGizmo();refresh()
    },
    onChange(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    onClock(fn){clock=fn},
    bindToolbar(bar){toolbar=bar},
    primary,chosen,isSelected:id=>selected.has(id),
    get scene(){return scene},get lead(){return scene.lead},get world(){return world},get stage(){return stage},
    get tool(){return mode},get space(){return space},get snap(){return snap},get playing(){return !!raf},get rolling(){return rolling},
    get dragging(){return dragging},get busy(){return busy},
    get physics(){return physics},set physics(v){physics=v;if(!v){straighten();if(world)perform();refresh()}else settle()},
    get guides(){return guides},set guides(v){guides=v;refresh()},
    get around(){return around},set around(v){around=v;refresh()},
    get moved(){return moved()}
  }
  window.addEventListener('beforeunload',e=>{
    if(dirty&&scene.items.length){e.preventDefault();e.returnValue=true}
  })
  return api
}
