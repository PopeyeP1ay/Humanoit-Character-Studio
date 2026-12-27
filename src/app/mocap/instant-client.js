// Opens the body model in its own worker and asks it about single pictures.
import InstantWorker from './instant-worker.js?worker'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import {modelBytes} from '../package-install.js'
import {cropFor,cropSize,focalOf,instantRow} from './instant.js'

// `model` is the package to run. With `figures`, the body's outline in the last
// unmirrored picture can be read from `figure`.
export async function openInstant(signal,{model='instant',figures=false}={}){
  if(!await navigator.gpu?.requestAdapter().catch(()=>null))throw Error('RGB MoCap needs a browser with WebGPU and a supported graphics card.')
  const network=await modelBytes(model),body=await modelBytes('instantBody')
  signal?.throwIfAborted()
  const worker=new InstantWorker({name:'RGB MoCap body'})
  let waiting=null,figure=null
  const settle=(error,value)=>{const w=waiting;waiting=null;clearTimeout(w?.timer);error?w?.reject(error):w?.resolve(value)}
  worker.onmessage=({data})=>settle(data.error&&Error(data.error),data)
  worker.onerror=e=>settle(Error(e.message||'Tracker stopped.'))
  const close=()=>{worker.terminate();settle(new DOMException('Tracking stopped.','AbortError'))}
  signal?.addEventListener('abort',close,{once:true})
  const ask=(data,transfer)=>new Promise((resolve,reject)=>{
    waiting={resolve,reject,timer:setTimeout(()=>settle(Error('RGB MoCap did not answer.')),30000)}
    worker.postMessage(data,transfer)
  })
  try{await ask({network,body,figures,wasm:new URL(wasm,location.href).href},[network.buffer,body.buffer])}catch(error){close();throw error}
  return {
    close,
    get figure(){return figure},
    // Looks at one place in the picture, in pixels. Mirrored readings come back
    // as the mirror shows them.
    async read(video,box,mirrored=false){
      const {videoWidth:W,videoHeight:H}=video
      // Only this part of the picture travels to the worker.
      const place=cropFor(box,W,H),size={resizeWidth:cropSize,resizeHeight:cropSize,resizeQuality:'high'}
      const frame=await createImageBitmap(video,place.x,place.y,place.w,place.h,size)
      const crop=mirrored?{...place,x:W-place.x-place.w,cliff:[-place.cliff[0],place.cliff[1],place.cliff[2]]}:place
      const {joints,flat,camera,figure:seen}=await ask({frame,cliff:crop.cliff,mirrored,figure:figures&&!mirrored&&{crop:{x:place.x,y:place.y,w:place.w,h:place.h},focal:focalOf(W,H),W,H}},[frame])
      if(seen)figure=seen
      return instantRow({joints,flat,camera},crop,W,H)
    }
  }
}
