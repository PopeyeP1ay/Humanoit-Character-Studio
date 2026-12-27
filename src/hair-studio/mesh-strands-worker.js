import {solveSurfaceFlowField} from './mesh-2-hair/stages/2_flowFieldSolver.ts'
import {segmentHairVolume} from './mesh-2-hair/stages/3_regionSegmenter.ts'
import {traceStrandCloud} from './mesh-2-hair/stages/4_strandTracer.ts'

self.onmessage=({data:{mesh,segmentation,trace}})=>{
  try{
    const surface=solveSurfaceFlowField(mesh)
    postMessage({progress:'Finding hair, face and ears…'})
    const volume=segmentHairVolume(surface,segmentation)
    postMessage({progress:'Tracing strands…'})
    const {strandCount,pointsPerStrand,positions,colors,strandGroupIds}=traceStrandCloud(surface,volume,trace)
    const {noseTip,browY,mouthCleftY,chinY,earCenter,craniumCenter,craniumRadii}=volume.semantics
    postMessage({cloud:{strandCount,pointsPerStrand,positions,colors,strandGroupIds,
      marks:{noseTip,browY,mouthCleftY,chinY,earCenter,craniumCenter,craniumRadii}}})
  }catch(e){postMessage({error:e.message})}
}
