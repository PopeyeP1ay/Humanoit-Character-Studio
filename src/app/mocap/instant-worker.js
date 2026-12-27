// Runs InstantHMR on the graphics card, off the main thread.
import * as ort from 'onnxruntime-web/webgpu'
import {cropSize} from './instant.js'
import {meshFigure,partsOf} from './figure.js'

let network,body,context,labels
const mean=[.485,.456,.406],deviation=[.229,.224,.225]
self.onmessage=async({data})=>{
  const {frame,cliff}=data
  try{
    if(!frame){
      if(!await self.navigator.gpu?.requestAdapter())throw Error('This browser cannot use the graphics card for tracking (WebGPU).')
      ort.env.wasm.wasmPaths={wasm:data.wasm};ort.env.wasm.numThreads=1;ort.env.logLevel='error'
      // The first answer stays on the graphics card and goes straight into the
      // second network. Each trip back would wait behind a frame of the viewport.
      const options={executionProviders:[{name:'webgpu',preferredLayout:'NCHW'}],logSeverityLevel:3,preferredOutputLocation:'gpu-buffer'}
      network=await ort.InferenceSession.create(data.network,options)
      body=await ort.InferenceSession.create(data.body,options)
      context=new OffscreenCanvas(cropSize,cropSize).getContext('2d',{willReadFrequently:true})
      // Which part each corner of the body belongs to, from its neutral pose.
      if(data.figures){
        const rest=await body.run({mhr_params:new ort.Tensor('float32',new Float32Array(204),[1,204]),shape_params:new ort.Tensor('float32',new Float32Array(45),[1,45])})
        try{labels=partsOf(await rest.vertices.getData(),await rest.joints_3d.getData())}finally{for(const t of Object.values(rest))t.dispose()}
      }
      // The first run compiles the shaders. Do it before the first real frame.
      await run(new Float32Array(3*cropSize**2),[0,0,.5],data.figures&&{crop:{x:0,y:0,w:1,h:1},focal:1,W:1,H:1})
      self.postMessage({ready:true})
      return
    }
    context.fillStyle='#000';context.fillRect(0,0,cropSize,cropSize)
    if(data.mirrored)context.setTransform(-1,0,0,1,cropSize,0)
    context.drawImage(frame,0,0);context.resetTransform()
    const {data:pixels}=context.getImageData(0,0,cropSize,cropSize),n=cropSize**2,image=new Float32Array(3*n)
    for(let c=0;c<3;c++)for(let i=0;i<n;i++)image[c*n+i]=(pixels[4*i+c]/255-mean[c])/deviation[c]
    self.postMessage(await run(image,cliff,labels&&data.figure))
  }catch(error){self.postMessage({error:error.message||String(error)})}
  finally{frame?.close()}
}
async function run(image,cliff,figure){
  const out=await network.run({image:new ort.Tensor('float32',image,[1,3,cropSize,cropSize]),cliff_cond:new ort.Tensor('float32',Float32Array.from(cliff),[1,3])})
  let found
  try{
    found=await body.run({mhr_params:out.mhr_params,shape_params:out.shape_params},figure?['joints_3d','vertices']:['joints_3d'])
    const [joints,flat,camera,vertices]=await Promise.all([found.joints_3d,out.joints_2d,out.cam_trans,...figure?[found.vertices]:[]].map(t=>t.getData()))
    return {joints:Float32Array.from(joints),flat:Float32Array.from(flat),camera:Float32Array.from(camera),
      figure:figure&&meshFigure({vertices,labels,camera,joints,flat,focal:figure.focal},figure.crop,figure.W,figure.H)}
  }finally{for(const t of [...Object.values(out),...Object.values(found??{})])t.dispose()}
}
