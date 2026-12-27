// Plain tracking data only. Never serialize camera frames, file paths or project
// settings. Version 2 adds hands, picture landmarks, settings, corrections and
// optional sound. Version 1 files still open.
const parts=['body','legs','hands','head','face']
const round=v=>Math.round(v*1e4)/1e4
function check(ok){if(!ok)throw Error('Invalid Humanoit motion recording.')}
const number=(v,limit=100)=>{check(Number.isFinite(v)&&Math.abs(v)<=limit);return v}
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)
const name=/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/

function scores(values){
  if(values==null)return {}
  check(plain(values)&&Object.keys(values).length<=100)
  for(const [k,v] of Object.entries(values))check(name.test(k)&&Number.isFinite(v)&&v>=0&&v<=1)
  return values
}
function quaternion(q){
  check(Array.isArray(q)&&q.length===4&&q.every(Number.isFinite)&&Math.abs(Math.hypot(...q)-1)<.001)
  return q
}
const list=(values,count,fields)=>{
  check(Array.isArray(values)&&values.length===count)
  return values.map(p=>{check(plain(p));return Object.fromEntries(fields.map(k=>[k,number(p[k])]))})
}
function settings(source){
  if(source==null)return {}
  check(plain(source))
  const out={}
  for(const [k,min,max] of [['smoothing',0,1],['fingers',0,1],['strength',0,1],['expression',0,2]])
    if(source[k]!==undefined){check(Number.isFinite(source[k])&&source[k]>=min&&source[k]<=max);out[k]=source[k]}
  if(source.root!==undefined){check(['path','place'].includes(source.root));out.root=source.root}
  if(source.lock!==undefined){check(typeof source.lock==='boolean');out.lock=source.lock}
  if(source.tracks!==undefined){
    check(plain(source.tracks))
    out.tracks={}
    for(const k of parts)if(source.tracks[k]!==undefined){check(typeof source.tracks[k]==='boolean');out.tracks[k]=source.tracks[k]}
  }
  return out
}
function fixes(source,length){
  if(source==null)return {}
  check(plain(source)&&Object.keys(source).length<=400)
  return Object.fromEntries(Object.entries(source).map(([target,keys])=>{
    check(name.test(target)&&Array.isArray(keys)&&keys.length>0&&keys.length<=3600)
    let last=-1
    return [target,keys.map(({time,value})=>{
      check(Number.isFinite(time)&&time>last&&time<=length+1);last=time
      if(!Array.isArray(value))return {time,value:number(value,1)}
      check(value.length===3)
      return {time,value:value.map(v=>number(v,360))}
    })]
  }))
}
function sound(source){
  if(source==null)return null
  check(plain(source)&&typeof source.wav==='string'&&/^[A-Za-z0-9+/]+=*$/.test(source.wav)&&source.wav.startsWith('UklGR'))
  return {wav:source.wav,offset:number(source.offset??0,120),volume:Math.max(0,Math.min(1,number(source.volume??1)))}
}
export function readTake(bytes){
  if(bytes.byteLength>64*1024*1024)throw Error('Motion file exceeds 64 MiB.')
  const data=JSON.parse(new TextDecoder().decode(bytes))
  const {version,frames,body,face,head=false,hands=false,fps,length}=data
  check([1,2].includes(version)&&[body,face,head,hands].every(x=>typeof x==='boolean')&&(face||body||head||hands))
  check([15,24,30].includes(fps)&&Number.isFinite(length)&&length>0&&length<=120)
  check(Array.isArray(frames)&&frames.length===Math.ceil(length*fps-1e-8))
  const extra=version===1?{}:{
    aspect:data.aspect==null?null:number(data.aspect,20),settings:settings(data.settings),fixes:fixes(data.fixes,length),
    neutral:scores(data.neutral),level:data.level==null?null:quaternion(data.level),sound:sound(data.sound)
  }
  return {fps,length,face,body,head,hands,...extra,frames:frames.map(row=>{
    check(row&&typeof row==='object')
    const out={swap:row.swap===true}
    if(face){
      out.scores=scores(row.scores);out.neutral=scores(row.neutral)
      out.gain=row.gain??1
      check(Number.isFinite(out.gain)&&out.gain>=0&&out.gain<=2)
    }
    // Live recordings always have a head. Videos can lose sight of it.
    if(head&&(version===1||row.head))out.head=quaternion(row.head)
    if(body&&row.points)out.points=list(row.points,33,['x','y','z','visibility'])
    if(body&&row.metric===true)out.metric=true
    if(body&&row.image)out.image=list(row.image,33,['x','y','visibility'])
    if(hands&&row.hands){
      check(plain(row.hands));out.hands={}
      for(const side of ['l','r'])if(row.hands[side]){
        const h=row.hands[side]
        out.hands[side]={score:number(h.score,1),trusted:h.trusted!==false,points:list(h.points,21,['x','y','z']),image:list(h.image,21,['x','y'])}
      }
    }
    return out
  })}
}
export function writeTake(take){
  const {fps,length,face,body,head=false,hands=false,aspect=null,neutral,level=null,sound=null}=take
  const small=(points,fields)=>points&&Array.from(points,p=>Object.fromEntries(fields.map(k=>[k,round(p[k])])))
  const frames=take.frames.map(r=>({...r,points:small(r.points,['x','y','z','visibility']),image:small(r.image,['x','y','visibility']),
    hands:r.hands&&Object.fromEntries(Object.entries(r.hands).map(([k,h])=>[k,{...h,points:small(h.points,['x','y','z']),image:small(h.image,['x','y'])}]))}))
  const data={version:2,fps,length,face,body,head,hands,aspect,settings:take.settings,fixes:take.fixes,neutral,level,sound,frames}
  return JSON.stringify({version:2,...readTake(new TextEncoder().encode(JSON.stringify(data)))})
}
export function trimTake(take,start,end){
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>take.frames.length||end<=start)
    throw Error('Select a nonempty frame range.')
  const from=start/take.fps,length=(end-start)/take.fps,out={...take,frames:take.frames.slice(start,end),length}
  if(take.fixes)out.fixes=Object.fromEntries(Object.entries(take.fixes).map(([k,keys])=>
    [k,keys.map(v=>({...v,time:v.time-from})).filter(v=>v.time>=0&&v.time<=length)]).filter(([,keys])=>keys.length))
  if(take.sound)out.sound={...take.sound,offset:take.sound.offset-from}
  return out
}
