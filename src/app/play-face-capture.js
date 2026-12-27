// The MediaPipe WASM loader registers ModuleFactory in a classic worker.
import workerUrl from './live-motion-worker.js?worker&url'
import {manualTongue,tongueControls} from './play-face-map.js'
import {headTracker} from './live-head.js'
import {FaceLandmarker} from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import {modelBytes} from './package-install.js'
import {bodyTracker,estimated} from './mocap/instant.js'
import {engineChoices,saveEngine,savedEngine} from './mocap/engines.js'
import {facialMapping,scoreMap,smoothScores} from './play-face-map.js'
import {h,div,span,row,select,toggle,button,info} from './ui.js'

export function playFaceCapture(){
  let model,stream,serial=0,active=false,busy=false,due=0,lastVideo=-1,lastGood=0,scores={},latest={},neutral={},device='',status='Camera off',rate=60,gain=1,smoothing=.22,swap=false,preview=true
  let recording,resolution=640
  function finishTake(){
    const take=recording
    recording=null
    if(take?.frames.length>1)take.save({frames:take.frames,length:take.frames.length/30,fps:30,body:take.body,face:true,head:true})
  }
  const head=headTracker(),tongue={}
  const body={enabled:false,engine:savedEngine(),metric:false,time:-Infinity,points:null,swap:false}
  let instant,tracker,instantBusy=false,instantFrame=-1,poses=0,poseRate=0,poseStart=0
  let poseModel,poseBusy=false,poseDue=0,poseFrame=-1
  let pending=false,cancelInit,sampleTime=0,meterStart=0,measured=0,count=0
  let headEnabled=true,headGain=1,previous=0
  const video=h('video');video.muted=true;video.playsInline=true;video.autoplay=true
  video.style.cssText='width:100%;max-height:160px;object-fit:contain;transform:scaleX(-1);background:#111;border-radius:6px'
  const stopTracks=s=>s?.getTracks().forEach(t=>t.stop())
  function stop(message='Camera off'){
    finishTake()
    head.reset();previous=0
    instant?.close();instant=tracker=null;instantBusy=false;instantFrame=-1;poses=poseRate=poseStart=0
    poseModel?.close();poseModel=null;poseBusy=false;poseDue=0;poseFrame=-1
    body.points=null;body.time=-Infinity
    ++serial;active=busy=false;stopTracks(stream);stream=null;video.pause();video.srcObject=null
    try{model?.close()}catch{}model=null;due=sampleTime=meterStart=count=measured=lastGood=0;pending=false;cancelInit?.();cancelInit=null;lastVideo=-1;scores={};latest={};neutral={};status=message
  }
  async function start(allowed){
    stop();const token=serial;busy=true;status='Loading verified face model…'
    let pendingModel,pendingStream,pendingPose,pendingInstant
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera access requires localhost or HTTPS and a supported browser.')
      const bytes=await modelBytes('face');if(token!==serial||!allowed())return
      pendingModel=await detector(bytes,token)
      if(token!==serial||!allowed())return
      if(body.enabled){
        // Only the chosen tracker is loaded. They never run together.
        if(body.engine!=='landmarks'){
          status='Starting RGB MoCap…'
          try{pendingInstant=await(await import('./mocap/instant-client.js')).openInstant(undefined,{model:body.engine})}catch(error){
            throw error.name==='AbortError'?Error('RGB MoCap is not installed. Start again to download it, or choose MediaPipe.'):error
          }
        }else{
          status='Loading verified pose model…'
          const poseBytes=await modelBytes('pose')
          if(token!==serial||!allowed())return
          pendingPose=await detector(poseBytes,token,true)
        }
        if(token!==serial||!allowed())return
      }
      status='Waiting for camera permission…'
      pendingStream=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:resolution},height:{ideal:resolution===640?480:resolution*9/16},frameRate:{ideal:60,max:60},...(device?{deviceId:{exact:device}}:{})}})
      if(token!==serial||!allowed())return
      poseModel=pendingPose;pendingPose=null;instant=pendingInstant;pendingInstant=null;body.metric=!!instant
      model=pendingModel;pendingModel=null;stream=pendingStream;pendingStream=null;video.srcObject=stream
      await video.play();if(token!==serial||!allowed())return
      active=true;status='Looking for your face…';for(const t of stream.getVideoTracks())t.onended=()=>{if(token===serial)stop('Camera disconnected')}
    }catch(e){if(token===serial)stop((/^RGB MoCap/.test(e.message)?'':'Camera unavailable: ')+(e.message||e))}
    finally{pendingInstant?.close();pendingPose?.close();try{pendingModel?.close()}catch{}stopTracks(pendingStream);if(token===serial){busy=false;if(!allowed())stop()}}
  }
  function consume({now,cats,matrix,visible}){
    const dt=sampleTime?(now-sampleTime)/1000:1/rate
    sampleTime=now
    if(!meterStart)meterStart=now
    else count++
    if(now-meterStart>=1000){
      measured=Math.round(1000*count/(now-meterStart))
      count=0;meterStart=now
    }
    head.read(matrix,now,headGain,swap)
    latest=cats?.length?scoreMap(cats):{}
    scores=smoothScores(scores,latest,dt,smoothing)
    if(cats?.length){
      lastGood=now
      status='Live face · '+(measured?measured+' Hz measured · ':'')+rate+' Hz cap'+(headEnabled&&!head.seen?' · No head pose':'')
    }else status=visible?'No expression scores. Check the face package.':'Face not visible — relaxing to authored expression'
  }
  function showPose(row,now){
    if(!row)return
    body.points=row.points;body.time=now
    if(!poseStart)poseStart=now
    else poses++
    if(now-poseStart>=1000){poseRate=Math.round(1000*poses/(now-poseStart));poses=0;poseStart=now}
  }
  // RGB MoCap alone: a new picture as soon as the last one is read.
  async function followNext(now){
    if(!instant||instantBusy||video.readyState<2||instantFrame===video.currentTime)return
    const token=serial
    instantBusy=true;instantFrame=video.currentTime
    try{
      // The camera can change its picture size. Start over when it does.
      if(tracker?.width!==video.videoWidth)tracker={width:video.videoWidth,...bodyTracker((box,mirrored)=>instant.read(video,box,mirrored),video.videoWidth,video.videoHeight,{sweep:1,every:6})}
      const row=await tracker.next()
      if(token!==serial)return
      showPose(row&&(estimated(row)?.row??row),now)
    }catch(error){
      if(token===serial)stop('RGB MoCap stopped: '+error.message)
      return
    }finally{if(token===serial)instantBusy=false}
    followNext(performance.now())
  }
  async function detector(bytes,token,bodyMode=false){
    const files={wasmLoaderPath,wasmBinaryPath}
    const options=bodyMode?{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:'VIDEO',
      numPoses:1,outputSegmentationMasks:false}:{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:'VIDEO',numFaces:1,
      outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true,
      minFaceDetectionConfidence:.5,minFacePresenceConfidence:.5,minTrackingConfidence:.5}
    if(typeof Worker!=='undefined'&&typeof createImageBitmap==='function'&&typeof OffscreenCanvas!=='undefined'){
      let worker
      try{
        worker=new Worker(workerUrl,{name:bodyMode?'Humanoit pose':'Humanoit face'})
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('Tracker startup timed out')),15000)
          cancelInit=()=>{clearTimeout(timer);reject(Error('Cancelled'))}
          worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message))}
          worker.onmessage=({data})=>{clearTimeout(timer);data.ready?resolve():reject(Error(data.error))}
          worker.postMessage({files,options,body:bodyMode})
        })
        worker.onmessage=({data})=>{
          if(token!==serial)return
          if(data.error)return stop('Tracking stopped: '+data.error)
          if(bodyMode){poseBusy=false;showPose(data.points&&{points:data.points},data.now)}
          else{pending=false;consume(data)}
        }
        worker.onerror=e=>{if(token===serial)stop('Tracking stopped: '+e.message)}
        return {
          close:()=>worker.terminate(),
          async send(now){
            const frame=await createImageBitmap(video)
            if(token!==serial){frame.close();return}
            try{worker.postMessage({frame,now},[frame])}catch(error){frame.close();throw error}
          }
        }
      }catch(error){
        worker?.terminate()
        if(token!==serial)return
        if(bodyMode)throw error
        console.warn('Using local face tracking fallback',error)
      }finally{if(token===serial)cancelInit=null}
    }
    if(bodyMode)throw Error('Body tracking requires a browser with worker support.')
    return FaceLandmarker.createFromOptions(files,options)
  }
  function update(now){
    if(!active||!model)return
    const elapsed=previous?(now-previous)/1000:1/rate;previous=now
    if(lastGood&&now-lastGood>400){scores=smoothScores(scores,{},elapsed,smoothing);status='Face not visible — relaxing to authored expression'}
    followNext(now)
    if(poseModel&&!poseBusy&&video.readyState>=2&&poseFrame!==video.currentTime&&now>=poseDue-1){
      poseFrame=video.currentTime;poseDue=now+1000/Math.min(rate,30);poseBusy=true
      const token=serial
      poseModel.send(now).catch(error=>{if(token===serial)stop('Pose tracking stopped: '+error.message)})
    }
    if(!pending&&video.readyState>=2&&video.currentTime!==lastVideo&&now>=due-1){
      const step=1000/rate
      due=due&&now-due<step*.5?due+step:now+step
      lastVideo=video.currentTime
      const token=serial
      if(model.send){
        pending=true
        model.send(now).catch(error=>{if(token===serial)stop('Tracking stopped: '+error.message)})
      }else try{
        const result=model.detectForVideo(video,now)
        consume({now,cats:result.faceBlendshapes?.[0]?.categories,matrix:result.facialTransformationMatrixes?.[0]?.data,visible:!!result.faceLandmarks?.length})
        result.close?.()
      }catch(error){stop('Tracking stopped: '+error.message)}
    }
    head.advance(now,elapsed,smoothing,headEnabled)
    if(recording&&active){
      const frame=Math.min(3599,Math.floor((now-recording.start)*.03))
      if(frame>=recording.frames.length){
        const sample={scores:{...scores},neutral:{...neutral},gain,swap,head:head.pose.toArray(),
          points:body.enabled&&now-body.time<350?body.points:null,metric:body.metric}
        while(recording.frames.length<=frame)recording.frames.push(recording.frames.at(-1)??sample)
        recording.frames[frame]=sample
      }
      if(frame>=3599)finishTake()
    }
  }
  function bind(rig,base){
    const mapping=facialMapping(rig.head?.rawControls??[])
    const applyTongue=manualTongue(rig.head?.rawControls??[],tongue)
    const reference=base?.slice();return raw=>{
      if(!reference||raw.length!==reference.length)return raw
      return applyTongue(mapping.apply(raw,reference,active?scores:{},neutral,gain,swap))
    }
  }
  function panel({allowed,changed,prepare,available,names,bodyAvailable,saveTake}){
    const area=div('pad stack',h('h3','','Live Motion')),state=span('hint live-motion-status'),devices=h('select'),refreshDevices=button('Refresh cameras',async()=>{
      try{const list=await navigator.mediaDevices.enumerateDevices();devices.replaceChildren(new Option('System default',''));let i=0;for(const d of list)if(d.kind==='videoinput'&&d.deviceId)devices.add(new Option(d.label||'Camera '+(++i),d.deviceId));devices.value=device;if(devices.selectedIndex<0){device='';devices.value=''}}catch(e){status='Cannot list cameras: '+e.message;refresh()}
    },'','secondary fill')
    devices.setAttribute('aria-label','Capture camera');devices.add(new Option('System default',''));if(device)devices.add(new Option('Previously selected camera',device));devices.value=device
    devices.onchange=()=>{device=devices.value}
    const begin=button('Start camera',async()=>{if(!available()||active||busy)return;if(!allowed())await prepare();if(!allowed()||!area.isConnected)return;const pending=start(allowed);refresh();await pending;if(allowed())changed();refresh();if(active)refreshDevices.click()},'','primary fill')
    const end=button('Stop camera',()=>{stop();if(allowed())changed();refresh()},'','secondary fill')
    const calibrate=button('Calibrate neutral face',()=>{if(!lastGood||performance.now()-lastGood>400)return;head.calibrate();neutral={...latest};scores={...latest};status='Neutral calibrated';refresh()},'','secondary fill')
    const reset=button('Reset calibration',()=>{head.reset();neutral={};refresh()},'','secondary fill')
    const slider=(label,value,min,max,step,change)=>{const input=h('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=value;input.setAttribute('aria-label',label);const text=span('hint',String(value));input.oninput=()=>{text.textContent=input.value;change(+input.value)};return div('stack',row(label,text),input)}
    if(!bodyAvailable()&&!active)body.enabled=false
    const pose=toggle('Track body',body.enabled,on=>{body.enabled=on;refresh()})
    const poseStatus=span('hint')
    const engine=select('Body tracking',engineChoices,body.engine=active||busy?body.engine:savedEngine(),v=>{body.engine=saveEngine(v)}),engineRow=row('Body tracking',engine)
    const size=select('Camera width',[['640','640 × 480'],['1280','1280 × 720'],['1920','1920 × 1080']],String(resolution),v=>{resolution=+v})
    const record=button('Record motion',()=>{
      if(recording)finishTake()
      else if(active&&saveTake)recording={start:performance.now(),body:body.enabled,frames:[],save:saveTake}
      refresh()
    },'','secondary fill')
    area.append(row('Camera',devices),row('Preferred size',size),refreshDevices,pose,engineRow,poseStatus,div('split',begin,end),state,record,video,div('split',calibrate,reset),row('Tracking cap',select('Face tracking rate',[[5,'5 Hz'],[10,'10 Hz'],[15,'15 Hz'],[20,'20 Hz'],[30,'30 Hz'],[60,'60 Hz']],rate,v=>{rate=+v;due=0})),toggle('Track head and neck',headEnabled,v=>{headEnabled=v;head.reset()}),
      slider('Body over motion',Math.round((body.blend??1)*100),0,100,5,v=>body.blend=v/100),
      slider('Head strength',Math.round(headGain*100),0,175,5,v=>headGain=v/100),
      slider('Expression strength',Math.round(gain*100),25,175,5,v=>gain=v/100),slider('Smoothing',Math.round(smoothing*100),0,100,5,v=>smoothing=v/100),toggle('Swap left / right',swap,v=>{swap=v;body.swap=v}),toggle('Show camera preview',preview,v=>{preview=v;refresh()}),info('Use a rigged Creator face and the face package. Look straight ahead and calibrate. Turn, nod or tilt your head. Processing stays in this browser. Record motion saves up to two minutes of tracking data in the session Library. No camera video or audio is saved. Leaving Live Motion releases the camera.'))
    const manual=h('details')
    manual.append(h('summary','','Tongue · manual controls'),info('Start the camera and open your jaw. The face model does not report tongue movement.'))
    const fields=[]
    for(const key of tongueControls){
      if(!names.includes('tongue'+key))continue
      const field=slider('Tongue '+key.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase(),Math.round((tongue[key]||0)*100),0,100,1,v=>tongue[key]=v/100)
      fields.push(field.querySelector('input'));manual.append(field)
    }
    if(fields.length){
      manual.append(button('Reset tongue',()=>{for(const input of fields){input.value=0;input.oninput()}},'RotateCcw','secondary fill'))
      area.append(manual)
    }
    function refresh(){
      const bodyBox=pose.querySelector('input')
      if(!bodyAvailable()&&!active){body.enabled=false;bodyBox.checked=false}
      bodyBox.disabled=active||busy||!bodyAvailable()
      poseStatus.hidden=!body.enabled&&bodyAvailable()
      engineRow.hidden=!body.enabled||!bodyAvailable()
      const engineBox=engine.querySelector('select')
      engineBox.disabled=active||busy;engineBox.value=body.engine
      const poseText=!bodyAvailable()?'Choose another motion than the keyboard sandbox to track the body.':active&&body.enabled&&performance.now()-body.time<350?'Body detected · '+(instant?'RGB MoCap':'MediaPipe')+(poseRate?' · '+poseRate+' Hz':''):'Keep shoulders, arms, hips and legs in view. Stop the camera to change tracking modes.'
      if(poseStatus.textContent!==poseText)poseStatus.textContent=poseText
      const message=available()?status:'Live Motion needs a ready Creator face.'
      if(state.textContent!==message)state.textContent=message
      size.disabled=active||busy
      record.disabled=!active||!saveTake
      const caption=recording?'Stop recording · '+(recording.frames.length/30).toFixed(1)+' s':'Record motion'
      if(record.textContent!==caption)record.textContent=caption
      begin.disabled=!available()||active||busy;end.disabled=!active&&!busy;devices.disabled=active||busy;calibrate.disabled=!active||!lastGood||performance.now()-lastGood>400;reset.disabled=!active;video.hidden=!active||!preview}
    refresh();return {area,refresh}
  }
  return {head,body,get active(){return active},get busy(){return busy},update,stop,bind,panel}
}
