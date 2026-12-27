// Solve a tracked take for one character: joint turns, ground, travel and
// planted feet. The take itself is never changed, so another character or other
// settings start from the same recorded data.
import {Euler,Matrix4,Quaternion,Vector3} from 'three'
import {channelWriter,footPitch,landmarkSolver,relativeTurns} from '../../motion/landmarks.js'
import {footPlacer} from '../../motion/foot-place.js'
import {liftTake,scales,calibrate} from './lift.js'
import {estimated} from './instant.js'

export const defaults={smoothing:.4,fingers:.6,strength:1,root:'path',lock:true,expression:1,
  tracks:{body:true,legs:true,hands:true,head:true,face:true}}
// Tracking as it came in, for comparison: no smoothing, depth repair or planting.
export const untouched={smoothing:0,fingers:0,strength:1,lock:false,raw:true,expression:1}
// How each joint of each frame came about.
export const MISSING=0,HELD=1,FILLED=2,DETECTED=3
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ease=(v,a,b)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)}
const median=l=>l.sort((a,b)=>a-b)[l.length>>1]
export const partOf=name=>/^(thumb|index|middle|ring|pinky)_|^hand_/.test(name)?'hands':/^(neck|head)/.test(name)?'head':/^(thigh|calf|foot|ball|pelvis)/.test(name)?'legs':'body'

