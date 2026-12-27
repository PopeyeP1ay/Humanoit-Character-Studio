// The tracked body as an area of the picture, one number per cell for the part
// that shows there. The video views colour with it. The video itself never changes.
export const cells=128
export const parts=['Head','Body','Left upper arm','Left forearm','Left hand','Right upper arm','Right forearm','Right hand','Left thigh','Left calf','Left foot','Right thigh','Right calf','Right foot']
const colors=[[255,206,84],[90,162,255],[255,122,89],[255,160,112],[255,200,160],[186,104,255],[206,146,255],[228,190,255],[64,201,140],[120,222,150],[186,240,170],[38,184,204],[104,210,226],[170,234,240]]

// Which part each corner of the body mesh belongs to. Read once from the
// model's own neutral pose, where no limb touches another. `joints` are its 70
// points, y down.
export function partsOf(vertices,joints){
  const at=i=>[joints[3*i],joints[3*i+1],joints[3*i+2]],mid=(a,b)=>at(a).map((v,k)=>(v+at(b)[k])/2)
  const bones=[[1,mid(5,6),mid(9,10),.12]]
  for(const [first,leg,shoulder,elbow,wrist,knuckle,hip,knee,ankle,toe] of [[2,8,5,7,62,49,9,11,13,15],[5,11,6,8,41,28,10,12,14,18]])
    bones.push([first,at(shoulder),at(elbow),.045],[first+1,at(elbow),at(wrist),.035],[first+2,at(wrist),at(knuckle),.04],
      [leg,at(hip),at(knee),.07],[leg+1,at(knee),at(ankle),.05],[leg+2,at(ankle),at(toe),.04])
  const shoulders=mid(5,6),tall=Math.abs(mid(13,14)[1]-shoulders[1]),chin=shoulders[1]-.06*tall
  const out=new Uint8Array(vertices.length/3)
  for(let i=0;i<out.length;i++){
    const p=[vertices[3*i],vertices[3*i+1],vertices[3*i+2]]
    if(p[1]<chin&&Math.abs(p[0]-shoulders[0])<.12*tall){out[i]=1;continue}
    let least=Infinity
    for(const [part,a,b,radius] of bones){const d=toBone(p,a,b)-radius;if(d<least){least=d;out[i]=part+1}}
  }
  return out
}
function toBone(p,a,b){
  let dot=0,length=0
  for(let k=0;k<p.length;k++){dot+=(p[k]-a[k])*(b[k]-a[k]);length+=(b[k]-a[k])**2}
  const t=length?Math.max(0,Math.min(1,dot/length)):0
  let sum=0
  for(let k=0;k<p.length;k++)sum+=(p[k]-a[k]-t*(b[k]-a[k]))**2
  return Math.sqrt(sum)
}
// The posed mesh seen through the camera that read it. The nearest part wins.
// `crop` is the square looked at, in picture pixels. The model also marks its
// points straight in the picture (`flat`), and that is the surer place. The mesh
// is moved and sized to fit them.
export function meshFigure({vertices,labels,camera,focal,joints,flat},crop,W,H){
  const fit=joints&&flat?align(joints,flat,camera,focal,crop,W,H):{k:1,x:0,y:0}
  const area=new Uint8Array(cells*cells),depth=new Float32Array(cells*cells).fill(Infinity),sx=cells/crop.w,sy=cells/crop.h
  for(let i=0;i<labels.length;i++){
    const z=vertices[3*i+2]+camera[2]
    if(!(z>.05))continue
    const x=Math.floor((fit.k*(W/2+focal*(vertices[3*i]+camera[0])/z)+fit.x-crop.x)*sx),y=Math.floor((fit.k*(H/2+focal*(vertices[3*i+1]+camera[1])/z)+fit.y-crop.y)*sy)
    // Corners are further apart than cells on the trunk. Each one covers its neighbours.
    for(let v=Math.max(0,y-1);v<=Math.min(cells-1,y+1);v++)for(let u=Math.max(0,x-1);u<=Math.min(cells-1,x+1);u++){
      const c=v*cells+u
      if(z<depth[c]){depth[c]=z;area[c]=labels[i]}
    }
  }
  return {x:crop.x/W,y:crop.y/H,w:crop.w/W,h:crop.h/H,area}
}
// One size and one shift that bring the posed points onto the marked ones.
function align(joints,flat,camera,focal,crop,W,H){
  const from=[],to=[]
  for(let i=0;i<15;i++){
    const z=joints[3*i+2]+camera[2]
    if(!(z>.05))continue
    from.push([W/2+focal*(joints[3*i]+camera[0])/z,H/2+focal*(joints[3*i+1]+camera[1])/z])
    to.push([crop.x+(flat[2*i]+1)/2*crop.w,crop.y+(flat[2*i+1]+1)/2*crop.h])
  }
  const middle=l=>[0,1].map(k=>l.reduce((s,p)=>s+p[k],0)/l.length),a=middle(from),b=middle(to)
  let dot=0,own=0
  from.forEach((p,i)=>{for(const k of [0,1]){dot+=(p[k]-a[k])*(to[i][k]-b[k]);own+=(p[k]-a[k])**2}})
  const k=own>0?Math.max(.8,Math.min(1.25,dot/own)):1
  return from.length?{k,x:b[0]-k*a[0],y:b[1]-k*a[1]}:{k:1,x:0,y:0}
}
// Without a mesh, limbs of ordinary thickness around the landmarks.
export function limbFigure(image,aspect){
  const at=i=>[image[i].x*aspect,image[i].y],mid=(a,b)=>at(a).map((v,k)=>(v+at(b)[k])/2),far=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
  const seen=(...ids)=>ids.every(i=>(image[i].visibility??1)>.3)
  if(!seen(11,12))return null
  const chest=mid(11,12),hips=mid(23,24),unit=Math.max(far(chest,hips),far(at(11),at(12))*1.1)
  if(!(unit>.01))return null
  const bones=[]
  if(seen(23,24))for(const s of [-1,0,1]){const a=chest.map((v,k)=>v+s*.3*(at(11)[k]-at(12)[k])),b=hips.map((v,k)=>v+s*.3*(at(23)[k]-at(24)[k]));bones.push([1,a,b,.17*unit])}
  bones.push([0,mid(7,8),at(0),.2*unit])
  for(const [first,leg,o] of [[2,8,0],[5,11,1]])for(const [part,a,b,r] of [[first,11,13,.11],[first+1,13,15,.085],[first+2,15,19,.08],[leg,23,25,.15],[leg+1,25,27,.11],[leg+2,29,31,.08]])
    if(seen(a+o,b+o))bones.push([part,at(a+o),at(b+o),r*unit])
  const x=bones.flatMap(([,a,b,r])=>[a[0]-r,b[0]-r,a[0]+r,b[0]+r]),y=bones.flatMap(([,a,b,r])=>[a[1]-r,b[1]-r,a[1]+r,b[1]+r])
  const x0=Math.min(...x),y0=Math.min(...y),size=Math.max(Math.max(...x)-x0,Math.max(...y)-y0),area=new Uint8Array(cells*cells)
  for(let v=0;v<cells;v++)for(let u=0;u<cells;u++){
    const p=[x0+(u+.5)*size/cells,y0+(v+.5)*size/cells];let least=0
    for(const [part,a,b,r] of bones){const d=toBone(p,a,b)/r-1;if(d<least){least=d;area[v*cells+u]=part+1}}
  }
  return {x:x0/aspect,y:y0,w:size/aspect,h:size,area}
}
const layer=()=>Object.assign(document.createElement('canvas'),{width:cells,height:cells})
let stamp,sheet
// Paints one view over the picture. `box` is where the picture lies, in canvas units.
export function drawFigure(g,figure,view,box,mirror=false){
  stamp??=layer()
  const s=stamp.getContext('2d'),pixels=s.createImageData(cells,cells),solid=view==='highlight'
  figure.area.forEach((part,i)=>{if(part)pixels.data.set(solid?[0,0,0,255]:[...colors[part-1],255],4*i)})
  s.putImageData(pixels,0,0)
  const x=box.x+(mirror?1-figure.x-figure.w:figure.x)*box.w,y=box.y+figure.y*box.h,w=figure.w*box.w,h=figure.h*box.h
  const put=(to,blur)=>{
    to.save();to.imageSmoothingQuality='high';to.filter='blur('+Math.max(.6,blur*w/cells)+'px)'
    if(mirror){to.translate(2*x+w,0);to.scale(-1,1)}
    to.drawImage(stamp,x,y,w,h);to.restore()
  }
  g.save();g.beginPath();g.rect(box.x,box.y,box.w,box.h);g.clip()
  if(solid){
    // Darken all but the body, on a sheet of its own so that nothing else is erased.
    const {a:ratio}=g.getTransform();sheet??=document.createElement('canvas')
    sheet.width=g.canvas.width;sheet.height=g.canvas.height
    const d=sheet.getContext('2d');d.setTransform(ratio,0,0,ratio,0,0)
    d.fillStyle='#05080ecc';d.fillRect(box.x,box.y,box.w,box.h);d.globalCompositeOperation='destination-out'
    // Twice, so that clothes a little outside the body stay bright.
    put(d,1.6);put(d,1.6)
    g.drawImage(sheet,0,0,sheet.width/ratio,sheet.height/ratio)
  }else{g.globalAlpha=.62;put(g,.5)}
  g.restore()
}
