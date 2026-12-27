import {attr,button,div,h,pressed} from './ui.js'
import {workspaces} from './workspaces.js'
import {propertyInspector} from './inspector.js'
import {handle} from './nixie/panels.js'
import {pref} from './preferences.js'

export function sections(nav,list,select){
  nav.replaceChildren()
  // Startup shows the first workspace before any character file is ready.
  for(const page of select?list:workspaces[0].pages){
    const btn=button(page.label,select?()=>select(page):null,page.icon,'library-entry mode',page.label)
    btn.dataset.id=page.id
    btn.setAttribute('aria-label',page.label)
    if(!select){
      btn.disabled=true
      pressed(btn,page.label==='Body')
    }
    nav.append(btn)
  }
}

// The frame has no model imports. The editor binds its tools to these same
// panels after the character files are available.
let opening
export function editorFrame(ctx){
  const frame=opening??createFrame()
  if(!ctx){
    opening=frame
    return frame
  }
  opening=null
  frame.inspector.bind(ctx)
  frame.stage.replaceChildren()
  frame.editor.replaceChildren()
  frame.presetPane.hidden=false
  frame.root.classList.remove('opening')
  return frame
}

function createFrame(){
  const root=document.querySelector('#app')
  root.classList.add('pg-editor-shell')
  const header=h('header','topbar')
  const nav=attr(h('nav','library-rail mode-tabs'),{'aria-label':'Editor sections'})
  const editor=attr(div('tool-panel'),{'aria-label':'Tool controls',role:'region'})
  const presets=div('library-content')
  const presetPane=div('library-pane',presets)
  const gallery=attr(h('aside','gallery pg-particle-panel',nav,presetPane,editor),{'aria-label':'Character editor'})
  gallery.classList.toggle('collapsed',pref('toolsCollapsed',false))
  const inspector=propertyInspector()
  const stage=h('section','stage pg-scene')
  const shade=div('scrim')
  const layout=div('workspace',gallery,handle(root,gallery,true,'tools'),stage,handle(root,inspector.root,false,'properties'),inspector.root,shade)
  return {root,header,nav,editor,presets,presetPane,gallery,inspector,stage,shade,layout}
}
