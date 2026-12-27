import {button,choose,div,download,h,info,readFile,row,select,slug,span,titleRow,toggle} from '../ui.js'
import {facialMapping} from '../play-face-map.js'
import {reconstruct} from './video.js'
import {readTake,trimTake,writeTake} from './take.js'
import {defaults,headTurn,keyed,partOf} from './performance.js'
import {drawLanes,drawOverlay,drawSkeletons,drawWave,pictureBox} from './monitor.js'
import {limbFigure} from './figure.js'
import {engineChoices,engines,saveEngine,savedEngine} from './engines.js'
import {liftTake} from './lift.js'
import {extractSound,peaks} from './sound.js'
import {takeBVH} from './characters.js'
import {videoClip} from './clip.js'

// What each mode looks for in the video, and which parts of the character move.
const modes={
  full:['Full performance with sound',{body:1,hands:1,face:1},{},true],
  capture:['Full performance',{body:1,hands:1,face:1},{}],
  body:['Full body',{body:1},{}],
  bodyHands:['Full body and hands',{body:1,hands:1},{}],
  bodyFace:['Full body and face',{body:1,face:1},{}],
  upper:['Upper body',{body:1,hands:1,face:1},{legs:false}],
  still:['Still body, animated face',{body:1,face:1},{body:false,legs:false,hands:false}],
  headFace:['Head and face close-up',{face:1},{body:false,legs:false,hands:false}],
  face:['Face close-up',{face:1},{body:false,legs:false,hands:false,head:false}],
  hands:['Hands only',{body:1,hands:1},{body:false,legs:false,head:false,face:false}]
}
const partNames={body:'Body and arms',legs:'Legs and travel',hands:'Hands',head:'Head and neck',face:'Face'}
const nice=n=>n.replace(/_0?(\d)/,' $1').replace(/_l$/,' left').replace(/_r$/,' right').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^./,c=>c.toUpperCase())
const fixable=/^(pelvis|spine_0[135]|neck_01|head|(clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball|(thumb|index|middle|ring|pinky)_0[123])_[lr])$/

