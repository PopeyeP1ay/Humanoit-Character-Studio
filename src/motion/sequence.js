// Library motions one after another, with a smooth change in between. The result
// is a clip like any other, so every character and the open one can play it.
import {Euler,Quaternion} from 'three'
import {createRetargeter} from './retarget.js'

const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),ease=t=>t*t*(3-2*t)
const e=new Euler(0,0,0,'ZYX'),qa=new Quaternion(),qb=new Quaternion()
// One joint, nine channels: place, ZYX turn and size.
export function mixJoint(from,to,t,out,joint){
  const k=9*joint
  if(t<=0||t>=1){const s=t<=0?from:to;for(let i=k;i<k+9;i++)out[i]=s[i];return}
  for(const i of [0,1,2,6,7,8])out[k+i]=from[k+i]+(to[k+i]-from[k+i])*t
  qa.setFromEuler(e.set(from[k+3],from[k+4],from[k+5]));qb.setFromEuler(e.set(to[k+3],to[k+4],to[k+5]))
  e.setFromQuaternion(qa.slerp(qb,t),'ZYX')
  out[k+3]=e.x;out[k+4]=e.y;out[k+5]=e.z
}
// Which motions count at a time: [index, its own time, weight of the later one].
export function mixAt(steps,length,time){
  const n=steps.length
  let i=n-1
  while(i>0&&time<steps[i].at)i--
  const own=j=>{const s=steps[j],t=time-s.at,l=s.clip.length;return ((t%l)+l)%l}
  const step=steps[i],into=time-step.at
  // The first motion takes over again at the end, so the loop has no jump.
  const last=Math.min(steps[0].blend,length-steps[n-1].at)
  if(n>1&&i===n-1&&last>0&&time>length-last){
    const l=steps[0].clip.length,t=time-length
    return {from:[i,own(i)],to:[0,((t%l)+l)%l],t:ease(clamp(1+t/last))}
  }
  if(i>0&&step.blend>0&&into<step.blend)return {from:[i-1,own(i-1)],to:[i,own(i)],t:ease(clamp(into/step.blend))}
  return {from:[i,own(i)],to:null,t:0}
}
// `steps` are {clip, at, blend} in seconds, in order, the first one at 0.
export function sequenceClip(steps){
  const last=steps.at(-1),length=last.at+last.clip.length,fps=40
  return {id:'Sequence',label:'Sequence',external:true,body:true,face:steps.some(s=>s.clip.face),length,fps,frames:Math.round(length*fps)+1,steps,
    bind(rig,rest){
      const size=9*rig.jointNames.length,one=new Float64Array(size),two=new Float64Array(size),bound=new Map()
      const play=steps.map(({clip})=>{
        if(!bound.has(clip)){
          if(!clip.external&&!rig.jointBase)throw Error('This motion needs a Humanoit character.')
          const sample=clip.external?null:clip.sampler({rig:{...rig,head:undefined}}),convert=clip.external?clip.bind(rig,rest):createRetargeter(rig,rest)
          bound.set(clip,(time,out)=>{out.fill(0);if(sample){const keys=sample(time);convert(keys.rotations,keys.translations,out)}else convert(time,out)})
        }
        return bound.get(clip)
      })
      return (time,out)=>{
        const {from,to,t}=mixAt(steps,length,time)
        play[from[0]](from[1],one)
        if(!to){out.set(one);return}
        play[to[0]](to[1],two)
        for(let j=0;j<rig.jointNames.length;j++)mixJoint(one,two,t,out,j)
      }
    },
    sampler(options){
      const read=steps.map(({clip})=>clip.face?clip.sampler(options):null),n=options.rig.head?.rawControls?.length??0
      return time=>{
        const {from,to,t}=mixAt(steps,length,time),a=read[from[0]]?.(from[1]).raw??[],b=to?read[to[0]]?.(to[1]).raw??[]:a
        const raw=new Float32Array(Math.max(n,a.length,b.length)),k=to?t:0
        for(let i=0;i<raw.length;i++)raw[i]=(a[i]??0)*(1-k)+(b[i]??0)*k
        return {raw}
      }
    }
  }
}
export const maxSteps=24
export const validSteps=list=>Array.isArray(list)&&list.length<maxSteps&&list.every((s,i)=>s&&/^[\w-]{1,60}$/.test(s.play)&&
  Number.isFinite(s.at)&&s.at>0&&s.at<=3600&&(!i||s.at>list[i-1].at)&&Number.isFinite(s.blend)&&s.blend>=0&&s.blend<=5)
