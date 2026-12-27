// InstantHMR, the real-time body model of RGB MoCap Live, inside the capture
// page. It sees one square crop of the performer and returns 70 body points in
// metres. This file turns them into the landmarks every other part of motion
// capture reads, and finds and follows the performer with that model alone.
// Crop sizes and the camera guess follow the model's own reference code
// (Apache 2.0, Naturalpad-studio/InstantHMR).
export const cropSize=288
export const focalOf=(W,H)=>1.05*Math.hypot(W,H)

// The model's keypoints, in the order of the landmarks used everywhere else.
// The mouth has none and is placed from the eyes and nose.
const order=[0,1,1,1,2,2,2,3,4,null,null,5,6,7,8,62,41,61,40,49,28,45,24,9,10,11,12,13,14,17,20,15,18]

// Where to look: a square a fifth larger than the person, in picture pixels.
export function cropFor(box,W,H){
  const cx=box.x+box.w/2,cy=box.y+box.h/2,size=Math.max(box.w,box.h),focal=focalOf(W,H)
  const x=Math.floor(cx-.6*size),y=Math.floor(cy-.6*size)
  return {x,y,w:Math.ceil(cx+.6*size)-x,h:Math.ceil(cy+.6*size)-y,size,
    cliff:[Math.atan((cx-W/2)/focal),Math.atan((cy-H/2)/focal),size/focal]}
}
// The person's outline from landmarks in 0..1, in pixels. Landmarks stop at the
// joints, so the outline reaches a little further, most of all over the head.
export function boxOf(image,W,H){
  const x=image.map(p=>p.x*W),y=image.map(p=>p.y*H),x0=Math.min(...x),x1=Math.max(...x),y0=Math.min(...y),y1=Math.max(...y)
  const tall=Math.max(y1-y0,x1-x0)
  if(!(tall>8))return null
  const m=.05*tall,top=.09*tall
  return {x:x0-m,y:y0-top,w:x1-x0+2*m,h:y1-y0+top+m*.6}
}
// `joints` 70×3 metres, `flat` 70×2 in -1..1 of the crop, `camera` 3 metres.
export function instantRow({joints,flat,camera},crop,W,H){
  if(![...joints,...camera].every(Number.isFinite)||!(camera[2]>0))return null
  const focal=focalOf(W,H),place=i=>({x:(crop.x+(flat[2*i]+1)/2*crop.w)/W,y:(crop.y+(flat[2*i+1]+1)/2*crop.h)/H})
  const at=i=>({x:joints[3*i],y:joints[3*i+1],z:joints[3*i+2]})
  // The model finds every point twice: in the picture and through the posed
  // body. Far apart, neither is worth much. In a bulky suit they differ a little.
  const sure=i=>{
    const p=at(i),z=p.z+camera[2],q=place(i)
    const off=Math.hypot(q.x*W-(W/2+focal*(p.x+camera[0])/z),q.y*H-(H/2+focal*(p.y+camera[1])/z))/crop.size
    return {off,visibility:Math.max(0,Math.min(1,1.3-off/.17))}
  }
  const mouth=(side,read)=>{const n=read(0),a=read(1),b=read(2),e=side?b:a,out={};for(const k of Object.keys(n))out[k]=n[k]+.45*(n[k]-(a[k]+b[k])/2)+.4*(e[k]-(a[k]+b[k])/2);return out}
  const points=[],image=[]
  order.forEach((k,i)=>{
    const visibility=k===null?points[0].visibility:sure(k).visibility
    points.push({...k===null?mouth(i-9,at):at(k),visibility})
    image.push({...k===null?mouth(i-9,place):place(k),visibility})
  })
  // The model names finger points too, but they were further off than resting
  // fingers in every comparison. They are left out.
  return {points,image}
}