// The tracker also guesses joints outside the picture. A guess is not a sighting.
// Hips just below the edge still help to place the trunk.
export function inView(rows){
  return rows.map(row=>{
    const out=row.image?.map((p,i)=>{const m=i===23||i===24?.2:.04;return p.x<-m||p.x>1+m||p.y<-m||p.y>1+m})
    if(!out?.some(Boolean))return row
    const hide=list=>list?.map((p,i)=>out[i]?{...p,visibility:0}:p)
    return {...row,image:hide(row.image),points:hide(row.points)}
  })
}
// The tracker can take a front for a back for a few frames, which would spin the
// whole body around and back. Nobody turns twice within a sixth of a second, so
// those frames are dropped and bridged. A real spin takes longer and stays.
export function dropReversals(rows,fps){
  const facing=rows.map(({image:p,points})=>p&&points?p[11].x-p[12].x+p[23].x-p[24].x:NaN),out=rows.slice()
  const step=(i,by)=>{do i+=by;while(i>=0&&i<rows.length&&Number.isNaN(facing[i]));return i}
  // Shortest first: a slip inside a real turn must not look like its end.
  for(let length=1;length<=Math.max(1,Math.round(fps/6));length++)for(let i=1;i+length<rows.length;i++){
    const before=facing[step(i,-1)],after=facing[step(i+length-1,1)]
    if(!(Math.abs(before)>.05)||!(facing[i]*before<0)||!(after/before>.6))continue
    for(let k=i;k<i+length;k++){facing[k]=NaN;out[k]={...out[k],points:undefined,image:undefined,hands:undefined}}
  }
  return out
}
// A shadow or a car can pass for a person for a moment. A sighting much shorter
// than the performance, with nobody seen right before or after, is one of those.
export function dropStrays(rows,fps){
  const runs=[]
  rows.forEach((row,i)=>{
    if(!row.points)return
    const last=runs.at(-1)
    if(last&&i-last.end<=.3*fps){last.end=i;last.count++}else runs.push({start:i,end:i,count:1})
  })
  const longest=Math.max(0,...runs.map(r=>r.count)),out=rows.slice()
  for(const {start,end,count} of runs)if(count<.5*fps&&count<.2*longest)
    for(let i=start;i<=end;i++)out[i]={...out[i],points:undefined,image:undefined,hands:undefined}
  // Nor does a performance begin with a glimpse. Somebody still half hidden is
  // seen for a frame or two, in any pose. Start where the sighting is steady.
  for(const {start,end} of runs){
    const pieces=[]
    for(let i=start;i<=end;i++)if(out[i].points)pieces.at(-1)?.end===i-1?pieces.at(-1).end=i:pieces.push({start:i,end:i})
    const steady=pieces.findIndex(p=>p.end-p.start+1>=.2*fps)
    for(const p of pieces.slice(0,Math.max(0,steady)))for(let i=p.start;i<=p.end;i++)out[i]={...out[i],points:undefined,image:undefined,hands:undefined}
  }
  return out
}
// A landmark that jumps away for a frame or two and comes back is a mistake.
function despike(rows){
  return rows.map((row,i)=>{
    if(!row.points)return row
    const near=rows.slice(Math.max(0,i-2),i+3).filter(r=>r.points)
    if(near.length<4)return row
    return {...row,points:row.points.map((p,j)=>{
      const m=['x','y','z'].map(k=>median(near.map(r=>r.points[j][k])))
      return Math.hypot(p.x-m[0],p.y-m[1],p.z-m[2])>.18?{...p,x:m[0],y:m[1],z:m[2]}:p
    })}
  })
}
// Only the direction someone faces, without lean.
const heading=q=>{const f=new Vector3(0,0,1).applyQuaternion(q);return new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(f.x,f.z))}
const slerp=(a,b,t)=>new Quaternion().copy(a).slerp(b,t)
// Short gaps join the frames on both sides. In long ones the joint holds, then
// eases to a neutral pose. Motion is never made up.
function fill(list,fps,rest){
  const n=list.length,state=new Uint8Array(n),out=list.slice()
  for(let i=0;i<n;i++)if(list[i])state[i]=DETECTED
  if(!state.some(Boolean))return {out:null,state}
  for(let i=0;i<n;){
    if(list[i]){i++;continue}
    let end=i;while(end<n&&!list[end])end++
    const before=list[i-1],after=list[end],length=end-i
    for(let k=i;k<end;k++){
      if(before&&after&&length<=.5*fps){out[k]=slerp(before,after,(k-i+1)/(length+1));state[k]=FILLED;continue}
      const back=before?(k-i+1)/fps:Infinity,ahead=after?(end-k)/fps:Infinity
      const side=back<=ahead?before:after,away=Math.min(back,ahead)
      out[k]=slerp(side,rest(k),ease(away,.25,.8));state[k]=away<.8?HELD:MISSING
    }
    i=end
  }
  return {out,state}
}
// Centred, so motion is neither delayed nor shifted against video and sound.
function smooth(list,sigma){
  if(sigma<.2)return list
  const reach=Math.ceil(sigma*2.5),weights=Array.from({length:reach+1},(_,i)=>Math.exp(-.5*(i/sigma)**2))
  return list.map((q,i)=>{
    const sum=[0,0,0,0]
    for(let k=Math.max(0,i-reach);k<=Math.min(list.length-1,i+reach);k++){
      const v=list[k],w=weights[Math.abs(k-i)]*(v.dot(q)<0?-1:1)
      sum[0]+=v.x*w;sum[1]+=v.y*w;sum[2]+=v.z*w;sum[3]+=v.w*w
    }
    return new Quaternion(...sum).normalize()
  })
}
function average(values,sigma){
  const reach=Math.ceil(sigma*2.5)
  return values.map((_,i)=>{let s=0,w=0;for(let k=Math.max(0,i-reach);k<=Math.min(values.length-1,i+reach);k++){const g=Math.exp(-.5*((k-i)/sigma)**2);s+=values[k]*g;w+=g}return s/w})
}
const extreme=(values,reach,fn)=>values.map((_,i)=>fn(...values.slice(Math.max(0,i-reach),i+reach+1)))

