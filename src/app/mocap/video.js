import workerUrl from '../live-motion-worker.js?worker&url'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import {modelBytes} from '../package-install.js'
import {scoreMap,smoothScores} from '../play-face-map.js'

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
export async function reconstruct(video,{body,face,fps,signal,progress}){
  signal.throwIfAborted()
  const length=video.duration
  if(!Number.isFinite(length)||length<=0||length>120)throw Error('Choose a video up to two minutes long.')
  if(!body&&!face)throw Error('Choose Body or Face.')
  const workers=[],frames=[]
  const close=()=>workers.splice(0).forEach(w=>w.terminate())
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
    for(const id of [...(body?['pose']:[]),...(face?['face']:[])]){
      progress('Checking '+id+' package…')
      const bytes=await modelBytes(id)
      signal.throwIfAborted()
      const worker=new Worker(workerUrl,{name:'Video '+id})
      workers.push(worker)
      await send(worker,{body:id==='pose',files:{wasmLoaderPath,wasmBinaryPath},
        options:{baseOptions:{modelAssetBuffer:bytes,delegate:'CPU'},runningMode:'VIDEO',
        ...id==='pose'?{numPoses:1,outputSegmentationMasks:false}:{numFaces:1,outputFaceBlendshapes:true}}})
    }
    const count=Math.ceil(length*fps)
    let hits=0,poses=0,expressions=0,scores={}
    for(let i=0;i<count;i++){
      const t=i/fps
      if(video.readyState<2||video.seeking||Math.abs(video.currentTime-t)>.0001){
        await wait(signal,done=>{
          const ready=()=>done(),fail=()=>done(Error('Cannot decode video frame.'))
          video.addEventListener('seeked',ready)
          video.addEventListener('error',fail)
          video.currentTime=t
          return ()=>{video.removeEventListener('seeked',ready);video.removeEventListener('error',fail)}
        })
      }
      const row={}
      for(const worker of workers){
        signal.throwIfAborted()
        const frame=await createImageBitmap(video)
        if(signal.aborted){frame.close();signal.throwIfAborted()}
        const {points,cats}=await send(worker,{frame,now:Math.round(t*1000)})
        if(points){row.points=points;poses++}
        if(cats?.length){row.scores=scoreMap(cats);expressions++}
      }
      if(row.points||row.scores)hits++
      if(face)row.scores=scores=smoothScores(scores,row.scores??{},1/fps,.25)
      frames.push(row)
      progress('Frame '+(i+1)+' / '+count+' · detected '+hits)
    }
    if(!hits)throw Error('No subject detected. Check framing and lighting.')
    return {frames,length,fps,body:poses>0,face:expressions>0,poses,expressions}
  }finally{close();signal.removeEventListener('abort',close)}
}