const joints=[0,2,5,7,8,11,12,13,14,15,16,23,24,25,26,27,28]
const within=p=>p.x>0&&p.x<1&&p.y>0&&p.y<1
const other=i=>i<1?i:i<4?i+3:i<7?i-3:i%2?i+1:i-1
export const agree=.1
const size=(image,aspect)=>{const x=image.map(p=>p.x*aspect),y=image.map(p=>p.y);return Math.max(Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y))}
// The reading of a mirrored picture, turned back.
export function unmirror({points,image}){
  return {points:points.map((_,i)=>({...points[other(i)],x:-points[other(i)].x})),image:image.map((_,i)=>({...image[other(i)],x:1-image[other(i)].x}))}
}
// How far two readings of one picture lie apart, in body heights. A person
// reads the same in a mirror. A radiator grille or a tree does not.
// Only what the picture shows can prove anything. Null when that is too little.
export function gapOf(a,b,aspect,least=5){
  const tall=size(a.image,aspect),shown=joints.filter(i=>within(a.image[i]))
  if(shown.length<least)return null
  const off=shown.map(i=>Math.hypot((a.image[i].x-b.image[i].x)*aspect,a.image[i].y-b.image[i].y)/tall).sort((x,y)=>x-y)
  // An arm that one of them loses does not make the person unreal.
  const count=Math.ceil(off.length*.75)
  return off.slice(0,count).reduce((x,y)=>x+y)/count
}
// Which way the trunk faces, around the vertical, in degrees.
const facing=p=>Math.atan2(p[11].z-p[12].z+p[23].z-p[24].z,p[11].x-p[12].x+p[23].x-p[24].x)*180/Math.PI
const between=(a,b)=>Math.abs(((a-b)%360+540)%360-180)
// The mean of both readings. Where they part, neither is worth much.
export function mean(a,b,aspect){
  const tall=size(a.image,aspect),middle=(p,k)=>(p[23][k]+p[24][k])/2
  const blend=(p,q,keys)=>Object.fromEntries(keys.map(k=>[k,(p[k]+q[k])/2]))
  const shift=Object.fromEntries(['x','y','z'].map(k=>[k,(middle(b.points,k)-middle(a.points,k))/2]))
  const image=a.image.map((p,i)=>{
    const q=b.image[i],at=blend(p,q,['x','y']),off=Math.hypot((p.x-q.x)*aspect,p.y-q.y)/tall
    const away=at.x<-.02||at.x>1.02||at.y<-.02||at.y>1.02
    return {...at,visibility:away?0:Math.max(0,Math.min(1,1.25-off/.08))*Math.max(p.visibility,q.visibility)}
  })
  const place=(p,q)=>{const m=blend(p,q,['x','y','z']);for(const k in m)m[k]-=shift[k];return m}
  return {metric:true,image,points:a.points.map((p,i)=>({...place(p,b.points[i]),visibility:image[i].visibility}))}
}
// The model always answers with a whole body. A knee behind an arm is an estimate
// that fits the rest, and better than legs that suddenly stand up. That holds
// while the whole trunk is in the picture. Returns the row to solve and which limbs
// are estimates, or null when nothing changes.
export function estimated(row){
  const {image,points}=row
  if(!row.metric||!image||!points||![11,12,23,24].every(i=>within(image[i]))||![11,12].every(i=>points[i].visibility>=.3))return null
  const sides={l:[],r:[]}
  for(const [side,add] of [['l',0],['r',1]]){
    if([25,27].some(i=>points[i+add].visibility<.6))sides[side].push('thigh','calf','foot','ball')
    // An arm that leaves the picture can be anywhere.
    if([13,15].some(i=>points[i+add].visibility<.6)&&[13,15].every(i=>within(image[i+add])))sides[side].push('upperarm','lowerarm')
  }
  const lift=new Set([11,12,23,24])
  for(const [side,add] of [['l',0],['r',1]]){
    if(sides[side].includes('calf'))for(const i of [25,27,29,31])lift.add(i+add)
    if(sides[side].includes('lowerarm'))for(const i of [13,15])lift.add(i+add)
  }
  return {row:{...row,points:points.map((p,i)=>lift.has(i)?{...p,visibility:Math.max(.6,p.visibility)}:p)},
    names:new Set([...[23,24].some(i=>points[i].visibility<.5)?['pelvis']:[],...['l','r'].flatMap(s=>sides[s].map(n=>n+'_'+s))])}
}
// Where to look for somebody: the whole picture, then ever smaller squares.
export function windows(W,H){
  const list=[{x:0,y:0,w:W,h:H}],short=Math.min(W,H)
  for(const part of [1,.6]){
    const s=short*part,nx=Math.max(1,Math.ceil((W-s)/(s*.6))+1),ny=Math.max(1,Math.ceil((H-s)/(s*.6))+1)
    if(nx*ny===1&&part===1&&W===H)continue
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)list.push({x:nx>1?(W-s)*i/(nx-1):(W-s)/2,y:ny>1?(H-s)*j/(ny-1):(H-s)/2,w:s,h:s})
  }
  return list
}
// Squares around a point somebody clicked on, for a person of any size.
function around({x,y},W,H){
  return [.3,.5,.8,1.2].map(part=>{const s=part*Math.min(W,H);return {x:x*W-s/2,y:y*H-s/2,w:s,h:s}})
}
// Finds one performer and follows them, with nothing but the body model.
// `read(box,mirrored)` looks at one place in the picture. With `target`, a point in
// 0..1, only the person there is followed, and nobody else after losing them. `sweep` places are
// searched per picture while nobody is found. With `every` above one, only every
// so many pictures are read twice, and the correction is carried on in between.
export function bodyTracker(read,W,H,{sweep=3,every=1,target=null}={}){
  const aspect=W/H,places=windows(W,H),need=.075,axes=['x','y','z']
  let last=null,box=null,lost=null,misses=0,away=0,turn=null,turned=0,at=0,aside=.16,count=0,carry=null
  const inPicture=image=>{
    const b=image&&boxOf(image,W,H)
    if(!b)return null
    const x0=Math.max(b.x,-.2*W),y0=Math.max(b.y,-.2*H),x1=Math.min(b.x+b.w,1.2*W),y1=Math.min(b.y+b.h,1.2*H)
    return x1-x0>12&&y1-y0>12?{x:x0,y:y0,w:x1-x0,h:y1-y0}:null
  }
  const close=(b,from,limit)=>{
    const reach=Math.max(from.w,from.h),ratio=Math.max(b.w,b.h)/reach
    return ratio>.5&&ratio<2&&Math.hypot(b.x+b.w/2-from.x-from.w/2,b.y+b.h/2-from.y-from.h/2)<reach*limit
  }
  // From one picture to the next, a chosen person cannot jump to where a neighbour stands.
  const same=row=>{const b=target&&inPicture(row.image);return !target||!!b&&close(b,box,.4)}
  // The person clicked on, or later whoever turns up close to where they were lost.
  // They may have walked on since, but not across the whole picture.
  function chosen(image){
    if(!target)return true
    const b=inPicture(image)
    if(!b)return false
    if(!last){const m=.08*Math.max(b.w,b.h),x=target.x*W,y=target.y*H;return x>b.x-m&&x<b.x+b.w+m&&y>b.y-m&&y<b.y+b.h+m}
    return close(b,last,Math.min(1,.4+.03*away))
  }
  // Read a place twice, the second time mirrored and from a view moved aside.
  // Where nobody is, the model imagines somebody in the middle of its view. That
  // figure moves along with the view. A real person stays where they are.
  async function look(place,a=null){
    a??=await read(place,false)
    const near=a&&inPicture(a.image)
    if(!near)return null
    aside=-aside
    const reach=Math.max(near.w,near.h),m=await read({x:near.x+(aside-.1)*reach,y:near.y+(aside*.6-.1)*reach,w:near.w+.2*reach,h:near.h+.2*reach},true)
    if(!m)return null
    const b=unmirror(m)
    // Following needs less of the body in view than finding somebody new.
    return {a,b,gap:gapOf(a,b,aspect,box?5:9)??1,row:mean(a,b,aspect)}
  }
  function keep({a,b,row}){
    const fa=facing(a.points),fb=facing(b.points)
    let now=facing(row.points)
    // Front and back can look alike. Then stay with the way they faced before.
    if(between(fa,fb)>70){
      const pick=turn===null||between(fa,turn)<=between(fb,turn)?a:b
      now=facing(pick.points);row={...row,points:pick.points.map((p,i)=>({...p,visibility:row.points[i].visibility}))}
    }
    box=inPicture(row.image);misses=away=0
    // Nobody turns round within one picture. Believe it once it lasts.
    if(turn!==null&&between(now,turn)>100&&turned++<4){carry=null;return null}
    turned=0;turn=now
    const shift=(to,from,keys)=>to.map((p,i)=>Object.fromEntries(keys.map(k=>[k,p[k]-from[i][k]])))
    carry={row,image:shift(row.image,a.image,['x','y']),points:shift(row.points,a.points,axes)}
    return row
  }
  function carried(a){
    const now=facing(a.points)
    if(between(now,turn)>60)return null
    const add=(list,by,keys,seen)=>list.map((p,i)=>({...Object.fromEntries(keys.map(k=>[k,p[k]+by[i][k]])),visibility:seen[i].visibility}))
    const image=add(a.image,carry.image,['x','y'],carry.row.image)
    for(const p of image)if(p.x<-.02||p.x>1.02||p.y<-.02||p.y>1.02)p.visibility=0
    const next=inPicture(image)
    if(!next)return null
    box=next;turn=now
    return {metric:true,image,points:add(a.points,carry.points,axes,image)}
  }
  return {
    get found(){return !!box},
    async next(){
      if(box){
        const a=await read(box,false),easy=a&&carry&&++count%every?carried(a):null
        if(easy)return easy
        let found=a&&await look(box,a)
        // One view can reach past the edge of the picture. Try the other side.
        if(found?.gap>agree)found=await look(box,a)
        if(found&&found.gap<=agree&&same(found.row))return keep(found)
        carry=null
        if(++misses<4)return null
        lost=last=box;box=turn=null
      }
      let best=null;away++
      const here=lost?[lost]:[];lost=null
      if(target&&!last)here.push(...around(target,W,H))
      while(here.length<Math.min(sweep,places.length))here.push(places[at++%places.length])
      for(const place of here){
        // One look finds roughly where, the next ones measure it.
        const rough=await read(place,false),near=rough&&inPicture(rough.image),found=near&&await look(near)
        if(found&&found.gap<=need&&chosen(found.row.image)&&!(best?.gap<=found.gap))best=found
      }
      if(!best)return null
      const near=inPicture(best.row.image)
      for(let n=0;n<2;n++){const again=near&&await look(near);if(!again||again.gap>need)return null}
      return keep(best)
    }
  }
}
// Out of several people, the one clicked on, then whoever is nearest to where
// that person was. `last` is their former picture. Null when nobody fits.
export function choosePerson(people=[],target,last,aspect){
  const area=image=>{const x=image.map(p=>p.x*aspect),y=image.map(p=>p.y);return {x0:Math.min(...x),x1:Math.max(...x),y0:Math.min(...y),y1:Math.max(...y)}}
  const tall=a=>Math.max(a.x1-a.x0,a.y1-a.y0),middle=a=>[(a.x0+a.x1)/2,(a.y0+a.y1)/2]
  let best=null,least=Infinity
  for(const person of people){
    const a=area(person.image)
    let off
    if(last){
      const b=area(last),ratio=tall(a)/tall(b);off=Math.hypot(...middle(a).map((v,k)=>v-middle(b)[k]))/tall(b)
      if(off>.5||ratio<.5||ratio>2)continue
    }else{
      const m=.12*tall(a),x=target.x*aspect,y=target.y
      if(x<a.x0-m||x>a.x1+m||y<a.y0-m||y>a.y1+m)continue
      off=Math.hypot(x-middle(a)[0],y-middle(a)[1])/tall(a)
    }
    if(off<least){least=off;best=person}
  }
  return best
}