// How far both feet left the ground, from the picture. The lowest foot marks
// the floor. Dips shorter than a jump are filled in, and their depth is height.
export function heights(frames,aspect,fps,trunk){
  const out={air:new Array(frames.length).fill(0),drop:new Array(frames.length).fill(0)}
  if(!aspect||frames.filter(r=>r.image).length<frames.length*.5)return out
  const size=scales(frames,aspect,calibrate(frames,aspect),fps)
  const sure=new Array(frames.length).fill(1)
  const read=(ids,pick)=>{
    let last=null,since=Infinity
    const list=frames.map((r,i)=>{
      const seen=r.image&&ids.map(k=>r.image[k]).filter(p=>p.visibility>=.4)
      if(seen?.length>=ids.length/2){last=pick(seen.map(p=>p.y));since=0}else since++
      // Feet below the edge say nothing about height. The performer may just be
      // walking up to the camera.
      if(since>.1*fps)sure[i]=0
      return last
    })
    const first=list.find(v=>v!=null)
    return first===undefined?null:list.map(v=>v??first)
  }
  const feet=read([27,28,29,30,31,32],v=>Math.max(...v)),hips=read([23,24],v=>v.reduce((a,b)=>a+b)/v.length)
  if(!feet||!hips)return out
  // Fade out before the feet are lost, where the picture is already cut.
  const near=Math.round(.15*fps),known01=average(extreme(sure,near,Math.min),Math.max(1,.08*fps))
  // A camera above the floor also sees feet rise as they step away. Only a jump
  // lifts the hips by as much.
  const rises=low=>{
    // Past both ends the floor stays where it was last seen.
    const reach=Math.round(.6*fps),wide=Array.from({length:low.length+2*reach},(_,i)=>low[i-reach]??-Infinity)
    const level=extreme(extreme(wide,reach,Math.max),reach,Math.min).slice(reach,reach+low.length)
    return low.map((v,i)=>level[i]-v)
  }
  const a=rises(feet),b=rises(hips)
  out.air=average(a.map((v,i)=>{const rise=size[i]>0?Math.min(v,b[i]*1.15)/size[i]*trunk:0;return known01[i]*clamp(rise*ease(rise,.05,.1),0,1.2)}),.7)
  // How far the hips sank toward the feet. A slightly bent knee hides in depth,
  // but the hips visibly come down.
  const tall=feet.map((v,i)=>size[i]>0?(v-hips[i])/size[i]:NaN),known=tall.filter((v,i)=>sure[i]&&Number.isFinite(v)).sort((a,b)=>a-b)
  const standing=clamp(known[Math.floor(.85*(known.length-1))],1.6,1.85)
  out.drop=average(tall.map((v,i)=>{const d=Number.isFinite(v)?(standing-v)*trunk:0;return known01[i]*clamp(d*ease(d,.04,.1),0,.75)}),1)
  return out
}

const crouch=sunk=>Math.max(0,sunk)*(1+1.4*ease(sunk,.02,.1))+.01
// The tracked slope of a foot while it stands still is what flat looks like.
function flatFoot(rows,fps){
  const found=[]
  for(const [ankle,heel,toe] of [[27,29,31],[28,30,32]])for(let i=2;i<rows.length-2;i++){
    const p=rows[i].image,a=rows[i-2].image?.[ankle],b=rows[i+2].image?.[ankle],w=rows[i].points
    if(!p||!a||!b||!w||w[heel].visibility<.5||w[toe].visibility<.5)continue
    const other=p[ankle===27?28:27]
    // Resting on the ground: hardly moving, and no higher than the other foot.
    if(Math.hypot(b.x-a.x,b.y-a.y)*fps/4>.06||p[ankle].y<other.y-.02)continue
    found.push(Math.atan2(w[heel].y-w[toe].y,Math.hypot(w[toe].x-w[heel].x,w[toe].z-w[heel].z)))
  }
  return found.length>=.2*fps?clamp(median(found),-.75,.1):rows.some(r=>r.metric)?0:footPitch
}