// One page for every way of recording a performance. The video is the clock.
// The character in the viewport follows it, so all three can be compared.
export function createMocapWorkspace(ctx){
  const video=h('video'),overlay=h('canvas','mocap-overlay'),screen=div('mocap-screen',video,overlay)
  const solo=h('canvas','mocap-solo'),lanes=h('canvas','mocap-lanes'),wave=h('canvas','mocap-wave')
  video.playsInline=true;video.preload='auto'
  const view={body:true,hands:true,face:true,mesh:false,eyes:true,head:true,confidence:true,source:true,target:true,mirror:false,color:'original'}
  let url,file,name='',mode='full',engine=savedEngine(),fps=30,mirrored=false,wide=true,turn=.5
  let job,progress=0,message='Choose a video, record one, or open a saved take.',problem=false
  let id=null,take=null,lifted=null,clip=null,raw=false,peak=null,recorder=null,serial=0
  // The person clicked on, {time,x,y}, and the body's outline in every frame.
  let chosen=null,figures=[]
  let raf=0,selection='upperarm_l',root=null,refreshers=[],past=[],future=[]
  const monitor=div('mocap-monitor'),laneNames=div('mocap-lane-names')
  const slider=h('input','mocap-time');slider.type='range';slider.min=0;slider.step='any';slider.setAttribute('aria-label','Performance time')
  const clock=span('mocap-clock'),playButton=button('Play',()=>playPause(),'Play','primary')
  const length=()=>take?.length??(Number.isFinite(video.duration)?video.duration:0)
  // A take opened from a file has no video, so it keeps its own time.
  let own=0,ownPlaying=false,ownLast=0,rate=1
  const time=()=>url?Math.min(video.currentTime,length()):own
  const playing=()=>url?!video.paused&&!video.ended:ownPlaying
  const frameAt=t=>take?Math.min(take.frames.length-1,Math.max(0,Math.round(t*take.fps))):0
  const say=(text,bad=false)=>{message=text;problem=bad;paint()}

  // ---- playback
  function seek(t){
    t=Math.min(Math.max(0,t),Math.max(0,length()-(take?.5/take.fps:0)))
    if(url)video.currentTime=t+.001;else own=t
    follow()
  }
  function pause(){video.pause();ownPlaying=false;paint()}
  function playPause(){
    if(job||!length())return
    if(playing())return pause()
    if(time()>=length()-.05)seek(0)
    if(url){video.playbackRate=rate;video.play().catch(e=>say(e.message,true))}
    else{ownPlaying=true;ownLast=performance.now()}
    loop()
  }
  function step(n){pause();if(take)seek((frameAt(time())+n)/take.fps);else seek(time()+n/30)}
  function loop(){
    cancelAnimationFrame(raf)
    raf=requestAnimationFrame(now=>{
      if(!root?.isConnected)return
      if(ownPlaying){own+=(now-ownLast)/1000*rate;ownLast=now;if(own>=length()){own=0}}
      follow()
      if(playing())loop();else paint()
    })
  }
  // Move the character and redraw every monitor for the current instant.
  function follow(){
    if(take&&!job){
      const entry={label:name,take}
      ctx.motion.perform(id,entry,Math.min(time(),take.length),clip)
      accompany()
    }
    draw()
  }
  // Keep a character who walks off in the middle of the view.
  let place=null,home=null
  function accompany(){
    const p=take.body&&ctx.motion.active&&ctx.motion.joint('pelvis')
    if(!p)return
    home??=[p[0],p[2]]
    if(place)ctx.view.shift(p[0]-place[0],p[2]-place[1])
    place=[p[0],p[2]]
  }
  // The outline of the body model, or of the landmarks where there is none.
  const figureOf=(row,i)=>view.color==='original'||!url?null:figures[i]??(row?.image?limbFigure(row.image,video.videoWidth/video.videoHeight):null)
  const canChoose=()=>url&&!job&&!recorder&&modes[mode][1].body&&video.videoWidth>0
  // A click on the video names the performer to follow.
  screen.onclick=e=>{
    if(!canChoose())return
    const r=screen.getBoundingClientRect(),box=pictureBox(r.width,r.height,video.videoWidth/video.videoHeight),x=(e.clientX-r.left-box.x)/box.w,y=(e.clientY-r.top-box.y)/box.h
    if(x<0||x>1||y<0||y>1)return
    pause();chosen={time:time(),x:view.mirror?1-x:x,y}
    say('Character chosen at '+chosen.time.toFixed(2)+' s. '+(take?'Track again':'Track the performance')+' to follow only them.');ctx.panel(true)
  }
  function draw(){
    const t=time(),i=frameAt(t),row=take?.frames[i]
    // The mark belongs to the picture that was clicked.
    const mark=chosen&&!job&&Math.abs(t-chosen.time)<.5/fps+.02?chosen:null
    drawOverlay(overlay,video,row&&{...row,head:headTurn(row)},{...view,target:mark,figure:figureOf(row,i),aspect:take?.aspect||video.videoWidth/video.videoHeight})
    solo.hidden=!take?.body||!(view.source||view.target)
    if(!solo.hidden)drawSkeletons(solo,{points:lifted?.[i]?.points,joints:ctx.motion.active?n=>ctx.motion.joint(n):null,angle:turn,show:view})
    if(take){drawLanes(lanes,quality(),take.length?t/take.length:0);if(peak)drawWave(wave,peak,take.length,take.sound.offset,t/take.length)}
    slider.max=length()||1;slider.value=t;slider.style.setProperty('--progress',(length()?100*t/length():0)+'%')
    clock.textContent=t.toFixed(2)+' / '+length().toFixed(2)+' s'+(take?' · frame '+(i+1)+' of '+take.frames.length:'')
  }
  let known,laneList=[]
  // Worst state of each part per frame, from the last solve.
  function quality(){
    const solution=clip?.solution
    if(known===solution&&laneList.length)return laneList
    known=solution;laneList=[]
    const n=take.frames.length,worst=test=>{const names=solution?.names.filter(test)??[];return names.length&&Uint8Array.from({length:n},(_,i)=>Math.min(...names.map(k=>solution.states.get(k)[i])))}
    for(const [label,test] of [['Body',v=>/^(pelvis|upperarm|lowerarm)/.test(v)],['Legs',v=>/^(thigh|calf|foot)/.test(v)],['Left hand',v=>/^(index|middle)_.*_l$/.test(v)],['Right hand',v=>/^(index|middle)_.*_r$/.test(v)]]){
      const state=worst(test);if(state)laneList.push({label,state})
    }
    if(take.face)laneList.push({label:'Face',state:clip.expression.state})
    laneNames.replaceChildren(...laneList.map(l=>span('',l.label)))
    lanes.style.height=14*laneList.length+'px'
    return laneList
  }

  // ---- the take being edited
  const edits=()=>JSON.stringify({settings:take.settings??{},fixes:take.fixes??{},neutral:take.neutral??null,level:take.level??null,offset:take.sound?.offset,volume:take.sound?.volume})
  function restore(text){
    const {offset,volume,...rest}=JSON.parse(text)
    use({...take,...rest,...(take.sound?{sound:{...take.sound,offset,volume}}:{})})
  }
  function change(fn,remember=true){
    if(remember){past.push(edits());if(past.length>100)past.shift();future=[]}
    const next=structuredClone({settings:take.settings??{},fixes:take.fixes??{},neutral:take.neutral??null,level:take.level??null})
    const draft={...take,...next,sound:take.sound&&{...take.sound}}
    fn(draft)
    for(const [k,keys] of Object.entries(draft.fixes))if(!keys.length)delete draft.fixes[k]
    use(draft)
  }
  function undo(){if(past.length){future.push(edits());restore(past.pop())}}
  function redo(){if(future.length){past.push(edits());restore(future.pop())}}
  function use(next){
    take=next;clip=Object.assign(videoClip(take,{raw}),{label:name})
    ctx.cast?.setTake(id,{label:name,take})
    follow();paint()
  }
  function open(newId,entry,keep=false){
    if(!keep)clearVideo()
    // Controls on screen belong to the previous take.
    refreshers=[]
    id=newId;name=entry.label;past=[];future=[];raw=false;known=null;laneList=[]
    take=entry.take;lifted=take.body?liftTake(take):null
    peak=take.sound?peaks(take.sound,300):null
    clip=Object.assign(videoClip(take),{label:name})
    ctx.cast?.setTake(id,{label:name,take})
    say(summary())
    if(!root?.isConnected)return
    ctx.panel(true)
    // Leave room for the monitor beside the whole character.
    place=home=null
    if(wide){
      // The middle of what the monitor leaves free, not of the whole view.
      ctx.focus(take.body?'far':'head',false)
      const host=document.querySelector('#app .viewport')
      if(url&&host)ctx.view.pan(Math.min(.38*host.clientWidth,460)/2+6,0)
    }
    seek(0)
  }
  function summary(){
    const n=take.frames.length,count=fn=>take.frames.filter(fn).length,list=[]
    if(take.body)list.push(['body',count(r=>r.points)])
    if(take.hands)for(const [s,w] of [['l','left hand'],['r','right hand']])list.push([w,count(r=>r.hands?.[s]&&r.hands[s].trusted!==false&&r.hands[s].score>=.6)])
    if(take.face)list.push(['face',count(r=>r.scores&&Object.keys(r.scores).length)])
    return n+' frames. Usable: '+list.map(([k,v])=>k+' '+Math.round(100*v/n)+'%').join(', ')+'.'
  }

  // ---- sources
  function clearVideo(){
    cancel();video.pause();ownPlaying=false;own=0
    video.removeAttribute('src');video.load()
    if(url)URL.revokeObjectURL(url)
    url=file=chosen=null;figures=[];overlay.getContext('2d').clearRect(0,0,overlay.width,overlay.height)
  }
  function load(source,label){
    clearVideo();refreshers=[];take=clip=lifted=peak=id=null;laneList=[]
    file=source;name=label
    video.src=url=URL.createObjectURL(source)
    say('Loading '+label+'…');ctx.panel(true)
  }
  video.onloadeddata=()=>{
    if(video.srcObject)return
    // Browser recordings do not store their length. Seeking past the end finds it.
    if(video.duration===Infinity){video.ondurationchange=()=>{if(Number.isFinite(video.duration)){video.ondurationchange=null;video.currentTime=0;paint()}};video.currentTime=1e7}
    if(!take&&!job)say(name+' is ready. Track it to create a performance.')
  }
  video.onseeked=video.onpause=()=>{if(!job&&root?.isConnected)follow()}
  video.onerror=()=>{if(url){cancel();say('This video cannot be read here. Try MP4 (H.264) or WebM.',true)}}
  async function record(){
    if(recorder){recorder.stop();return}
    let stream
    try{
      stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:720}},audio:!!modes[mode][3]})
    }catch(e){return say('Camera unavailable: '+e.message,true)}
    clearVideo();refreshers=[];take=clip=lifted=peak=id=null;laneList=[]
    const chunks=[],type=['video/webm;codecs=vp9,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))
    const current=recorder=new MediaRecorder(stream,type?{mimeType:type,videoBitsPerSecond:8e6}:{})
    video.srcObject=stream;video.muted=true;video.play().catch(()=>{})
    const timer=setTimeout(()=>current.state==='recording'&&current.stop(),119000)
    current.ondataavailable=e=>chunks.push(e.data)
    current.onstop=()=>{
      clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());video.srcObject=null;video.muted=false;recorder=null
      if(current.discard){if(root?.isConnected)ctx.panel(true);return}
      load(new Blob(chunks,{type:type??'video/webm'}),'Camera recording '+(++serial))
    }
    current.start(500);say('Recording. Stand so your whole performance stays in the picture.');ctx.panel(true)
  }
  function cancel(){job?.abort();job=null;progress=0;if(recorder){recorder.discard=true;recorder.stop()}}
  async function run(){
    if(!url||job)return
    pause()
    const token=job=new AbortController(),[,parts,tracks,wantsSound]=modes[mode]
    const target=file
    refreshers=[];take=clip=lifted=peak=null;figures=[];laneList=[];say('Preparing…');ctx.panel(true)
    try{
      const result=await reconstruct(video,{...parts,rgb:mode!=='hands'&&engine!=='landmarks'&&engine,fps,target:parts.body?chosen:null,onFigure(figure,i){figures[i]=figure},signal:token.signal,progress(text,done){progress=done;message=text;paintStatus()},
        // Show real results as they arrive, on the frame they belong to.
        onFrame(row,i){drawOverlay(overlay,video,{...row,head:headTurn(row)},{...view,figure:figureOf(row,i),aspect:video.videoWidth/video.videoHeight})}})
      token.signal.throwIfAborted()
      const sound=wantsSound?await extractSound(target):null
      if(job!==token)return
      job=null
      const label=name.replace(/\.[a-z0-9]+$/i,'').slice(0,100)||'Performance'
      const done={...result,head:result.face,frames:mirrored?result.frames.map(r=>({...r,swap:true})):result.frames,
        settings:{...defaults,tracks:{...defaults.tracks,...tracks}},fixes:{},neutral:null,level:null,sound}
      open('video-'+Date.now().toString(36),{label,take:done},true)
      const notes=parts.body?['Body tracked with '+engines[engine]+'.'+(engine==='instantFine'?' Noncommercial use only.':'')]:[]
      if(result.skipped.includes('hands'))notes.push('Hands were not tracked because the hand package is not installed.')
      if(wantsSound&&!sound)notes.push('This video has no sound track.')
      if(notes.length)say(message+' '+notes.join(' '),result.skipped.length>0)
    }catch(e){
      if(job===token||!job){job=null;progress=0;say(e.name==='AbortError'?'Tracking cancelled.':e.message,e.name!=='AbortError');ctx.panel(true)}
    }
  }

  // ---- output
  const rig=()=>ctx.runtime.root
  const everyone=()=>[['','Choose…'],...(ctx.cast?.scene.all()??[]).filter(i=>i===ctx.cast.lead||i.asset?.rigged).map(i=>[i.a.id,ctx.cast.nameOf(i)+(i===ctx.cast.lead?' (open)':'')])]
  function give(who){
    const item=ctx.cast.scene.find(who)
    if(!item)return
    try{
      const {missing,unsupported}=ctx.cast.applyTake(id,item)
      const notes=[missing.length&&'No bones for '+missing.map(nice).join(', ')+'.',unsupported.length&&take.face&&'No face controls for '+unsupported.length+' expressions.'].filter(Boolean)
      say(ctx.cast.nameOf(item)+' now performs this take. Press play in Scene to see everyone together. '+notes.join(' '),!!missing.length)
    }catch(e){say(e.message,true)}
  }
  const save=withSound=>download(writeTake(withSound?take:{...take,sound:null}),slug(name)+'.uhtake','application/json').catch(e=>say(e.message,true))
  // The file holds this character's bone lengths, so its export terms apply.
  const bvh=()=>download(takeBVH(take,rig(),ctx.model.rest),slug(name)+'.bvh','text/plain',{covered:true}).catch(e=>say(e.message,true))

  // ---- panel
  const status=div('mocap-status'),bar=div('mocap-bar',span(''))
  status.setAttribute('role','status')
  function paintStatus(){
    status.textContent=message;status.classList.toggle('bad',problem)
    bar.hidden=!job;bar.firstChild.style.width=Math.round(100*progress)+'%'
  }
  function paint(){
    paintStatus()
    playButton.lastChild.textContent=playing()?'Pause':'Play'
    playButton.disabled=slider.disabled=!!job||!length()
    for(const fn of refreshers)fn()
    if(root?.isConnected)draw()
  }
  const live=(el,fn)=>{refreshers.push(()=>fn(el));return el}
  function range(label,min,max,stepSize,read,write,unit=v=>Math.round(100*v)+'%'){
    const input=h('input'),out=span('number');input.type='range';Object.assign(input,{min,max,step:stepSize});input.setAttribute('aria-label',label)
    let first=true
    input.oninput=()=>{const v=+input.value;out.textContent=unit(v);write(v,first);first=false}
    input.onchange=()=>{first=true}
    live(input,()=>{if(document.activeElement!==input||first){input.value=read();out.textContent=unit(+input.value)}})
    return div('mocap-range',row(label,out),input)
  }
  const setting=k=>({...defaults,...take.settings})[k]
  const set=(k,v,remember=true)=>change(d=>{d.settings={...defaults,...d.settings,[k]:v}},remember)
  function sourceBox(){
    const area=div('pad stack')
    area.append(div('split',button('Import video',async()=>{const f=await readFile('video/*');if(f)load(f,f.name)},'FileUp','secondary fill'),
        live(button('Record',record,'Camera','secondary fill'),b=>{b.lastChild.textContent=recorder?'Stop recording':'Record';b.disabled=!!job})),
      row('Capture',select('Capture mode',Object.entries(modes).map(([k,[label]])=>[k,label]),mode,v=>{mode=v;ctx.panel(true)})),
      ...mode==='hands'?[h('p','hint','Hands are tracked with MediaPipe. RGB MoCap cannot see fingers.')]:!modes[mode][1].body?[]:[row('Body tracking',select('Body tracking',engineChoices,engine,v=>{engine=saveEngine(v);ctx.panel(true)})),
        ...engine!=='landmarks'?[h('p','hint',(engine==='instantFine'?'Closest on arms and legs, but its publisher allows noncommercial use only. ':'RGB MoCap follows the body on its own. ')+'It cannot see fingers'+(modes[mode][1].face?', and expressions come from the face tracker':'')+'.')]:[]],
      row('Samples per second',choose('Samples per second',[[15,'15'],[24,'24'],[30,'30']],fps,v=>{fps=v;ctx.panel(true)})),
      toggle('Video is mirrored',mirrored,v=>{mirrored=v;if(take)use({...take,frames:take.frames.map(r=>({...r,swap:v}))})}),
      live(button('Track performance',()=>job?(cancel(),say('Tracking cancelled.')):run(),'ScanLine','primary fill'),b=>{b.lastChild.textContent=job?'Cancel':take&&url?'Track again':'Track performance';b.disabled=!url||!!recorder}),
      bar,status,
      button('Open recording (.uhtake)',async()=>{const f=await readFile('.uhtake');if(f)try{open('file-'+Date.now().toString(36),{label:f.name.replace(/\.uhtake$/i,'').slice(0,100),take:readTake(await f.arrayBuffer())})}catch(e){say(e.message,true)}},'FolderOpen','link'))
    return area
  }
  function monitorBox(){
    const t=(k,label)=>toggle(label,view[k],v=>{view[k]=v;draw()})
    const rows=[screen]
    if(take?.body)rows.push(solo)
    monitor.replaceChildren(...rows)
    screen.classList.toggle('choose',!!canChoose());screen.title=canChoose()?'Click the character to follow':''
    const lanesOn=take&&(quality(),true)
    const box=div('mocap-transport',slider,lanesOn?div('mocap-tracks',laneNames,lanes):null,peak?wave:null,
      div('split',clock,select('Playback speed',[[.25,'0.25×'],[.5,'0.5×'],[1,'1×'],[2,'2×']],rate,v=>{rate=+v;video.playbackRate=rate},'slim')),
      div('mocap-buttons',button('',()=>step(-1),'ChevronLeft','secondary','Previous frame'),playButton,button('',()=>step(1),'ChevronRight','secondary','Next frame'),
        button(wide?'In panel':'Beside character',()=>{wide=!wide;ctx.panel(true)},'Columns2','secondary')))
    if(lanesOn)box.append(div('mocap-key',...[['#3f9c8c','Tracked'],['#e3b35f','Filled in'],['#a86f3c','Held'],['#f0776c','Lost']].map(([c,l])=>{const s=span('',l);s.style.setProperty('--c',c);return s})))
    const toggles=h('details','mocap-view',h('summary','','Overlays'),div('mocap-toggles',t('body','Body skeleton'),t('hands','Hand skeletons'),t('face','Face landmarks'),t('mesh','Face mesh'),t('eyes','Eyes'),t('head','Head direction'),t('confidence','Color by confidence'),t('source','Reconstructed 3D'),t('target','Character skeleton'),
      toggle('Mirror view',view.mirror,v=>{view.mirror=v;video.classList.toggle('mirror',v);draw()})),
      take?.body?range('Turn 3D view',-3.14,3.14,.01,()=>turn,v=>{turn=v;draw()},v=>Math.round(v*57.3)+'°'):null)
    const colors=url?div('pad stack',row('Video view',select('Video view',[['original','Original'],['highlight','Highlight character'],['parts','Body colors']],view.color,v=>{view.color=v;ctx.panel(true)})),
      view.color!=='original'?h('p','hint',(take?.body||job?'Only the view changes, never your video. ':'Colors appear once the performance is tracked. ')+'The view follows the tracked body, so loose clothes and props can stick out.'):null,
      modes[mode][1].body?row('Character',chosen?button('Follow automatically',()=>{chosen=null;say('The tracker finds the character by itself.');ctx.panel(true)},'X','secondary'):span('hint','Click them in the video')):null):null
    return [box,div('',colors,div('pad',toggles))]
  }
  function performanceBox(){
    const tracks=()=>({...defaults.tracks,...take.settings?.tracks}),map=facialMapping(rig()?.head?.rawControls??[])
    const has={body:take.body,legs:take.body,hands:take.hands,head:take.face||take.head||take.body,face:take.face}
    const area=div('pad stack',titleRow('Performance'),div('mocap-toggles',...Object.entries(partNames).filter(([k])=>has[k]).map(([k,label])=>live(toggle(label,tracks()[k],v=>set('tracks',{...tracks(),[k]:v})),el=>{el.querySelector('input').checked=tracks()[k]}))),
      live(toggle('Compare with raw tracking',raw,v=>{raw=v;use(take)}),el=>{el.querySelector('input').checked=raw}))
    if(take.body||take.hands)area.append(range('Smoothing',0,1,.05,()=>setting('smoothing'),(v,f)=>set('smoothing',v,f)))
    if(take.hands)area.append(range('Hand smoothing',0,1,.05,()=>setting('fingers'),(v,f)=>set('fingers',v,f)))
    if(take.body)area.append(range('Motion strength',0,1,.05,()=>setting('strength'),(v,f)=>set('strength',v,f)),
      live(toggle('Plant feet on the ground',setting('lock'),v=>set('lock',v)),el=>{el.querySelector('input').checked=setting('lock')}),
      live(toggle('Travel through the scene',setting('root')==='path',v=>set('root',v?'path':'place')),el=>{el.querySelector('input').checked=setting('root')==='path'}))
    if(take.face){
      const missing=clip.expression.names.filter(n=>!map.sources.has(n))
      area.append(range('Expression strength',0,2,.05,()=>setting('expression'),(v,f)=>set('expression',v,f)),
        div('split',button('Use as neutral face',()=>{
          const r=take.frames[frameAt(time())]
          if(!r.scores||!Object.keys(r.scores).length)return say('No face was tracked in this frame.',true)
          const {_neutral,...low}=r.scores
          change(d=>{d.neutral=low;d.level=take.body?null:headTurn(r)});say('Expressions now start from this frame.')
        },'Smile','secondary fill','Pick a frame where the performer is relaxed'),
        live(button('Clear',()=>change(d=>{d.neutral=null;d.level=null}),'X','secondary'),b=>{b.disabled=!take.neutral&&!take.level})),
        info(!map.count?'This character has no face controls. The face stays still.':missing.length?map.sources.size+' expressions drive this face. Not available on it: '+missing.map(nice).join(', ')+'.':'All tracked expressions drive this face.'))
    }
    return area
  }
  function correctionBox(){
    const names=[...(rig()?.jointNames??[])].filter(n=>fixable.test(n)),faces=take.face?clip.expression.names:[]
    if(!names.includes(selection)&&selection!=='root'&&!faces.includes(selection))selection=names[0]??faces[0]??'root'
    const picker=h('select');picker.setAttribute('aria-label','Part to correct')
    const groups=[['Whole character',['root','pelvis']],['Body',names.filter(n=>['body','head'].includes(partOf(n)))],['Legs and feet',names.filter(n=>partOf(n)==='legs'&&n!=='pelvis')],['Hands',names.filter(n=>partOf(n)==='hands')],['Face',faces]]
    for(const [label,list] of groups)if(list.length){const g=h('optgroup');g.label=label;for(const n of list)g.append(new Option(n==='root'?'Position':nice(n),n));picker.append(g)}
    picker.value=selection;picker.onchange=()=>{selection=picker.value;ctx.panel(true)}
    const single=faces.includes(selection),place=selection==='root',now=()=>Math.round(frameAt(time())/take.fps*1e4)/1e4
    const at=()=>keyed(take.fixes?.[selection],now())??(single?0:[0,0,0])
    const put=(value,remember)=>change(d=>{
      const keys=(d.fixes[selection]??[]).filter(k=>Math.abs(k.time-now())>.5/take.fps)
      keys.push({time:now(),value});keys.sort((a,b)=>a.time-b.time);d.fixes[selection]=keys
    },remember)
    const area=div('pad stack',titleRow('Corrections',live(button('',undo,'Undo2','tool','Undo correction'),b=>{b.disabled=!past.length}),live(button('',redo,'Redo2','tool','Redo correction'),b=>{b.disabled=!future.length})),
      row('Part',div('select',picker)))
    if(single)area.append(range('Amount',-1,1,.01,()=>at(),(v,f)=>put(v,f)))
    else ['X','Y','Z'].forEach((axis,i)=>area.append(range((place?['Sideways','Up','Forward']:['Bend','Turn','Tilt'])[i],place?-1:-120,place?1:120,place?.005:1,()=>at()[i],(v,f)=>{const next=[...at()];next[i]=v;put(next,f)},v=>place?(100*v).toFixed(1)+' cm':Math.round(v)+'°')))
    const list=live(div('mocap-keys'),el=>{
      const keys=take?.fixes?.[selection]??[]
      el.replaceChildren(...keys.map(k=>button(k.time.toFixed(2)+' s',()=>{pause();seek(k.time)},'','key'+(Math.abs(k.time-now())<.5/take.fps?' on':''))))
      if(!keys.length)el.append(info('Moving a slider sets a key at this frame. Corrections blend between keys.'))
    })
    area.append(list,div('split',button('Key original here',()=>put(single?0:[0,0,0],true),'Plus','secondary fill','Return to the tracked motion at this frame'),
      button('Remove key',()=>change(d=>{d.fixes[selection]=(d.fixes[selection]??[]).filter(k=>Math.abs(k.time-now())>.5/take.fps)}),'Trash2','secondary fill')),
      button('Reset all corrections',()=>change(d=>{d.fixes={}}),'RotateCcw','link'))
    return area
  }
  function soundBox(){
    const area=div('pad stack',titleRow('Sound'))
    if(!take.sound){area.append(info('No sound with this performance.'),button('Add sound file',async()=>{const f=await readFile('audio/*,video/*');if(!f)return;const s=await extractSound(f);if(!s)return say('No sound could be read from this file.',true);peak=peaks(s,300);use({...take,sound:s});ctx.panel(true)},'FileUp','secondary fill'));return area}
    const change_=(k,v,f)=>change(d=>{d.sound[k]=v},f)
    area.append(range('Starts at',-5,5,.01,()=>take.sound.offset,(v,f)=>change_('offset',v,f),v=>v.toFixed(2)+' s'),range('Volume',0,1,.05,()=>take.sound.volume,(v,f)=>change_('volume',v,f)),
      button('Remove sound',()=>{refreshers=[];peak=null;use({...take,sound:null});ctx.panel(true)},'X','link'))
    return area
  }
  function outputBox(){
    const n=take.frames.length,from=h('input'),to=h('input'),withSound=toggle('Include sound in the file',false,()=>{})
    for(const [el,v,label] of [[from,1,'First frame'],[to,n,'Last frame']]){Object.assign(el,{type:'number',min:1,max:n,value:v});el.setAttribute('aria-label',label)}
    const who=select('Character',everyone(),'',v=>{if(v)give(v)}),area=div('pad stack',titleRow('Use'))
    area.append(row('Apply to',who),row('Trim frames',div('split',from,to)),
      button('Trim to a new take',()=>{try{const cut=trimTake(take,+from.value-1,+to.value);open('trim-'+Date.now().toString(36),{label:(name+' trim').slice(0,100),take:cut})}catch(e){say(e.message,true)}},'Scissors','secondary fill'),
      take.sound?withSound:null,div('split',button('Save .uhtake',()=>save(withSound.querySelector('input').checked),'Save','secondary fill'),take.body||take.hands?button('Export BVH',bvh,'FileDown','secondary fill'):null))
    return area
  }
  function show(){
    refreshers=[]
    root=div('param-body mocap-workspace')
    root.append(sourceBox())
    const [transport,view_]=monitorBox()
    if(url||take){if(!wide)root.append(monitor);root.append(transport,view_)}
    if(take)root.append(performanceBox(),correctionBox(),soundBox(),outputBox())
    root.append(div('pad',info('One performer, up to two minutes. Everything runs on this computer. A single camera cannot measure depth well: film at a slight angle, with the whole body and both hands in the picture.')))
    screen.hidden=!url&&!video.srcObject
    queueMicrotask(()=>{
      if(!root.isConnected)return
      const host=document.querySelector('#app .viewport')
      if(wide&&(url||take||recorder))host?.append(monitor);else if(wide)monitor.remove()
      paint();if(take&&!job)follow()
    })
    return root
  }
  function suspend(){if(place)ctx.view.shift(home[0]-place[0],home[1]-place[1]);place=home=null;cancel();pause();cancelAnimationFrame(raf);monitor.remove();root=null}
  slider.oninput=()=>{const t=+slider.value;pause();seek(t)}
  lanes.onclick=e=>{pause();seek(take.length*e.offsetX/lanes.clientWidth)}
  new ResizeObserver(()=>{if(root?.isConnected)draw()}).observe(screen)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
  window.addEventListener('pagehide',suspend)
  return {show,open,suspend,load,get take(){return take},get busy(){return !!job}}
}
