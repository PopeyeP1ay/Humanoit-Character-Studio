import {attr,button,div,h,icon,span,tool} from '../ui.js'
import {boneProperties,entityIcon,partProperties} from './properties.js'

const partIcon={Hair:'Scissors',Clothing:'Shirt',Accessories:'Sparkles',Body:'UserRound'}
function groupOf(mesh){
  if(mesh.userData.ultrahumanGarment)return 'Clothing'
  if(/hair|groom|strand/i.test(mesh.name))return 'Hair'
  return /body|head|skin/i.test(mesh.name)?'Body':'Accessories'
}

// One persistent tree for every workspace. Rows are plain descriptions built from
// the live scene, so the tree cannot hold on to a deleted entity.
export function outliner(ctx){
  const cast=ctx.cast,open=new Set(),list=attr(div('outliner-tree'),{role:'tree','aria-label':'Scene hierarchy',tabindex:'0'})
  const add=tool('Plus','Add to scene',e=>ctx.popup(e.currentTarget,addItems(ctx)))
  const copy=tool('Copy','Duplicate selection (Shift+D)',()=>cast.duplicate())
  const trash=tool('Trash2','Delete selection (Delete)',()=>cast.remove())
  const root=div('outliner pg-particle-panel',
    div('rail-title pg-panel-chrome',h('h2','',icon('Layers'),'Scene'),div('library-actions',add,copy,trash)),list)
  let signature='',rows=[]

  function bones(parent,children,depth,out){
    for(const bone of children)out.push({key:parent.key+'/'+bone.id,label:bone.name,icon:'Bone',depth,parent,
      kids:bone.children.length?o=>bones(o.row,bone.children,depth+1,o.out):null,pick:bone.pick,mark:bone.mark})
  }
  function leadBones(){
    const {jointNames=[],parents=[]}=ctx.body??{}
    const nodes=jointNames.map((name,i)=>({id:i,name,children:[],mark:'joint:'+name,pick:()=>{
      ctx.selectJoint(name)
    }}))
    const roots=[]
    nodes.forEach((n,i)=>(parents[i]>=0?nodes[parents[i]].children:roots).push(n))
    return roots
  }
  function actorBones(item){
    const wrap=b=>({id:b.uuid,name:b.name||'Bone',mark:'actor-bone:'+item.a.id+':'+b.uuid,
      children:b.children.filter(c=>c.isBone).map(wrap),pick:()=>ctx.inspector.select(boneProperties(cast,item,b),{reveal:true})})
    const roots=[]
    item.node.traverse(o=>{if(o.isBone&&!o.parent?.isBone)roots.push(wrap(o))})
    return roots
  }
  function parts(row,item,depth,out){
    const lead=item===cast.lead,{key}=row
    const skeleton=lead?leadBones():item.asset.rigged?actorBones(item):[]
    if(skeleton.length)out.push({key:key+'/skeleton',label:'Skeleton',icon:'Bone',depth,
      eye:item.a.skeleton,eyeTitle:'Show skeleton',toggle:()=>cast.edit(()=>{item.a.skeleton=!item.a.skeleton}),
      kids:o=>bones(o.row,skeleton,depth+1,o.out)})
    if(lead){
      const {look,wardrobe}=ctx.s
      if(look.hair&&look.hair!=='none')out.push({key:key+'/hair',label:'Hair',icon:'Scissors',depth,eye:look.showHair!==false,
        toggle:()=>ctx.edit(s=>{s.look.showHair=s.look.showHair===false}),pick:()=>ctx.switchTab('Hair',true)})
      const worn=wardrobe?.items??[]
      if(worn.length)out.push({key:key+'/clothing',label:'Clothing',icon:'Shirt',depth,eye:look.clothing!==false,
        toggle:()=>ctx.edit(s=>{s.look.clothing=s.look.clothing===false}),pick:()=>ctx.switchTab('Clothing',true),
        kids:o=>{for(const g of worn)o.out.push({key:key+'/g/'+g.id,label:g.name||g.type,icon:'Shirt',depth:depth+1,eye:g.visible!==false,
          toggle:()=>ctx.edit(s=>{const w=s.wardrobe.items.find(i=>i.id===g.id);w.visible=w.visible===false})})}})
    }else{
      const groups=new Map()
      item.node.traverse(o=>{if(o.isMesh){const g=groupOf(o);if(!groups.has(g))groups.set(g,[]);groups.get(g).push(o)}})
      for(const [name,meshes] of groups)out.push({key:key+'/'+name,label:name==='Body'||item.a.kind!=='prop'?name:'Meshes',icon:partIcon[name],depth,
        eye:meshes.some(m=>m.visible),toggle:()=>cast.togglePart(item,meshes.map(m=>m.name)),
        kids:o=>{for(const m of meshes)o.out.push({key:key+'/m/'+m.name,label:m.name||'Mesh',icon:'Layers',depth:depth+1,eye:m.visible,
          mark:'part:'+item.a.id+':'+m.name,toggle:()=>cast.togglePart(item,m.name),pick:()=>ctx.inspector.select(partProperties(cast,item,m),{reveal:true})})}})
    }
    out.push({key:key+'/collider',label:'Collider',icon:'CircleDot',depth,eye:item.a.collide,eyeTitle:'Collides with others',
      toggle:()=>cast.edit(()=>{item.a.collide=!item.a.collide})})
  }
  function build(){
    const out=[],all=cast.scene.all()
    function expand(row){
      out.push(row)
      if(row.kids&&open.has(row.key)){
        const inner=[];row.kids({row,out:inner})
        for(const next of inner)expand(next)
      }
    }
    function entity(item,depth){
      const children=all.filter(i=>i.a.parent===item.a.id)
      expand({key:'entity:'+item.a.id,mark:'entity:'+item.a.id,item,label:cast.nameOf(item),icon:entityIcon[item.a.kind],depth,
        note:item===cast.lead?'editing':'',eye:item.a.visible,toggle:()=>cast.toggleVisible([item]),lock:item.a.locked,
        kids:o=>parts(o.row,item,depth+1,o.out)})
      for(const child of children)entity(child,depth+1)
    }
    if(ctx.s?.engine==='epic')for(const item of all)if(!item.a.parent)entity(item,0)
    out.push({key:'camera',label:'Studio camera',icon:'Camera',depth:0,mark:'viewport',pick:()=>ctx.graphics()},
      {key:'light',label:'Studio lighting',icon:'Sun',depth:0,pick:()=>ctx.switchTab('Style',true,'Scene')})
    return out
  }
  function flip(row){open.has(row.key)?open.delete(row.key):open.add(row.key);refresh()}
  const marked=row=>row.item?cast.isSelected(row.item.a.id):!!row.mark&&row.mark===ctx.inspector.selection?.key
  function pick(row,e={}){
    if(ctx.loading)return
    if(row.item){
      if(e.shiftKey&&cast.primary()){
        // Range over the visible entity rows, like a file list.
        const items=rows.filter(r=>r.item),a=items.findIndex(r=>r.item===cast.primary()),b=items.indexOf(row)
        for(const r of items.slice(Math.min(a,b),Math.max(a,b)+1))if(!cast.isSelected(r.item.a.id))cast.select(r.item,{toggle:true})
        return
      }
      return cast.select(row.item,{toggle:e.ctrlKey||e.metaKey})
    }
    row.pick?.()
    refresh()
  }
  function rename(row,label){
    const input=attr(h('input','outliner-name'),{'aria-label':'Name',maxlength:'100'})
    input.value=row.label
    let done=false
    const finish=keep=>{if(done)return;done=true;signature='';input.replaceWith(label);if(keep)cast.rename(row.item,input.value);refresh()}
    input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')finish(true);if(e.key==='Escape')finish(false)}
    input.onblur=()=>finish(true)
    input.onclick=e=>e.stopPropagation()
    label.replaceWith(input);input.focus();input.select()
  }
  function draw(row){
    const arrow=row.kids?tool(open.has(row.key)?'ChevronDown':'ChevronRight',open.has(row.key)?'Collapse':'Expand',e=>{e.stopPropagation();flip(row)},'outliner-arrow'):span('outliner-arrow')
    const label=span('outliner-label',row.label)
    const el=attr(div('outliner-row',arrow,icon(row.icon,14),label,row.note&&span('outliner-note',row.note)),
      {role:'treeitem','aria-selected':String(marked(row)),'aria-level':String(row.depth+1),'data-key':row.key})
    if(row.kids)el.setAttribute('aria-expanded',String(open.has(row.key)))
    el.style.paddingLeft=6+row.depth*13+'px'
    if(row.item)el.append(tool(row.lock?'LockKeyhole':'LockKeyholeOpen',row.lock?'Unlock':'Lock transform',e=>{
      e.stopPropagation();cast.edit(()=>{row.item.a.locked=!row.item.a.locked})},'outliner-toggle'+(row.lock?' on':'')))
    if(row.toggle)el.append(tool(row.eye?'Eye':'EyeOff',row.eyeTitle??(row.eye?'Hide':'Show'),e=>{e.stopPropagation();row.toggle()},'outliner-toggle'+(row.eye?'':' off')))
    el.onclick=e=>pick(row,e)
    if(row.item){
      label.ondblclick=e=>{e.stopPropagation();rename(row,label)}
      el.draggable=true
      el.ondragstart=e=>{e.dataTransfer.setData('application/x-humanoit-entity',row.item.a.id);e.dataTransfer.effectAllowed='move'}
      el.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-humanoit-entity')){e.preventDefault();e.stopPropagation()}}
      el.ondrop=e=>drop(e,row.item)
      el.oncontextmenu=e=>{
        e.preventDefault();if(!cast.isSelected(row.item.a.id))cast.select(row.item)
        ctx.popup(el,[
          ...(row.item.a.kind==='native'&&row.item!==cast.lead?[['Edit this character','UserRound',()=>cast.editCharacter(row.item)],null]:[]),
          ['Rename','FileText',()=>rename(row,list.querySelector('[data-key="'+row.key+'"] .outliner-label'))],
          ['Duplicate','Copy',()=>cast.duplicate()],['Frame','Focus',()=>cast.frame()],
          ...(row.item.a.parent?[['Clear parent','Unlink',()=>cast.setParent(row.item,null)]]:[]),
          null,['Delete','Trash2',()=>cast.remove(),'','danger']])
      }
    }
    return el
  }
  function drop(e,parent){
    const item=cast.scene.find(e.dataTransfer.getData('application/x-humanoit-entity'))
    if(!item)return
    e.preventDefault();e.stopPropagation()
    if(item!==parent&&(item.a.parent??null)!==(parent?.a.id??null))cast.setParent(item,parent)
  }
  list.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-humanoit-entity')){e.preventDefault();e.stopPropagation()}}
  list.ondrop=e=>drop(e,null)
  list.onkeydown=e=>{
    if(e.target!==list||e.ctrlKey||e.metaKey)return
    const at=rows.findIndex(marked)
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      const dir=e.key==='ArrowDown'?1:-1
      for(let i=at+dir;i>=0&&i<rows.length;i+=dir)if(rows[i].item){pick(rows[i]);break}
    }else if(e.key==='ArrowRight'&&rows[at]?.kids&&!open.has(rows[at].key))flip(rows[at])
    else if(e.key==='ArrowLeft'&&open.has(rows[at]?.key))flip(rows[at])
    else if(e.key==='Delete')cast.remove()
    else if(e.key==='F2'&&rows[at]?.item)rename(rows[at],list.children[at].querySelector('.outliner-label'))
    else return
    e.preventDefault();e.stopPropagation()
  }
  function refresh(){
    if(list.querySelector('.outliner-name'))return
    rows=build()
    const next=JSON.stringify(rows.map(r=>[r.key,r.label,r.depth,r.eye,r.lock,r.note,!!r.kids&&open.has(r.key),marked(r)]))
    copy.disabled=trash.disabled=!cast.primary()
    if(next===signature)return
    signature=next
    const top=list.scrollTop
    list.replaceChildren(...rows.map(draw))
    list.scrollTop=top
  }
  cast.onChange(refresh)
  return {root,refresh}
}
export function addItems(ctx){
  const {cast}=ctx
  return [['Amos Thorne, ready to play','Play',()=>cast.loadCharacter('amos')],['Female base character','UserRound',()=>cast.addCharacter('female')],['Male base character','UserRound',()=>cast.addCharacter('male')],
    ['Copy of current character','Copy',()=>cast.duplicate([cast.lead])],null,['Import GLB…','FileUp',()=>cast.importFile()]]
}