// Face orientation in the picture. Ignores camera distance and fitted scale.
export function headTurn(row){
  if(row.head)return row.head
  if(row.matrix?.length!==16)return null
  const m=new Matrix4().fromArray(row.matrix)
  return m.determinant()>1e-8?new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(m)).normalize().toArray():null
}
const flip=q=>q&&[q[0],-q[1],-q[2],q[3]]
export function solveTake(take,rig,rest,options={}){
  const settings={...defaults,...options,tracks:{...defaults.tracks,...options.tracks}},{tracks}=settings,{fps}=take,n=take.frames.length
  const ids=new Map(rig.jointNames.map((v,i)=>[v,i])),at=name=>new Vector3().fromArray(rest.joints,3*ids.get(name))
  const visible=settings.raw?take.frames:inView(dropStrays(dropReversals(take.frames,fps),fps))
  const rows=take.body&&!settings.raw?despike(liftTake({...take,frames:visible})):visible
  // Someone seen standing keeps standing when the camera cuts off their hips.
  const standing=tracks.legs&&!settings.raw&&visible.some(r=>r.points&&[23,24].every(i=>r.points[i].visibility>=.5))
  const guessed=new Set()
  // Without a body, looking straight at the camera is the neutral head.
  const level=take.level&&new Quaternion().fromArray(take.level).invert()
  const solve=landmarkSolver(rig,rest),pitch=flatFoot(rows,fps)
  const guesses=settings.raw?[]:rows.map(estimated)
  const relative=rows.map((seen,i)=>{
    const row=guesses[i]?.row??seen
    let head=row.swap&&!row.head?flip(headTurn(row)):headTurn(row)
    if(head&&level)head=new Quaternion().fromArray(head).multiply(level).toArray()
    const solved=solve({...row,head},{swap:row.swap,pitch,seated:!tracks.legs,standing})
    if(solved.guessed)guessed.add(i)
    return relativeTurns(rig,solved)
  })
  const wanted=name=>{const part=partOf(name);return part==='legs'?tracks.legs&&tracks.body:tracks[part]}
  const names=rig.jointNames.filter(name=>wanted(name)&&relative.some(r=>r.has(name)))
  const turns=new Map(),states=new Map()
  const still=new Quaternion(),neutral=new Map()
  for(const s of ['l','r'])if(['upperarm_','lowerarm_'].every(v=>ids.has(v+s))){
    // Arms out of sight hang down. The rest pose spreads them for modelling.
    const arm=at('lowerarm_'+s).sub(at('upperarm_'+s)).normalize()
    const hang=new Quaternion().setFromUnitVectors(arm,new Vector3(Math.sign(arm.x)*.2,-1,.06).normalize())
    neutral.set('upperarm_'+s,()=>hang)
    // Unseen legs stand upright, whatever the hips lean.
    neutral.set('thigh_'+s,i=>{const q=turns.get('pelvis')?.[i];return q?q.clone().invert().multiply(heading(q)):still})
  }
  neutral.set('pelvis',i=>{const q=[...Array(n).keys()].map(k=>relative[Math.max(0,i-k)]?.get('pelvis')).find(Boolean);return q?heading(q):still})
  for(const name of names){
    const {out,state}=fill(relative.map(r=>r.get(name)??null),fps,neutral.get(name)??(()=>still)),part=partOf(name)
    if(name==='pelvis')for(const i of guessed)state[i]=HELD
    guesses.forEach((g,i)=>{if(g?.names.has(name)&&state[i]===DETECTED)state[i]=HELD})
    const amount=part==='hands'?settings.fingers:settings.smoothing
    let list=smooth(out,amount*.12*fps)
    if(settings.strength!==1)list=list.map(q=>settings.strength<1?slerp(new Quaternion(),q,settings.strength):q)
    turns.set(name,list);states.set(name,state)
  }
  const has=['pelvis','thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r'].every(v=>ids.has(v))
  const root=Array.from({length:n},()=>new Vector3()),contact={l:new Uint8Array(n),r:new Uint8Array(n)}
  if(!has||!turns.has('pelvis')||!turns.has('thigh_l')&&!turns.has('thigh_r'))return {turns,states,names,root,contact,fps,frames:n}

  // Feet relative to the hips, on this character's own legs.
  const turnAt=(name,i)=>turns.get(name)?.[i]
  const legs=['l','r'].map(side=>{
    const chain=['pelvis','thigh_'+side,'calf_'+side,'foot_'+side],points=chain.map(at),ball=at('ball_'+side),foot=points[3]
    return {side,offsets:points.slice(1).map((p,i)=>p.clone().sub(points[i])),
      sole:[new Vector3(0,-foot.y,-.045),new Vector3(ball.x-foot.x,-foot.y,ball.z-foot.z+.05)],ball:ball.clone().sub(foot)}
  })
  function feet(i){
    const pelvis=turnAt('pelvis',i)
    return legs.map(leg=>{
      const q=pelvis.clone(),p=new Vector3(),step=(name,offset)=>{p.add(offset.clone().applyQuaternion(q));const t=turnAt(name+leg.side,i);if(t)q.multiply(t)}
      step('thigh_',leg.offsets[0]);const knee=p.clone();step('calf_',leg.offsets[1]);knee.copy(p);step('foot_',leg.offsets[2])
      return {knee,ankle:p.clone(),turn:q,sole:leg.sole.map(v=>v.clone().applyQuaternion(q).add(p)),ball:leg.ball.clone().applyQuaternion(q).add(p)}
    })
  }
  const hip=at('pelvis').y
  // From behind, or in the dark, a flat foot reads as pointing down. Standing on
  // it would lift the hips above full height, or fold the knees to make room.
  // Level the foot as far as the ground asks for.
  if(!settings.raw){
    const stance=Array.from({length:n},(_,i)=>feet(i))
    legs.forEach(({side,sole},s)=>{
      const list=turns.get('foot_'+side)
      if(!list)return
      const amounts=stance.map(v=>{
        const foot=v[s],flat=heading(foot.turn),deep=t=>{const q=slerp(foot.turn,flat,t);return Math.min(...sole.map(v=>v.clone().applyQuaternion(q).y))+foot.ankle.y+hip}
        if(deep(0)>=0)return 0
        let low=0,high=1
        for(let k=0;k<7;k++){const t=(low+high)/2;if(deep(t)<0)low=t;else high=t}
        return high
      })
      // Come and go gently, or the ground under the foot would twitch.
      average(amounts,.08*fps).forEach((t,i)=>{
        if(t<.01)return
        const {turn}=stance[i][s],parent=turn.clone().multiply(list[i].clone().invert())
        list[i]=parent.invert().multiply(slerp(turn,heading(turn),t)).normalize()
      })
    })
  }
  const steps=Array.from({length:n},(_,i)=>feet(i))
  const trunk=at('upperarm_l').y-at('thigh_l').y,{air,drop}=heights(visible,take.aspect,fps,trunk)
  // The body rests on its lowest point: a sole, a knee, or the seat.
  const floor=average(steps.map(s=>Math.max(-Math.min(...s.flatMap(f=>f.sole.map(p=>p.y))),-Math.min(...s.map(f=>f.knee.y))+.05,.1)),.8)
  const speed=[new Vector3(),new Vector3()][0],delta=new Vector3()
  for(let i=0;i<n;i++){
    root[i].y=floor[i]+air[i]-hip
    if(i){
      // Whatever carries the weight stands still, so the hips move over it.
      let total=0;delta.set(0,0,0)
      steps[i].forEach((foot,s)=>foot.sole.forEach((p,k)=>{
        const w=Math.exp(-(p.y+floor[i])/.018);total+=w
        delta.addScaledVector(steps[i-1][s].sole[k],w).addScaledVector(p,-w)
      }))
      delta.divideScalar(total||1);delta.y=0
      if(air[i]<.03)speed.copy(delta).clampLength(0,8/fps)
      root[i].x=root[i-1].x+speed.x;root[i].z=root[i-1].z+speed.z
    }
  }
  if(n>4)for(const k of ['x','z']){const list=average(root.map(p=>p[k]),1.2);root.forEach((p,i)=>{p[k]=list[i]})}

  const goals=legs.map((leg,s)=>{
    const place=i=>steps[i][s].ball.clone().add(new Vector3(root[i].x,root[i].y+hip,root[i].z))
    const path=steps.map((_,i)=>place(i)),above=steps.map((v,i)=>Math.min(...v[s].sole.map(p=>p.y))+root[i].y+hip),on=path.map((p,i)=>{
      const low=above[i]
      const a=path[Math.max(0,i-1)],b=path[Math.min(n-1,i+1)]
      return air[i]<.03&&low<.035&&Math.hypot(b.x-a.x,b.z-a.z)*fps/2<.45
    })
    const mix=new Float32Array(n),goal=path.map(p=>p.clone())
    for(let i=0;i<n;){
      if(!on[i]){i++;continue}
      let end=i;while(end<n&&on[end])end++
      if(end-i>=Math.max(3,.1*fps)){
        const spot=new Vector3();for(let k=i;k<end;k++)spot.add(path[k])
        spot.divideScalar(end-i)
        const edge=Math.max(2,Math.round(.1*fps))
        for(let k=Math.max(0,i-edge);k<Math.min(n,end+edge);k++){
          const w=k<i?1-(i-k)/(edge+1):k>=end?1-(k-end+1)/(edge+1):1
          if(w>=mix[k]){mix[k]=w;goal[k].set(spot.x,path[k].y-above[k],spot.z).lerp(path[k],1-ease(w,0,1))}
          if(k>=i&&k<end)contact[leg.side][k]=1
        }
      }
      i=end
    }
    return goal
  })
  if(settings.root==='place')for(let i=0;i<n;i++){
    for(const goal of goals){goal[i].x-=root[i].x;goal[i].z-=root[i].z}
    root[i].x=root[i].z=0
  }
  if(settings.lock){
    // Sink to the height seen in the picture and let the knees take it up.
    // A long coat or a high camera also shortens a body, so the picture can
    // deepen a crouch that the legs show, but not start one.
    for(let i=0;i<n;i++)if(air[i]<.03)root[i].y=Math.min(root[i].y,-Math.min(drop[i],crouch(hip-floor[i])))
    // Bend each leg so the foot stays where it stands. Shared with imported clips.
    const hips=at('pelvis'),balls={l:at('ball_l'),r:at('ball_r')},place=footPlacer(rig,rest,{hip:hips,balls},1)
    const bind=rig.jointNames.map((_,i)=>new Quaternion().fromArray(rest.rotations,4*i).normalize()),world=bind.map(q=>q.clone())
    for(let i=0;i<n;i++){
      const pelvis=turnAt('pelvis',i),change={pelvis:pelvis.clone()}
      world[ids.get('pelvis')].multiplyQuaternions(pelvis,bind[ids.get('pelvis')])
      for(const s of ['l','r']){
        let q=pelvis.clone()
        for(const v of ['thigh_','calf_','foot_']){const t=turnAt(v+s,i);if(t)q=q.clone().multiply(t);world[ids.get(v+s)].multiplyQuaternions(q,bind[ids.get(v+s)])}
      }
      place(world,root[i],{l:goals[0][i],r:goals[1][i]})
      for(const s of ['l','r']){
        let parent=change.pelvis
        for(const v of ['thigh_','calf_','foot_']){
          const now=world[ids.get(v+s)].clone().multiply(bind[ids.get(v+s)].clone().invert()),list=turns.get(v+s)
          if(list)list[i]=parent.clone().invert().multiply(now).normalize()
          parent=now
        }
      }
    }
  }
  return {turns,states,names,root,contact,fps,frames:n,air}
}

