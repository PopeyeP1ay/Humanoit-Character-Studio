import {FaceLandmarker,HandLandmarker,PoseLandmarker} from '@mediapipe/tasks-vision'

// One detector per worker. Image landmarks draw over the source video. World
// landmarks are metric and drive the character.
const detectors={pose:PoseLandmarker,face:FaceLandmarker,hands:HandLandmarker}
let model,still
self.onmessage=async({data})=>{
  const {frame,now}=data
  try{
    if(!frame){
      model=await detectors[data.kind??(data.body?'pose':'face')].createFromOptions(data.files,data.options)
      still=data.options.runningMode==='IMAGE'
      self.postMessage({ready:true})
      return
    }
    const result=still?model.detect(frame):model.detectForVideo(frame,now)
    const sides=result.handedness??result.handednesses
    self.postMessage({
      people:sides?undefined:result.landmarks?.map((image,i)=>({image,points:result.worldLandmarks?.[i]})),
      now,points:sides?undefined:result.worldLandmarks?.[0],image:sides?undefined:result.landmarks?.[0],
      hands:sides?.map(([side],i)=>({label:side.categoryName,score:side.score,points:result.worldLandmarks[i],image:result.landmarks[i]})),
      cats:result.faceBlendshapes?.[0]?.categories,
      matrix:result.facialTransformationMatrixes?.[0]?.data,
      face:result.faceLandmarks?.[0],visible:!!result.faceLandmarks?.length
    })
    result.close?.()
  }catch(error){
    self.postMessage({error:error.message||String(error)})
  }finally{frame?.close()}
}
