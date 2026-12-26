import {reconstruct} from './video.js'

export function createMocapWorkspace({apply,processVideo=reconstruct}={}){
  const root=document.createElement('section')
  root.className='mocap-workspace'
  root.innerHTML=`
    <header class="mocap-header"><h2>RGB Motion Capture</h2><p>Humanoit Motion Studio</p></header>
    <div class="mocap-status" role="status"></div>
    <div class="mocap-controls">
      <label>Import source video <input type="file" accept="video/*" data-video-input></label>
      <label>Sample rate <select><option>15</option><option>24</option><option>30</option></select> fps</label>
      <label><input type="checkbox" data-body checked> Body</label>
      <label><input type="checkbox" data-face> Facial expressions</label>
    </div>
    <video controls playsinline preload="auto" data-preview></video>
    <div class="mocap-actions">
      <button data-play>Play</button><button data-pause>Pause</button>
      <button data-reset>Restart</button><button data-clear>Clear</button>
      <button data-run>Track motion</button><button data-cancel>Cancel</button>
      <button data-apply>Add to session library and preview</button>
    </div>
    <footer>MediaPipe · one performer · up to 2 minutes. Uses verified local packages. No finger or root tracking. Toyxyz is not connected.</footer>`
  const get=k=>root.querySelector('[data-'+k+']')
  const video=get('preview'),input=get('video-input'),status=root.querySelector('[role=status]')
  const life=new AbortController()
  let url,job,result,version=0
  function sync(message){
    if(message)status.textContent=message
    video.controls=!job
    for(const control of root.querySelectorAll('input,select,button'))control.disabled=!!job
    for(const key of ['play','pause','reset','run'])get(key).disabled=!!job||!url
    get('cancel').disabled=!job
    get('apply').disabled=!result||!!job
    get('clear').disabled=!url
  }
  function cancel(){
    version++
    video.pause()
    job?.abort()
    job=null
    sync('Tracking cancelled.')
  }
  function clearVideo(){
    cancel()
    result=null
    video.srcObject?.getTracks().forEach(t=>t.stop())
    video.srcObject=null
    video.removeAttribute('src')
    video.load()
    if(url)URL.revokeObjectURL(url)
    url=null
    input.value=''
    sync('Choose a local video.')
  }
  function on(el,type,fn){el.addEventListener(type,fn,{signal:life.signal})}
  on(input,'change',()=>{
    const file=input.files?.[0]
    if(!file)return
    clearVideo()
    video.src=url=URL.createObjectURL(file)
    sync(file.name)
  })
  on(get('play'),'click',async()=>{
    const token=version
    try{await video.play()}catch(e){if(version===token)sync(e.message)}
  })
  on(get('pause'),'click',()=>video.pause())
  on(get('reset'),'click',()=>{video.currentTime=0})
  on(get('clear'),'click',clearVideo)
  on(get('cancel'),'click',cancel)
  on(video,'error',()=>{if(url&&video.error){cancel();sync('Unsupported or unreadable video.')}})
  on(root.querySelector('.mocap-controls'),'change',()=>{result=null;sync()})
  on(get('apply'),'click',()=>{if(result)apply(result)})
  on(get('run'),'click',async()=>{
    video.pause()
    const token=++version,signal=(job=new AbortController()).signal
    const progress=text=>{if(version===token)sync(text)}
    result=null
    progress('Preparing video…')
    try{
      const take=await processVideo(video,{signal,progress,body:get('body').checked,face:get('face').checked,fps:+root.querySelector('select').value})
      if(token!==version)return
      result=take
      progress('Ready · '+take.frames.length+' samples · body '+take.poses+' · face '+take.expressions)
    }catch(e){progress(e.message)}
    finally{if(token===version){job=null;sync()}}
  })
  on(document,'visibilitychange',()=>{if(document.hidden){video.pause();if(job)cancel()}})
  on(window,'pagehide',dispose)
  function dispose(){if(!life.signal.aborted){life.abort();clearVideo()}}
  sync('Choose a local video.')
  return {root,dispose,get disposed(){return life.signal.aborted}}
}
