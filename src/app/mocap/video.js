import workerUrl from '../live-motion-worker.js?worker&url'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import {modelBytes} from '../package-install.js'
import {scoreMap} from '../play-face-map.js'
import {bodyTracker,choosePerson} from './instant.js'

function wait(signal,subscribe){
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const finish=(error,value)=>{
      clearTimeout(timer)
      signal.removeEventListener('abort',abort)
      cleanup?.()
      if(error)reject(error)
      else resolve(value)
    }
    const abort=()=>finish(signal.reason)
    signal.addEventListener('abort',abort,{once:true})
    const timer=setTimeout(()=>finish(Error('Video or tracker timed out. Retry with a shorter clip.')),30000)
    let cleanup
    try{cleanup=subscribe(finish)}catch(error){finish(error)}
  })
}
const detectors={
  pose:{numPoses:1,outputSegmentationMasks:false},
  hands:{numHands:2,minHandDetectionConfidence:.4,minHandPresenceConfidence:.5,minTrackingConfidence:.4},
  face:{numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true}
}
const near=(a,b,aspect)=>a&&b?Math.hypot((a.x-b.x)*aspect,a.y-b.y):Infinity
// Without a body the detector's own label is the only clue to the side.
export function assignHands(hands=[]){
  const out={}
  for(const hand of hands){
    const side=hand.label==='Left'?'l':'r'
    if(!(out[side]?.score>hand.score))out[side]=hand
  }
  return out
}
// Hands and faces are small in a full-body shot. Enlarge the area around the
// tracked wrists and head, and map the result back to the whole picture.
const wide=(points,ids,aspect)=>{
  const x=ids.map(i=>points[i].x*aspect),y=ids.map(i=>points[i].y)
  return {x:(Math.min(...x)+Math.max(...x))/2,y:(Math.min(...y)+Math.max(...y))/2,size:Math.max(Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y))}
}
export function regions(pose,aspect){
  const d=(a,b)=>near(pose[a],pose[b],aspect)
  // Foreshortening shrinks single segments. The largest one sets the scale.
  const scale=Math.max(d(11,12)*1.1,d(11,23),d(12,24),d(11,13)*1.6,d(12,14)*1.6)
  const box=(x,y,size)=>({x:x/aspect,y,w:size/aspect,h:size})
  const hand=(elbow,wrist)=>{
    const e=pose[elbow],w=pose[wrist]
    return box((w.x+.3*(w.x-e.x))*aspect,w.y+.3*(w.y-e.y),scale*.72)
  }
  const head=wide(pose,[0,2,5,7,8,9,10],aspect)
  return {l:hand(13,15),r:hand(14,16),face:box(head.x,head.y,Math.max(head.size*2.4,scale*.62))}
}
const inside=(p,c)=>({...p,x:c.x-c.w/2+p.x*c.w,y:c.y-c.h/2+p.y*c.h,z:(p.z??0)*c.w})
const tile=384
function crop(context,video,c,at){
  const {videoWidth:W,videoHeight:H}=video
  context.drawImage(video,(c.x-c.w/2)*W,(c.y-c.h/2)*H,c.w*W,c.h*H,at,0,tile,tile)
}
// Track every sampled frame. Rows hold only what the detectors returned.
// Nothing is filled in here, so missing data stays visible in the preview.
// One tracker reads the body: RGB MoCap (`rgb`, the package to run), which has no
// fingers, or MediaPipe. `target` is a click on one person: {time,x,y}, x and y in 0..1.
// `onFigure` gets the outline of the body, which is not part of a row.
export async function reconstruct(video,{body,hands=false,face,rgb=false,fps,target=null,signal,progress,onFrame,onFigure}){
  signal.throwIfAborted()
  const length=video.duration
  if(!Number.isFinite(length)||length<=0||length>120)throw Error('Choose a video up to two minutes long.')
  const model=body&&rgb,chosen=body?target:null,kinds=[...(body&&!model?['pose']:[]),...(hands&&!model?['hands']:[]),...(face?['face']:[])]
  if(!kinds.length&&!model)throw Error('Choose Body, Hands or Face.')
  const canvas=new OffscreenCanvas(2*tile,tile),context=canvas.getContext('2d',{willReadFrequently:true})
  const picture=(...areas)=>{
    canvas.width=tile*areas.length
    areas.forEach((c,i)=>crop(context,video,c,i*tile))
    return canvas.transferToImageBitmap()
  }
  const skipped=[],workers=[],frames=[];let instant=null,tracker=null,found={pose:0,hands:0,face:0}
  const close=()=>{workers.splice(0).forEach(w=>w.terminate());instant?.close()}
  signal.addEventListener('abort',close,{once:true})
  function send(worker,data){
    return wait(signal,done=>{
      worker.onerror=e=>done(Error(e.message))
      worker.onmessage=e=>done(e.data.error?Error(e.data.error):null,e.data)
      worker.postMessage(data,data.frame?[data.frame]:[])
      return ()=>{worker.onerror=worker.onmessage=null}
    })
  }
  try{
    for(const kind of kinds){
      progress('Checking '+kind+' package…',0)
      let bytes
      try{bytes=await modelBytes(kind)}catch(error){
        // Hands are optional. Everything else still works without them.
        if(kind!=='hands'||kinds.length===1||signal.aborted)throw error
        skipped.push(kind);continue
      }
      signal.throwIfAborted()
      const worker=new Worker(workerUrl,{name:'Video '+kind})
      worker.kind=kind
      workers.push(worker)
      await send(worker,{kind,files:{wasmLoaderPath,wasmBinaryPath},
        options:{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:kind==='hands'?'IMAGE':'VIDEO',...detectors[kind],...(kind==='pose'&&chosen?{numPoses:4}:{})}})
    }
    if(model){
      progress('Starting RGB MoCap…',0)
      try{instant=await(await import('./instant-client.js')).openInstant(signal,{model:rgb===true?'instant':rgb,figures:!!onFigure})}catch(error){
        signal.throwIfAborted()
        throw error.name==='AbortError'?Error('RGB MoCap is not installed. Track again to download it, or choose MediaPipe.'):error
      }
    }
    const follow=()=>bodyTracker((box,mirrored)=>instant.read(video,box,mirrored),video.videoWidth,video.videoHeight,{target:chosen})
    const count=Math.ceil(length*fps),aspect=video.videoWidth/video.videoHeight
    async function show(t){
      if(video.readyState>=2&&!video.seeking&&Math.abs(video.currentTime-t)<=.0001)return
      await wait(signal,done=>{
        // A finished seek can still lack a decoded picture.
        const ready=()=>{if(!video.seeking&&video.readyState>=2)done()},fail=()=>done(Error('Cannot decode video frame.'))
        for(const type of ['seeked','canplay'])video.addEventListener(type,ready)
        video.addEventListener('error',fail)
        // The middle of the source frame, never its edge.
        video.currentTime=Math.min(length,t+.001)
        return ()=>{for(const type of ['seeked','canplay'])video.removeEventListener(type,ready);video.removeEventListener('error',fail)}
      })
    }
    let hits=0,last=null,clock=0
    // Start on the picture that was clicked, where the person is known. Then go
    // back from there to the beginning.
    const first=chosen?Math.max(0,Math.min(count-1,Math.round(chosen.time*fps))):0
    const order=[...Array.from({length:count-first},(_,k)=>first+k),...Array.from({length:first},(_,k)=>first-1-k)]
    if(model)tracker=follow()
    for(const [done,i] of order.entries()){
      const t=i/fps
      // Backward, both trackers begin again from the clicked picture.
      if(first&&i===first-1){
        const from=frames[first]
        last=from.image
        if(model){tracker=follow();await show(first/fps);await tracker.next();signal.throwIfAborted()}
      }
      await show(t)
      // Detectors need a clock that never runs back.
      const now=Math.round(1000*clock++/fps),results={},row={}
      const detect=async(kind,areas)=>{
        const worker=workers.find(w=>w.kind===kind)
        if(!worker)return
        const frame=areas?picture(...areas):await createImageBitmap(video)
        if(signal.aborted){frame.close();signal.throwIfAborted()}
        results[kind]=await send(worker,{frame,now})
      }
      if(tracker){
        const seen=await tracker.next()
        signal.throwIfAborted()
        if(seen)Object.assign(row,seen)
        if(seen&&onFigure)onFigure(instant.figure,i)
      }else await detect('pose')
      const person=chosen?choosePerson(results.pose?.people,chosen,last,aspect):results.pose
      if(person?.points){row.points=person.points;row.image=person.image;if(chosen)last=row.image}
      // Better to say so than to follow somebody else.
      if(chosen&&!done&&!row.points)throw Error('Nobody was recognised where you clicked. Click the middle of the body, or choose a clearer picture.')
      const zoom=row.image&&regions(row.image,aspect)
      // Without the chosen body, any face in the picture could be somebody else's.
      if(!chosen||zoom)await Promise.all([detect('hands',zoom&&[zoom.l,zoom.r]),detect('face',zoom&&[zoom.face])])
      signal.throwIfAborted()
      const {face:head}=results
      if(head?.face&&zoom)head.face=head.face.map(p=>inside(p,zoom.face))
      let sides={}
      if(!tracker&&zoom){
        for(const hand of results.hands?.hands??[]){
          // Each half of the picture shows one wrist, so the side is known.
          const side=hand.image[0].x<.5?'l':'r',shift=side==='l'?0:.5
          // Seeing the wrong hand means a mirrored, inside-out reading of it.
          hand.trusted=hand.label===(side==='l'?'Left':'Right')
          hand.image=hand.image.map(p=>inside({...p,x:(p.x-shift)*2},zoom[side]))
          if(near(hand.image[0],row.image[side==='l'?15:16],aspect)<zoom[side].h*.3&&!(sides[side]&&(sides[side].trusted>hand.trusted||sides[side].trusted===hand.trusted&&sides[side].score>hand.score)))sides[side]=hand
        }
      }else if(!tracker)sides=assignHands(results.hands?.hands)
      if(sides.l||sides.r)row.hands=sides
      if(head?.cats?.length){row.scores=scoreMap(head.cats);row.matrix=Array.from(head.matrix??[]);row.faceImage=head.face;found.face++}
      signal.throwIfAborted()
      frames[i]=row
      onFrame?.(row,i,count)
      progress('Frame '+(done+1)+' of '+count,(done+1)/count)
    }
    for(const row of frames){
      if(row.points)found.pose++
      if(row.hands)found.hands++
      if(row.points||row.hands||row.scores)hits++
    }
    if(!hits)throw Error('No person detected in this video. Check framing and lighting.')
    return {frames,length,fps,aspect,body:found.pose>0,hands:found.hands>0,face:found.face>0,found,skipped,tracker:model?'rgb':'landmarks'}
  }finally{close();signal.removeEventListener('abort',close)}
}
