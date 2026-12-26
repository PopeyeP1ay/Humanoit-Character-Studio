// Plain tracking data only. Never serialize camera frames, file paths or project settings.
export function readTake(bytes){
  if(bytes.byteLength>64*1024*1024)throw Error('Motion file exceeds 64 MiB.')
  const {version,frames,body,face,head=false,fps,length}=JSON.parse(new TextDecoder().decode(bytes))
  function check(ok){if(!ok)throw Error('Invalid Humanoit motion recording.')}
  check(version===1&&[body,face,head].every(x=>typeof x==='boolean')&&(face||body||head))
  check([15,24,30].includes(fps)&&Number.isFinite(length)&&length>0&&length<=120)
  check(Array.isArray(frames)&&frames.length===Math.ceil(length*fps-1e-8))
  function scores(values){
    if(values==null)return {}
    check(typeof values==='object'&&!Array.isArray(values)&&Object.keys(values).length<=100)
    for(const [k,v] of Object.entries(values))check(/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/.test(k)&&Number.isFinite(v)&&v>=0&&v<=1)
    return values
  }
  return {fps,length,face,body,head,frames:frames.map(row=>{
    check(row&&typeof row==='object')
    const out={swap:row.swap===true}
    if(face){
      out.scores=scores(row.scores);out.neutral=scores(row.neutral)
      out.gain=row.gain??1
      check(Number.isFinite(out.gain)&&out.gain>=0&&out.gain<=2)
    }
    if(head){
      check(Array.isArray(row.head)&&row.head.length===4&&row.head.every(Number.isFinite)&&Math.abs(Math.hypot(...row.head)-1)<.001)
      out.head=row.head
    }
    if(body&&row.points){
      check(Array.isArray(row.points)&&row.points.length===33)
      out.points=row.points.map(({x,y,z,visibility})=>{
        check([x,y,z,visibility].every(n=>Number.isFinite(n)&&Math.abs(n)<100))
        return {x,y,z,visibility}
      })
    }
    return out
  })}
}
export function writeTake({fps,length,face,body,head=false,frames}){
  const bytes=new TextEncoder().encode(JSON.stringify({version:1,fps,length,face,body,head,frames}))
  return JSON.stringify({version:1,...readTake(bytes)})
}
export function trimTake(take,start,end){
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>take.frames.length||end<=start)
    throw Error('Select a nonempty frame range.')
  return {...take,frames:take.frames.slice(start,end),length:(end-start)/take.fps}
}
