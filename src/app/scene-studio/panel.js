import {button,div,download,h,info,readFile,row,select,toggle} from '../ui.js'
import {cast} from './runtime.js'
import {anchor,radius,step} from './simulation.js'

import {CylinderGeometry,Mesh,MeshBasicMaterial,Group} from 'three'

export function sceneStudio(ctx){
  let debug=false
  const guides=new Group()
  const shape=new CylinderGeometry(1,1,1,16)
  const wire=new MeshBasicMaterial({color:0x54f7d9,wireframe:true,depthTest:false,transparent:true,opacity:.38})
  function drawGuides(){
    guides.visible=debug
    if(!debug)return
    if(guides.parent!==scene.root)scene.root.add(guides)
    const bodies=[anchor,...scene.items.map(i=>i.a)]
    while(guides.children.length>bodies.length)guides.children.at(-1).removeFromParent()
    bodies.forEach((a,i)=>{
      if(!guides.children[i])guides.add(new Mesh(shape,wire))
      const mesh=guides.children[i]
      mesh.visible=a.visible
      mesh.position.set(a.x,a.y+a.height/2,a.z)
      mesh.scale.set(radius(a),a.height,radius(a))
    })
  }
  let scene=cast(),active,stage,raf,previous,carry=0,physics=true,busy=false,panelRoot,timeField
  function render(){
    if(!stage)return
    scene.items.forEach(scene.pose)
    if(timeField&&document.activeElement!==timeField)timeField.value=scene.time.toFixed(3)
    drawGuides()
    stage.render()
  }
  function pause(){cancelAnimationFrame(raf);raf=0;carry=0}
  function detach(){
    if(!stage)return
    pause();scene.root.removeFromParent();panelRoot=null;timeField=null
    const old=stage;stage=null;old.render()
  }
  function update(now){
    if(!stage||!panelRoot?.isConnected||document.hidden){pause();if(stage)refresh();return}
    carry+=Math.min(.1,(now-previous)/1000);previous=now
    while(carry>=step){scene.tick(physics);carry-=step}
    render();raf=requestAnimationFrame(update)
  }
  function action(label,fn,icon='Play'){
    const b=button(label,fn,icon,'secondary fill')
    b.disabled=busy
    return b
  }
  async function snapshot(){
    if(busy)return
    pause();busy=true;refresh()
    try{
      const {exportAsset}=await import('../export.js')
      await exportAsset(ctx,'glb',async(data,name)=>{
        const bytes=await new Blob([data]).arrayBuffer()
        active=await scene.import(bytes,name)
        return true
      })
    }catch(e){ctx.error(e)}
    finally{busy=false;refresh()}
  }
  async function open(saved){
    if(busy)return
    pause();busy=true;refresh()
    try{
      const file=await readFile(saved?'.uhscene':'.glb')
      if(!file)return
      if(saved){
        if(scene.items.length&&!confirm('Replace the current cast? Save it first to keep your changes.'))return
        const next=cast()
        await next.restore(await file.arrayBuffer())
        guides.removeFromParent();scene.dispose();scene=next;active=scene.items[0]
        stage?.scene.add(scene.root)
      }else active=await scene.import(await file.arrayBuffer(),file.name)
    }catch(e){ctx.error(e)}
    finally{busy=false;refresh()}
  }
  function number(label,value,min,max,change){
    const input=h('input');input.type='number';input.min=min;input.max=max;input.step='any';input.value=value
    input.setAttribute('aria-label',label)
    input.onchange=()=>{
      const n=input.valueAsNumber
      if(Number.isFinite(n)&&n>=min&&n<=max){change(n);value=n;render()}
      else input.value=value
    }
    return row(label,input)
  }
  function refresh(){
    if(!stage)return
    timeField=null
    const p=panelRoot
    p.replaceChildren(h('h3','','Scene Studio'),info('The Creator stays at the origin. Copies use the current pose and GLB export settings. Add self-contained GLB characters. A scene stores imported actors and their files. Save the Creator separately.'),
      action('Add copy of current character',snapshot,'Copy'),
      action('Add GLB character',()=>open(false),'FileUp'),
      action('Open scene',()=>open(true),'FolderOpen'))
    if(!active){render();return}
    const save=action('Save scene',()=>download(scene.save(),'Cast.uhscene','application/octet-stream',{covered:true}),'Save')
    p.append(save,info('Scene files embed the original GLBs. Keep private assets local.'),
      row('Actor',select('Actor',scene.items.map((item,i)=>[String(i),(i+1)+' · '+item.a.name]),String(scene.items.indexOf(active)),v=>{active=scene.items[+v];refresh()})))
    const a=active.a
    p.append(action('Duplicate',()=>{active=scene.duplicate(active);refresh()},'Copy'),
      toggle('Visible',a.visible,v=>{a.visible=v;render()}),
      toggle('Lock transform',a.locked,v=>{a.locked=v;refresh()}))
    if(!a.locked){
      const name=h('input');name.value=a.name;name.maxLength=100
      name.onchange=()=>{a.name=name.value.trim()||a.name;refresh()}
      p.append(row('Name',name))
      for(const [key,label,min,max] of [['x','X (m)',-100,100],['y','Lift (m)',0,100],['z','Z (m)',-100,100],['yaw','Turn (°)',-360,360],['height','Height (m)',.25,5]]){
        p.append(number(label,a[key],min,max,v=>{a[key]=v;a.vx=a.vy=a.vz=0}))
      }
      p.append(action('Remove actor',()=>{scene.remove(active);active=scene.items[0];refresh()},'Trash2'))
    }
    const clips=scene.assets[a.asset].source.animations
    if(clips.length)p.append(row('Animation',select('Animation',[['-1','Rest pose'],...clips.map((c,i)=>[String(i),c.name||'Clip '+(i+1)])],String(a.clip),v=>{a.clip=+v;render()})),
      number('Speed',a.speed,0,4,v=>{a.speed=v}))
    const field=number('Time (s)',scene.time,0,1e6,v=>scene.seek(v))
    timeField=field.querySelector('input')
    p.append(h('h3','','Shared playback'),field,info('Seeking changes animation time only. Physics moves the cast while playing.'),
      toggle('Show collision cylinders',debug,v=>{debug=v;render()}),
      toggle('Gravity and body collisions',physics,v=>{physics=v}),
      action(raf?'Pause':'Play cast',()=>{
        if(raf)pause()
        else{previous=performance.now();raf=requestAnimationFrame(update)}
        refresh()
      },raf?'Pause':'Play'),
      action('Step 1/30 s',()=>{pause();for(let i=0;i<4;i++)scene.tick(physics);refresh()},'ChevronRight'))
    if(physics&&!a.locked)p.append(action('Push forward',()=>{a.vx=Math.sin(a.yaw*Math.PI/180)*3;a.vz=Math.cos(a.yaw*Math.PI/180)*3;if(!raf){previous=performance.now();raf=requestAnimationFrame(update)}refresh()},'Move'))
    render()
  }
  function panel(){
    if(stage!==ctx.stage){detach();stage=ctx.stage;stage.scene.add(scene.root)}
    panelRoot=div('pad stack param-body')
    refresh()
    return panelRoot
  }
  return {panel,detach}
}
