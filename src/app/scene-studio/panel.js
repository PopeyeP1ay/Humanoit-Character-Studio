import {attr,button,div,h,info,row,section,tool,pressed,span,toggle} from '../ui.js'
import {addItems} from './outliner.js'
import {timelinePanel} from './timeline.js'
import {physicsControls,physicsRange} from './properties.js'

// Scene workspace. Selection, transforms and per-entity settings live in the
// outliner and Properties. This page holds what belongs to the whole scene.
export function scenePanel(ctx){
  const {cast}=ctx,root=div('param-body scene-panel')
  const time=attr(h('input'),{type:'number',min:0,max:1e6,step:'any','aria-label':'Scene time'})
  time.onchange=()=>{if(Number.isFinite(time.valueAsNumber))cast.seek(Math.min(1e6,Math.max(0,time.valueAsNumber)))}
  const play=button('Play scene',()=>cast.play(),'Play','primary fill')
  const push=button('Push forward',()=>{
    const list=cast.chosen().filter(i=>!i.a.locked)
    if(!list.length)return ctx.notify('Select an unlocked entity to push.')
    if(list.at(-1).asset?.field&&!list.at(-1).a.pushable)return ctx.notify('Turn on Can be pushed for this object first.')
    const {a}=list.at(-1),turn=a.yaw*Math.PI/180
    a.vx=Math.sin(turn)*3;a.vz=Math.cos(turn)*3
    if(!cast.playing)cast.play()
  },'Move','secondary fill')
  const line=timelinePanel(ctx)
  const clock=()=>{line.tick();if(document.activeElement!==time)time.value=cast.scene.time.toFixed(3)}
  // Physics of the selected entity. It stays in place while the scene plays.
  const physics=div('stack','')
  let shown,readers=[]
  function showPhysics(){
    const item=cast.primary()??cast.lead,key=cast.scene.all().map(i=>i.a.id).join()+'|'+item.a.id+(item===cast.lead)
    if(key!==shown){
      shown=key;readers=[]
      physics.replaceChildren(h('strong','physics-name',cast.nameOf(item)),physicsControls(cast,item,fn=>{readers.push(fn);fn()}))
    }
    if(physics.offsetParent)for(const fn of readers)fn()
  }
  function sync(){
    if(!root.isConnected&&root.dataset.used)return off()
    root.dataset.used='1'
    play.lastChild.textContent=cast.playing?'Pause':'Play scene'
    clock();line.draw();showPhysics()
  }
  const off=cast.onChange(sync)
  cast.onClock(clock)
  const flag=(label,key)=>toggle(label,cast[key],v=>{cast[key]=v})
  root.append(
    section(ctx,'Add',[...addItems(ctx).filter(Boolean).map(([label,ico,fn])=>button(label,fn,ico,'secondary fill')),
      info('Humanoit characters stay fully editable: select one and choose Edit this character. Imported GLB characters keep their own rig and clips.')],true),
    section(ctx,'Playback',[row('Time (s)',time),div('split',play,button('Step',()=>cast.stepOnce(),'ChevronRight','secondary','Advance 1/30 s')),
      button('Return to start',()=>cast.restart(),'RotateCcw','secondary fill','Time zero, with everyone back where they stood when you pressed Play'),
      flag('Gravity and body collisions','physics'),push,
      info('Characters touch each other and the real surface of furniture, also while you move or turn them. Select one to set its physics under Physics below.')],true),
    section(ctx,'Timeline',[line.root],true),
    Object.assign(section(ctx,'Physics',[physics],true),{id:'scene-physics'}),
    section(ctx,'Hand tool',[button('Pull joints',()=>cast.setTool('pull'),'Hand','secondary fill','Drag a head, hand, arm or leg (T)'),
      toggle('Joints stay where I leave them',cast.hand.keep,v=>cast.setHand('keep',v)),
      ...[['Pull strength','strength','How firmly a limb follows the pointer'],['Smoothness','smooth','Evens out the movement of the pointer'],['Body follows','follow','How easily the whole body comes along']]
        .map(([label,key,tip])=>physicsRange(fn=>fn(),label,{read:()=>100*cast.hand[key],write:v=>cast.setHand(key,v/100),tip})),
      info('The round arrow above the scene resets the joints of the selected character.')],true),
    section(ctx,'Display',[flag('Show collision bodies','guides'),flag('Show scene in other workspaces','around')],true),
    section(ctx,'Scene file',[button('Save scene…',()=>cast.saveScene(),'Save','secondary fill'),button('Open scene…',()=>cast.openScene(),'FolderOpen','secondary fill'),
      info('A scene file holds every character as an editable project, plus imported models. Keep private assets local.')],true))
  sync()
  return root
}

// Compact transform bar inside the viewport.
export function transformBar(ctx){
  const {cast}=ctx
  const tools=[['select','MousePointer2','Select (Q)'],['translate','Move','Move (G)'],['rotate','Rotate3D','Rotate (R)'],['scale','Expand','Scale (S)'],['pull','Hand','Pull a limb with the mouse (T)']]
    .map(([id,ico,label])=>[id,tool(ico,label,()=>cast.setTool(id),'puck')])
  const space=button('World',()=>cast.setSpace(cast.space==='world'?'local':'world'),'Axis3D','','Switch between world and local axes')
  const snap=button('Snap',()=>cast.setSnap(!cast.snap),'Grid3X3','','Snap to 0.1 m, 15° and 0.1 scale')
  const relax=tool('RotateCcw','Reset joints of the selected character',()=>cast.resetJoints(),'puck')
  const focus=tool('Focus','Frame selection (F)',()=>cast.frame(),'puck')
  const root=attr(div('floating transform-bar',...tools.map(t=>t[1]),span('vline'),space,snap,span('vline'),relax,focus),{role:'toolbar','aria-label':'Transform tools'})
  function sync(){
    root.hidden=!cast.world
    for(const [id,btn] of tools)pressed(btn,cast.tool===id)
    space.lastChild.textContent=cast.space==='world'?'World':'Local'
    space.disabled=['scale','pull'].includes(cast.tool)
    pressed(snap,cast.snap)
  }
  cast.bindToolbar({sync})
  sync()
  return root
}
