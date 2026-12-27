import {facialMapping} from '../play-face-map.js'
import {defaults,performer,solveFace,solveTake,untouched} from './performance.js'

// Use the same external clip interface as FBX. Bind anew for each character.
// `raw` plays the tracking as it came in, for comparison.
export function videoClip(take,{raw=false}={}){
  const {frames,length,fps,body,face,head=false,hands=false}=take
  const settings=raw?{...untouched,tracks:take.settings?.tracks}:{...defaults,...take.settings}
  const tracks={...defaults.tracks,...settings.tracks},fixes=raw?null:take.fixes
  const solved=new WeakMap()
  let expression
  const clip={take,external:true,body:body||head||hands||Object.values(fixes??{}).some(k=>Array.isArray(k[0].value)),
    face:face&&tracks.face,length,fps,frames:frames.length,
    // The last solve, with the origin of every joint in every frame.
    solution:null,
    get expression(){return expression??=solveFace(take,settings)},
    bind(rig,rest){
      const result=solveTake(take,rig,rest,settings),perform=performer(result,rig,rest)
      clip.solution=result;solved.set(rig,result)
      return (time,out)=>perform(time,out,fixes)
    },
    sampler({rig}){
      const names=rig.head?.rawControls??[],map=facialMapping(names),base=new Float32Array(names.length)
      return time=>{
        const raw=base.slice()
        if(clip.face){
          const row=frames[Math.min(frames.length-1,Math.max(0,Math.round(time*fps)))]
          const neutral=take.neutral&&Object.keys(take.neutral).length?take.neutral:row.neutral
          map.apply(raw,base,clip.expression.at(time,fixes),neutral,(row.gain??1)*settings.expression,row.swap)
        }
        return {raw}
      }
    }
  }
  return clip
}
