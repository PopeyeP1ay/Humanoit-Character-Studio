import {defaults as smokeDefaults,smokeId} from '../../motion/smoking.js'
import {propertyNumber,propertyReadout} from '../inspector.js'
import {Quaternion,Euler,MathUtils,Vector3} from 'three'
import {attr,button,choose,div,h,info,row,select,span,titleRow,toggle} from '../ui.js'
import {bendable} from './contact.js'
import {massOf} from './simulation.js'
import {motions,setKey} from './tracks.js'

const kindLabel={native:'Humanoit character',model:'Imported character',prop:'Prop'}
export const entityIcon={native:'UserRound',model:'PersonStanding',prop:'Box'}

// A slider with its reading. It follows the record until the user drags it.
export function physicsRange(watch,label,{min=0,max=100,step=1,unit='%',read,write,done=()=>{},off=()=>false,tip=''}){
  const input=attr(h('input','track'),{type:'range','aria-label':label,min,max,step}),reading=span('scan-reading')
  const show=()=>{reading.textContent=(+input.value).toFixed(step<1?1:0)+unit}
  input.oninput=()=>{show();write(+input.value)}
  input.onchange=()=>{done();input.blur()}
  watch(()=>{if(document.activeElement!==input){input.value=read();show()}input.disabled=!!off()})
  const el=div('physics-range',span('',label),input,reading);el.title=tip
  return el
}
const rad=MathUtils.degToRad,deg=MathUtils.radToDeg
// Which joint is being set, for the whole session.
let joint='upperarm_l'

