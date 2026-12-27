// Rebuild depth from the picture. The tracker places joints well in the image,
// but guesses depth: arms raised in the picture plane come back pointing at the
// camera, and upright people lean forward. A bone cannot change length, so how
// short it looks says how far it points away. The tracker then only decides
// whether that is toward the camera or away from it.

// Lengths relative to the trunk (hip centre to shoulder centre). Starting
// values for an average adult. A take refines them within limits.
const limbs=[['upperarm',11,13,.58],['upperarm',12,14,.58],['forearm',13,15,.54],['forearm',14,16,.54],
  ['thigh',23,25,.87],['thigh',24,26,.87],['calf',25,27,.78],['calf',26,28,.78]]
const average=Object.fromEntries(limbs.map(([name,,,v])=>[name,v]))
// How far to believe the tracker when it claims more depth than the length
// allows, and how much of the full length already counts as flat.
export const tuning={trust:.35,trunk:0,flat:.94}
const steady=new Set(['thigh','calf'])
const quantile=(list,q)=>list.length?[...list].sort((a,b)=>a-b)[Math.min(list.length-1,Math.floor(q*list.length))]:NaN
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:((a.z??0)+(b.z??0))/2,visibility:Math.min(a.visibility??1,b.visibility??1)})
const flat=(a,b,aspect)=>Math.hypot((b.x-a.x)*aspect,b.y-a.y)
const seen=(p,limit=.5)=>p&&(p.visibility??1)>=limit

// Size of the performer in the picture: image height per trunk length. Bones
// only ever look shorter, so the longest ones set the scale.
function looks(image,aspect,lengths){
  const trunk=flat(mid(image[23],image[24]),mid(image[11],image[12]),aspect)
  return [trunk,...limbs.filter(([name,a,b])=>steady.has(name)&&seen(image[a])&&seen(image[b]))
    .map(([name,a,b])=>flat(image[a],image[b],aspect)/lengths[name])].sort((a,b)=>b-a)
}
function scaleOf(image,aspect,lengths){
  const list=looks(image,aspect,lengths)
  // One outlier must not set the scale alone.
  return list.length>2?(list[0]+list[1])/2:list[0]
}
export {average}
export function calibrate(rows,aspect){
  const lengths={...average},usable=rows.filter(r=>r.image&&[11,12,23,24].every(i=>seen(r.image[i])))
  for(let pass=0;pass<3;pass++){
    const found={}
    for(const {image} of usable){
      const scale=scaleOf(image,aspect,lengths)
      for(const [name,a,b] of limbs)if(seen(image[a],.7)&&seen(image[b],.7))(found[name]??=[]).push(flat(image[a],image[b],aspect)/scale)
    }
    for(const [name,list] of Object.entries(found))if(list.length>8){
      // Only believe a longer look. A limb that never lies flat stays average.
      const seenLength=quantile(list,.95)
      lengths[name]=seenLength>average[name]*.9?clamp(seenLength,average[name]*.85,average[name]*1.18):average[name]
    }
  }
  return lengths
}

// Returns metric points with the tracker's layout: x right, y down, z away.
export function liftPose(row,aspect,lengths,scale=null){
  const {points,image}=row
  if(!points||!image||![11,12,23,24].every(i=>seen(image[i],.3)))return points
  scale??=scaleOf(image,aspect,lengths)
  if(!(scale>1e-4))return points
  // Keep the tracker's overall size, so the result stays in metres.
  const hip=mid(points[23],points[24]),chest=mid(points[11],points[12])
  const metre=Math.hypot(chest.x-hip.x,chest.y-hip.y,chest.z-hip.z)
  const out=points.map(p=>({...p}))
  function place(from,image1,image2,guess,length,base,trust=tuning.trust){
    const x=(image2.x-image1.x)*aspect/(scale*length),y=(image2.y-image1.y)/(scale*length)
    const inPlane=Math.hypot(x,y),size=Math.hypot(guess.x,guess.y,guess.z)||1
    // Near full length, a tiny error in the picture is a large one in depth.
    const depth=Math.sqrt(Math.max(0,1-(inPlane/tuning.flat)**2)),told=Math.abs(guess.z)/size
    // Both estimates err toward too much depth, never too little.
    const z=Math.sign(guess.z)*(told<depth?told:depth+trust*(told-depth)),k=Math.sqrt(1-z*z)/(inPlane||1)
    return {x:base.x+x*k*length*metre,y:base.y+y*k*length*metre,z:base.z+z*length*metre,visibility:from}
  }
  const minus=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z})
  const hipImage=mid(image[23],image[24]),chestImage=mid(image[11],image[12])
  const top=place(1,hipImage,chestImage,minus(chest,hip),1,hip,tuning.trunk)
  const shift=minus(top,chest)
  // Arms and head travel with the corrected chest.
  for(let i=0;i<=22;i++)for(const k of ['x','y','z'])out[i][k]+=shift[k]
  for(const [name,a,b] of limbs){
    if(!seen(image[a],.3)||!seen(image[b],.3))continue
    const before={...out[b]}
    out[b]=place(points[b].visibility,image[a],image[b],minus(points[b],points[a]),lengths[name],out[a])
    const moved=minus(out[b],before),tail=b>=25?(b>=27?[b+2,b+4]:[b+2,b+4,b+6]):(b>=15?[b+2,b+4,b+6]:[b+2,b+4,b+6,b+8])
    for(const i of tail)for(const k of ['x','y','z'])out[i][k]+=moved[k]
  }
  return out
}
const spread=(values,reach,fn)=>values.map((_,i)=>{const near=values.slice(Math.max(0,i-reach),i+reach+1).filter(Number.isFinite);return near.length?fn(...near):NaN})
export function scales(rows,aspect,lengths,fps=30){
  const raw=rows.map(r=>r.image&&[11,12,23,24].every(i=>seen(r.image[i],.3))?scaleOf(r.image,aspect,lengths):NaN)
  // Distance to the camera changes slowly, and crouching or leaning only ever
  // makes a body look smaller. Bridge those dips, but follow a steady approach.
  const calm=raw.map((_,i)=>quantile(raw.slice(Math.max(0,i-4),i+5).filter(Number.isFinite),.6))
  const reach=Math.round(1.5*fps)
  // Work past both ends, or an approach would start at its later, larger size.
  const wide=Array.from({length:calm.length+2*reach},(_,i)=>calm[i-reach]??NaN)
  return spread(spread(wide,reach,Math.max),reach,Math.min).slice(reach,reach+calm.length)
}
// Correct a whole take. Uses every frame to learn the performer's proportions.
export function liftTake(take){
  const {frames,aspect,fps=30}=take
  // A body model measures depth itself. Only landmark guesses need repair.
  if(!aspect||!frames.some(r=>r.image)||frames.some(r=>r.metric))return frames
  const lengths=calibrate(frames,aspect),size=scales(frames,aspect,lengths,fps)
  return frames.map((row,i)=>row.points?{...row,points:liftPose(row,aspect,lengths,size[i])}:row)
}
