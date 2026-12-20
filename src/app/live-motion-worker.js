import {FaceLandmarker,PoseLandmarker} from '@mediapipe/tasks-vision'

let model
self.onmessage=async({data})=>{
  const {frame,now}=data
  try{
    if(!frame){
      const type=data.body?PoseLandmarker:FaceLandmarker
      model=await type.createFromOptions(data.files,data.options)
      self.postMessage({ready:true})
      return
    }
    const result=model.detectForVideo(frame,now)
    self.postMessage({
      now,points:result.worldLandmarks?.[0],cats:result.faceBlendshapes?.[0]?.categories,
      matrix:result.facialTransformationMatrixes?.[0]?.data,
      visible:!!result.faceLandmarks?.length
    })
    result.close?.()
  }catch(error){
    self.postMessage({error:error.message||String(error)})
  }finally{frame?.close()}
}