// Fields that show and change one record.
function fields(cast,live,watch){
  const get=key=>live()?.a[key]??0
  const set=(key,v)=>{if(live()&&live().a[key]!==v)cast.edit(()=>{const {a}=live();a[key]=v;a.vx=a.vy=a.vz=0})}
  const field=(key,label,min,max,places=2)=>propertyNumber(watch,label,()=>get(key),v=>set(key,v),()=>({min,max,disabled:get('locked')}),places)
  const flag=(key,label)=>{
    const box=toggle(label,get(key),v=>set(key,v))
    watch(()=>{box.querySelector('input').checked=!!get(key)})
    return box
  }
  const choice=(label,list,read,write)=>{
    const el=select(label,list,read(),write),input=el.querySelector('select')
    watch(()=>{if(document.activeElement!==input)input.value=String(read())})
    return row(label,el)
  }
  return {get,set,field,flag,choice}
}
// Everything physical about one entity.
export function physicsControls(cast,item,watch){
  const id=item.a.id,live=()=>cast.scene.find(id),lead=()=>live()===cast.lead
  const {get,set,flag,choice}=fields(cast,live,watch),p=div('stack')
  const body=lead()||item.asset.rigged,tweak=(key,v)=>cast.tweak(()=>{live().a[key]=v}),auto=()=>!!get('auto')
  const slide=(label,key,more={})=>physicsRange(watch,label,{read:()=>100*get(key),write:v=>tweak(key,v/100),done:cast.tweaked,...more})
  p.append(flag('collide','Collides with others'))
  if(body||item.asset.field){
    const mode=choose('Physics values',{auto:'Automatic',manual:'Manual'},auto()?'auto':'manual',v=>cast.edit(()=>{live().a.auto=v==='auto';live().tuned=null}))
    watch(()=>{for(const b of mode.querySelectorAll('button'))b.setAttribute('aria-pressed',String((b.dataset.id==='auto')===auto()))})
    p.append(mode,info(body?'Automatic works out weight, strength, softness and limb thickness from this body. Manual starts from those numbers.':'Automatic estimates the weight from the shape. Manual starts from that number.'))
  }
  p.append(propertyNumber(watch,'Mass (kg)',()=>massOf(live()?.a??item.a),v=>set('mass',v),()=>({min:.1,max:100000,disabled:auto()&&(body||!!item.asset.field)}),1))
  if(item.asset?.field){
    const put=button('Put in mouth',()=>cast.feed(live()),'Plus','secondary fill','Place one end between the lips of the nearest character')
    watch(()=>{const text=put.querySelector('span')??put,label=get('bite')?'Take out of mouth':'Put in mouth';if(text.textContent!==label)text.textContent=label})
    p.append(put)
  }
  if(cast.canSmoke(live())){
    const smoke=()=>cast.smokeOf(live()),on=toggle('Cigarette',!!smoke(),v=>cast.setSmoke(live(),v?{}:null))
    const drag=(label,key,percent,min,max,unit,tip)=>physicsRange(watch,label,{min,max,unit,tip,off:()=>!smoke(),read:()=>(smoke()??smokeDefaults)[key]*percent,
      write:v=>cast.setSmoke(live(),{[key]:v/percent},'drag'),done:()=>cast.setSmoke(live(),{})})
    watch(()=>{on.querySelector('input').checked=!!smoke()})
    p.append(titleRow('Smoking'),on,drag('Smoke',"amount",100,0,200,'%','How much smoke there is'),drag('Ember glow','glow',100,0,200,'%','How bright the tip burns'),
      drag('Inhales every','every',1,4,40,' s','While the cigarette stays between the lips'),drag('Burns for','lasts',1,1,30,' min','Then a new one is lit'),
      button('Play the smoking motion',()=>{cast.setMotion(live(),smokeId);if(!cast.playing)cast.play()},'Play','secondary fill','The right hand takes the cigarette out and puts it back'))
  }
  if(item.asset?.field)p.append(flag('pushable','Can be pushed'),info('Bodies touch the real surface of this object. Without “Can be pushed” it stays where you put it.'))
  else p.append(propertyNumber(watch,body?'Body thickness (m)':'Collider radius (m)',()=>get('girth')*get('height'),v=>set('girth',v/get('height')),()=>({min:.01,max:100,disabled:auto()&&body}),3))
  if(body){
    p.append(flag('lips','Mouth opens for objects'))
    p.append(slide('Joint strength','firm',{off:auto,tip:'Strong joints hold the motion. Weak ones follow whatever pushes them.'}),
      slide('Skin softness','soft',{off:auto,tip:'How deep skin and clothes are pressed in.'}),
      slide('Joint range','range',{min:25,max:200,tip:'How far joints can bend when pushed or pulled.'}),
      slide('Bounce','bounce',{tip:'Low settles smoothly. High swings back and forth.'}),
      slide('Skin grip','grip',{max:200,tip:'How well touching skin holds before it slides. Hands hold best.'}),
      slide('Soft body movement','sway',{max:200,tip:'How much soft parts of the body follow movement. 0% keeps them firm.'}),
      slide('Hit reaction','react',{max:300,tip:'How strongly this character reacts to a blow.'}))
    p.append(titleRow('Joints'))
    const holder=div('stack')
    const draw=()=>{
      const range=cast.scene.rangeOf(live(),joint),name=joint
      holder.replaceChildren()
      if(!range)return holder.append(info('This skeleton does not have that joint.'))
      const q=new Quaternion(),e=new Euler(),v=new Vector3(),now=()=>{const at=live()?.a.pose?.[name];return at?q.fromArray(at):q.identity()}
      const write=to=>cast.tweak(()=>{
        const {a}=live(),pose={...a.pose};delete pose[name]
        if(Math.abs(to.w)<1-1e-6)pose[name]=to.toArray().map(x=>+x.toFixed(5))
        a.pose=Object.keys(pose).length?pose:null
      })
      if(range.hinge)holder.append(physicsRange(watch,'Bend',{min:Math.round(deg(range.min)),max:Math.round(deg(range.max)),unit:'°',done:cast.tweaked,
        read:()=>{const o=now();return deg(2*Math.atan2(v.set(o.x,o.y,o.z).dot(range.hinge),o.w))},write:x=>write(q.setFromAxisAngle(range.hinge,rad(x)))}))
      else for(const [k,label] of [['x','Forward and back'],['y','Turn'],['z','To the side']]){
        const most=Math.round(deg(range.reach))
        holder.append(physicsRange(watch,label,{min:-most,max:most,unit:'°',done:cast.tweaked,read:()=>deg(e.setFromQuaternion(now(),'YXZ')[k]),
          write:x=>{e.setFromQuaternion(now(),'YXZ');e[k]=rad(x);write(q.setFromEuler(e))}}))
      }
      holder.append(physicsRange(watch,'Strength',{read:()=>100*(live()?.a.stiff?.[name]??get('firm')),done:cast.tweaked,
        write:x=>cast.tweak(()=>{live().a.stiff={...live().a.stiff,[name]:x/100}})}))
    }
    p.append(row('Joint',select('Joint',bendable,joint,v=>{joint=v;draw()})),holder,
      div('split',button('Reset this joint',()=>cast.resetJoints([live()],joint),'RotateCcw','secondary','Put this joint back to its normal pose'),
        button('Reset joints',()=>cast.resetJoints([live()]),'RotateCcw','secondary','Put every joint back to its normal pose')),
      info('Bends are added to the motion this character plays. The hand tool (T) sets them too.'))
    draw()
    const parts=cast.holdChoices(live())
    if(parts.length)for(const [side,label,key] of [['l','Left hand holds','holdLeft'],['r','Right hand holds','holdRight']])
      p.append(choice(label,[['','Nothing'],...parts],()=>get(key)||'',v=>cast.hold(live(),side,v)))
    if(parts.length)p.append(div('split',button('Grab with left',()=>cast.holdNearest(live(),'l'),'Hand','secondary','Hold the nearest part of another character'),
      button('Grab with right',()=>cast.holdNearest(live(),'r'),'Hand','secondary','Hold the nearest part of another character')))
  }
  return p
}

