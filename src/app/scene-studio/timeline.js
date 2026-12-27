// The motions of every character along one time line. Rows are characters, blocks
// are motions, the slanted edge of a block is the change from the one before.
import {attr,button,div,h,info,row,span} from '../ui.js'
import {maxSteps} from '../../motion/sequence.js'

const colors=['var(--accent)','#7aa7ff','#f0b45e','#d68af0','#ff8d7a']
export function timelinePanel(ctx){
  const {cast}=ctx,root=div('stack scene-timeline'),lanes=div('timeline-lanes'),head=div('timeline-head'),editor=div('stack')
  attr(lanes,{role:'group','aria-label':'Motions of all characters'})
  const groups=()=>ctx.motion.library(),label=id=>groups().flatMap(([,l])=>l).find(([i])=>i===id)?.[1]??id
  const movers=()=>cast.scene.all().filter(i=>i===cast.lead||i.asset?.rigged)
  let span_=8,shown='',form=''
  // One turn of every character, or what the scene has reached.
  const reach=()=>Math.max(4,...movers().map(i=>{const {a}=i,l=cast.motionLength(i);return l&&a.speed?Math.max(0,a.takeStart)+l/a.speed:0}))
  const seekAt=e=>{const box=lanes.getBoundingClientRect(),left=parseFloat(getComputedStyle(lanes).getPropertyValue('--names'))||0;cast.seek(Math.max(0,Math.min(1,(e.clientX-box.left-left)/(box.width-left)))*span_)}
  lanes.onpointerdown=e=>{
    if(e.button||e.target.closest('button'))return
    lanes.setPointerCapture(e.pointerId);seekAt(e);lanes.onpointermove=seekAt
  }
  lanes.onpointerup=lanes.onpointercancel=()=>{lanes.onpointermove=null}
  function draw(){
    const list=movers(),key=JSON.stringify([list.map(i=>[i.a.id,cast.nameOf(i),i.a.play,i.a.then,i.a.take,i.a.takeStart,i.a.speed,cast.motionLength(i),cast.isSelected(i.a.id)])])
    if(key!==shown){
      shown=key;span_=reach()
      lanes.replaceChildren(...list.map(item=>{
        const {a}=item,name=button(cast.nameOf(item),()=>cast.select(item),'','timeline-name'),lane=div('timeline-lane'),length=cast.motionLength(item),rate=a.speed||1
        const take=cast.scene.takes.get(a.take),from=Math.max(0,a.takeStart)
        const steps=take?[{name:take.label,at:0,blend:0}]:a.play?[{name:label(a.play),at:0,blend:0},...a.then.map(s=>({...s,name:label(s.play)}))]:[]
        steps.forEach((s,i)=>{
          const end=steps[i+1]?.at??length,block=span('timeline-block',s.name)
          block.title=s.name+' · '+(from+s.at/rate).toFixed(1)+' to '+(from+end/rate).toFixed(1)+' s'
          block.style.cssText=`left:${100*(from+s.at/rate)/span_}%;width:${100*(end-s.at)/rate/span_}%;--tone:${colors[i%colors.length]};--blend:${100*Math.min(1,s.blend/Math.max(.01,end-s.at))}%`
          lane.append(block)
        })
        const line=div('timeline-row',name,lane);line.dataset.on=String(cast.isSelected(a.id));return line
      }),head)
    }
    head.style.setProperty('--at',String(Math.min(1,(cast.scene.time%Math.max(.001,span_))/span_)))
    edit()
  }
  // The steps of the selected character.
  function edit(){
    const chosen=cast.primary(),item=chosen&&movers().includes(chosen)?chosen:cast.lead,{a}=item
    const key=JSON.stringify([a.id,cast.nameOf(item),a.play,a.then,a.take,a.kind])
    if(key===form||editor.contains(document.activeElement)&&document.activeElement.matches('input:focus'))return
    form=key
    const live=()=>cast.scene.find(a.id),change=fn=>cast.edit(()=>{const {a}=live();a.then=a.then.map(s=>({...s}));fn(a);a.then.sort((x,y)=>x.at-y.at);a.then=a.then.filter((s,i)=>!i||s.at>a.then[i-1].at)})
    const pick=(value,name,fn)=>{
      const s=h('select');s.setAttribute('aria-label',name)
      for(const [group,list] of groups()){const g=h('optgroup');g.label=group;for(const [id,text] of list)g.append(new Option(text,id));s.append(g)}
      s.value=value;s.onchange=()=>fn(s.value);return s
    }
    const number=(value,name,min,max,fn)=>{const i=attr(h('input'),{type:'number',min,max,step:.1,'aria-label':name});i.value=+value.toFixed(2);i.onchange=()=>{const v=i.valueAsNumber;i.blur();if(Number.isFinite(v))fn(Math.max(min,Math.min(max,v)));else{form='';edit()}};return i}
    const rows=[h('strong','physics-name',cast.nameOf(item))]
    if(a.take&&cast.scene.takes.has(a.take))rows.push(info('Plays a recording. Choose a library motion in Properties to build a sequence.'))
    else if(!a.play)rows.push(button('Add first motion',()=>cast.setMotion(live(),'Idle'),'Plus','secondary fill'))
    else{
      rows.push(row('1 · from 0 s',pick(a.play,'First motion',v=>cast.edit(()=>{live().a.play=v}))))
      a.then.forEach((s,i)=>rows.push(div('timeline-step',
        row(`${i+2} · motion`,pick(s.play,'Motion '+(i+2),v=>change(a=>{a.then[i].play=v}))),
        row('Starts at (s)',number(s.at,'Start of motion '+(i+2),.1,3600,v=>change(a=>{a.then[i].at=v}))),
        row('Blend (s)',number(s.blend,'Blend into motion '+(i+2),0,5,v=>change(a=>{a.then[i].blend=v}))),
        button('Remove motion '+(i+2),()=>change(a=>{a.then.splice(i,1)}),'X','secondary fill'))))
      if(a.then.length<maxSteps-1)rows.push(button('Add next motion',()=>change(a=>{
        const last=a.then.at(-1),id=last?.play??a.play,length=cast.motionClip(id)?.length??2,at=(last?.at??0)+(length>4?4:Math.ceil(2/length)*length)
        a.then.push({play:id==='Idle'?'Walk':'Idle',at:+at.toFixed(2),blend:.4})
      }),'Plus','secondary fill','Plays after the last one, with a smooth change'))
    }
    editor.replaceChildren(...rows)
  }
  root.append(lanes,info('Click the strip to jump in time. Every character repeats its own row.'),editor)
  return {root,draw,tick(){if(root.offsetParent)head.style.setProperty('--at',String((cast.scene.time%Math.max(.001,span_))/span_))}}
}
