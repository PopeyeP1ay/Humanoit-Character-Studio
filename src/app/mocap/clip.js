import {Quaternion} from 'three'
import {headChannels} from '../live-head.js'
import {bodyChannels} from '../live-body.js'
import {facialMapping} from '../play-face-map.js'

// Use the same external clip interface as FBX. Bind anew for each character.
export function videoClip(take){
  const {frames,length,fps,body,face,head=false}=take
  const at=time=>frames[Math.min(frames.length-1,Math.max(0,Math.round(time*fps)))]
  return {take,external:true,body:body||head,face,length,fps,frames:frames.length,
    bind(rig,rest){
      const state={absolute:true,swap:false,time:0}
      const solve=body&&bodyChannels(rig,rest,state)
      const pose=new Quaternion(),rotate=head&&headChannels(rig,rest,pose)
      return (time,out)=>{
        const row=at(time)
        state.points=row.points
        state.swap=row.swap
        if(rotate&&row.head){
          pose.fromArray(row.head)
          rotate(null,null,out,true)
        }
        // An absolute sample must not depend on scrub direction.
        if(solve)solve(out,0)
      }
    },
    sampler({rig}){
      const names=rig.head?.rawControls??[]
      const map=facialMapping(names),base=new Float32Array(names.length)
      return time=>{
        const raw=base.slice()
        const row=at(time)
        if(face)map.apply(raw,base,row.scores??{},row.neutral,row.gain,row.swap)
        return {raw}
      }
    }
  }
}