// The only transform fields in the editor. Every field reads the live record, so
// the gizmo, undo and physics show here without rebuilding the panel.
export function entityProperties(ctx,cast,item){
  const id=item.a.id
  const live=()=>cast.scene.find(id)
  const lead=()=>live()===cast.lead
  return {
    key:'entity:'+id,title:cast.nameOf(item),icon:entityIcon[item.a.kind],
    valid:()=>!!live(),
    render(watch){
      const {get,set,field,flag,choice}=fields(cast,live,watch)
      const p=div('pad stack',info(kindLabel[item.a.kind]+(lead()?' · open in the editor':'')))
      if(item.a.kind==='native'&&!lead())p.append(button('Edit this character',()=>cast.editCharacter(live()),'UserRound','primary fill','Open body, face, hair and clothing for this character'))

      p.append(titleRow('Position · m'),field('x','Position X',-1000,1000),field('y','Position Y',-1000,1000),field('z','Position Z',-1000,1000),
        titleRow('Rotation · °'),field('pitch','Rotation X',-360,360,1),field('yaw','Rotation Y',-360,360,1),field('roll','Rotation Z',-360,360,1),
        titleRow('Size'),field('height','Height (m)',.01,1000,3),
        propertyNumber(watch,'Scale',()=>live()?get('height')/live().height:1,v=>set('height',v*live().height),()=>({min:.01,max:100,disabled:get('locked')}),3))
      if(item.a.kind==='prop')p.append(field('sx','Width ratio',.01,100),field('sz','Depth ratio',.01,100))
      p.append(button('Reset transform',()=>cast.edit(()=>Object.assign(live().a,{x:0,y:0,z:0,pitch:0,yaw:0,roll:0,sx:1,sz:1,height:live().height})),'RotateCcw','secondary small'),
        flag('visible','Visible'),flag('locked','Lock transform'))

      const parents=()=>[['','None'],...cast.scene.all().filter(i=>i!==live()).map(i=>[i.a.id,cast.nameOf(i)])]
      p.append(titleRow('Hierarchy'),choice('Parent',parents(),()=>get('parent')||'',v=>cast.setParent(live(),cast.scene.find(v))))

      const joints=lead()?ctx.body.jointNames?.length??0:item.asset.rigged?boneCount(item):0
      p.append(titleRow('Skeleton'))
      if(joints)p.append(propertyReadout(watch,'Bones',()=>joints),flag('skeleton','Show skeleton'))
      else p.append(info('No skeleton. This mesh cannot play character animation.'))

      p.append(titleRow('Animation'))
      if(lead()||item.asset.rigged){
        const groups=ctx.motion.library(),names=[['','None'],...groups.flatMap(([group,list])=>list.map(([id,label])=>[id,group+' · '+label]))]
        p.append(choice('Motion',names,()=>get('play')||'',v=>cast.setMotion(live(),v)))
      }
      const takes=[...cast.scene.takes]
      if(takes.length&&(lead()||item.asset.rigged)){
        p.append(choice('Performance',[['','None'],...takes.map(([id,t])=>[id,t.label])],()=>get('take')??'',v=>{
          try{if(v)cast.applyTake(v,live());else set('take',null)}catch(e){cast.notify(e.message)}
        }),propertyNumber(watch,'Starts at (s)',()=>get('takeStart'),v=>set('takeStart',v),()=>({min:0,max:600})))
      }
      const clips=item.asset?.source.animations??[]
      if(lead())p.append(info('Every character plays its own motion. Press Play in Scene, or play from Animation → Library.'))
      else if(clips.length)p.append(choice('Clip',[['-1','Rest pose'],...clips.map((c,i)=>[String(i),c.name||'Clip '+(i+1)])],()=>get('clip'),v=>set('clip',+v)))
      else if(item.a.kind!=='native')p.append(info('No embedded clips.'))
      p.append(choice('Movement',motions,()=>get('motion'),v=>set('motion',v)),
        propertyNumber(watch,'Speed',()=>get('speed'),v=>set('speed',v),()=>({min:0,max:4})),
        propertyReadout(watch,'Position keys',()=>live()?.a.keys.length??0),
        div('split',button('Set key',()=>cast.edit(()=>setKey(live().a,cast.scene.time)),'Plus','secondary','Store position and turn at the current scene time'),
          button('Clear keys',()=>cast.edit(()=>{live().a.keys=[]}),'X','secondary')))

      p.append(titleRow('Physics'),button('Physics settings',()=>cast.openPhysics(live()),'Activity','secondary fill','Weight, joints, softness and grips, in the panel on the right'))
      const parts=lead()?[]:materialsOf(item)
      if(parts.length)p.append(titleRow('Materials'),...parts.map(([name,n])=>div('read-row',h('span','metric-name',name),h('output','number',n+(n===1?' mesh':' meshes')))))
      return p
    }
  }
}
function boneCount(item){let n=0;item.node.traverse(o=>{if(o.isBone)n++});return n}
function materialsOf(item){
  const names=new Map()
  item.node.traverse(o=>{if(o.isMesh)for(const m of [o.material].flat())names.set(m.name||'Unnamed',(names.get(m.name||'Unnamed')||0)+1)})
  return [...names]
}
export function partProperties(cast,item,mesh){
  const key='part:'+item.a.id+':'+mesh.name
  return {key,title:mesh.name||'Mesh',icon:'Layers',valid:()=>cast.scene.items.includes(item),
    render(watch){
      const g=mesh.geometry,box=toggle('Visible',mesh.visible,()=>cast.togglePart(item,mesh.name))
      watch(()=>{box.querySelector('input').checked=mesh.visible})
      return div('pad stack',info('Part of '+cast.nameOf(item)),box,
        propertyReadout(watch,'Triangles',()=>Math.round((g.index?.count??g.attributes.position.count)/3).toLocaleString()),
        propertyReadout(watch,'Material',()=>[mesh.material].flat().map(m=>m.name||m.type).join(', ')),
        propertyReadout(watch,'Skinned',()=>mesh.isSkinnedMesh?'Yes · '+mesh.skeleton.bones.length+' bones':'No'))
    }}
}
export function boneProperties(cast,item,bone){
  return {key:'actor-bone:'+item.a.id+':'+bone.uuid,title:bone.name||'Bone',icon:'Bone',valid:()=>cast.scene.items.includes(item),
    render(watch){
      const at=bone.position.clone()
      return div('pad stack',info('Skeleton of '+cast.nameOf(item)),
        propertyReadout(watch,'Parent',()=>bone.parent?.isBone?bone.parent.name:'None'),
        ...['x','y','z'].map(k=>propertyReadout(watch,'World '+k.toUpperCase()+' (m)',()=>bone.getWorldPosition(at)[k].toFixed(3))))
    }}
}