// Keyed corrections ease between keys and hold outside them.
export function keyed(keys,time){
  if(!keys?.length)return null
  const i=keys.findIndex(k=>k.time>=time)
  if(i===0||i<0)return keys.at(i).value
  const a=keys[i-1],b=keys[i],t=ease(time,a.time,b.time)
  return Array.isArray(a.value)?a.value.map((v,k)=>v+(b.value[k]-v)*t):a.value+(b.value-a.value)*t
}

// Expression scores over time. Blinks and lips are quick, so they are smoothed
// far less than brows. A lost face relaxes. It never keeps talking.
export function solveFace(take,options={}){
  const {smoothing,raw}={...defaults,...options},{fps}=take,n=take.frames.length
  const names=[...new Set(take.frames.flatMap(r=>Object.keys(r.scores??{})))].filter(k=>k!=='_neutral')
  const seen=take.frames.map(r=>r.scores&&Object.keys(r.scores).length?1:0),state=Uint8Array.from(seen,v=>v?DETECTED:MISSING),tracks=new Map()
  for(const name of names){
    let list=take.frames.map((r,i)=>seen[i]?r.scores[name]??0:NaN)
    if(!raw)for(let i=0;i<n;){
      if(seen[i]){i++;continue}
      let end=i;while(end<n&&!seen[end])end++
      const before=i?list[i-1]:null,after=end<n?list[end]:null,short=before!=null&&after!=null&&end-i<=.25*fps
      for(let k=i;k<end;k++){
        list[k]=short?before+(after-before)*(k-i+1)/(end-i+1):Math.max(before==null?0:before*(1-ease((k-i+1)/fps,0,.35)),after==null?0:after*(1-ease((end-k)/fps,0,.35)))
        state[k]=short?FILLED:HELD
      }
      i=end
    }
    list=list.map(v=>Number.isFinite(v)?v:0)
    const quick=/^(eyeBlink|mouth|jaw)/.test(name)?.25:1,sigma=raw?0:smoothing*.06*fps*quick
    tracks.set(name,sigma>.2?average(list,sigma):list)
  }
  return {names,state,at(time,fixes){
    const f=clamp(time*fps,0,n-1),i=Math.floor(f),j=Math.min(n-1,i+1),t=f-i,out={}
    for(const [name,list] of tracks)out[name]=list[i]+(list[j]-list[i])*t
    if(fixes)for(const [name,keys] of Object.entries(fixes)){
      const value=keyed(keys,time)
      if(typeof value==='number')out[name]=clamp((out[name]??0)+value,0,1)
    }
    return out
  }}
}

// Sample a solved take between frames and write it into joint channels.
export function performer(solved,rig,rest){
  const write=channelWriter(rig,rest),ids=new Map(rig.jointNames.map((v,i)=>[v,i])),q=new Quaternion(),p=new Vector3()
  const pelvis=ids.get('pelvis'),parent=rig.parents?.[pelvis]
  const euler=new Euler(0,0,0,'YXZ'),turn=new Quaternion()
  const back=parent>=0?new Quaternion().fromArray(rest.rotations,4*parent).normalize().invert():new Quaternion()
  return (time,out,fixes)=>{
    const f=clamp(time*solved.fps,0,solved.frames-1),i=Math.floor(f),j=Math.min(solved.frames-1,i+1),t=f-i
    for(const [name,list] of solved.turns)write(ids.get(name),q.copy(list[i]).slerp(list[j],t),out)
    if(fixes)for(const [name,keys] of Object.entries(fixes)){
      const id=ids.get(name),value=keyed(keys,time)
      if(id===undefined||!value)continue
      // Turn around the character's own axes, on top of the tracked motion.
      turn.setFromEuler(euler.set(value[0]*Math.PI/180,value[1]*Math.PI/180,value[2]*Math.PI/180))
      write.after(id,turn,out)
    }
    if(pelvis>=0&&solved.turns.has('pelvis')){
      p.lerpVectors(solved.root[i],solved.root[j],t)
      const move=fixes?.root&&keyed(fixes.root,time)
      if(move)p.add(q.set(...move,0))
      p.applyQuaternion(back)
      out[9*pelvis]+=p.x;out[9*pelvis+1]+=p.y;out[9*pelvis+2]+=p.z
    }
  }
}
