import {Color} from 'three'
import {smooth} from '../portrait/surface.js'
import {guides,N,stride,settings} from './curves.js'
import {groupFibers,rootHold} from './flow.js'
import {fitDefaults} from './import.js'
import {crossesEar,refineFit} from './safe-hair.js'
import {scalpOrigin} from './scalp-field.js'

const count=20000
export const zoneNames=['Scalp hair','Mustache','Beard','Stubble','Eyebrows']
// Bare head the studio binds roots to, in mm from scalpOrigin.
const target={chin:-120,mouth:-75,ear:-22,brow:8,crown:110,earX:79,earZ:-8,noseZ:131}
const between=(v,a,b)=>Math.max(a,Math.min(b,v))

// Trace strands on a head whose skin is painted green.
export async function traceBust(root,{face='auto',brows=false},signal,progress){
  const [{extractIntermediateSurface},{createDefaultPipelineConfig}]=await Promise.all([
    import('./mesh-2-hair/stages/1_surfaceExtractor.ts'),import('./mesh-2-hair/presets.ts')])
  const {normalizedSourceGroup,...mesh}=extractIntermediateSurface(root,'bust',1.8)
  const {segmentation,trace}=createDefaultPipelineConfig()
  // Fine fibers instead of the converter's wide ribbons, so locks must spread more.
  Object.assign(trace,{strandCount:16000,mustacheStrandCount:2400,rootDepth:.94,volumeFill:.84,clumping:.2,lockRoundness:.78,lockInternalDisarray:.74})
  segmentation.enableEyebrows=brows?'on':'off'
  // Painted stubble comes out in patches. Only sculpted facial hair converts well.
  segmentation.enableStubble='off'
  if(face==='none')segmentation.enableMustache=segmentation.enableBeard='off'
  signal.throwIfAborted()
  const worker=new Worker(new URL('./mesh-strands-worker.js',import.meta.url),{type:'module'})
  let timer
  try{
    return await new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
      timer=setTimeout(()=>reject(Error('The conversion took too long. Try a simpler model.')),180000)
      worker.onerror=e=>reject(Error(e.message||'Could not start the hair converter.'))
      worker.onmessage=({data})=>{
        if(data.progress)progress?.(data.progress)
        if(data.error)reject(Error(data.error))
        if(data.cloud)resolve(data.cloud)
      }
      worker.postMessage({mesh,segmentation,trace})
    })
  }finally{clearTimeout(timer);worker.terminate()}
}

// Scale and offset per axis that put the model's landmarks on the studio head.
export function headFit({noseTip,browY,mouthCleftY,chinY,earCenter,craniumCenter,craniumRadii}){
  const pairs=[[chinY,target.chin],[mouthCleftY,target.mouth],[earCenter[1],target.ear],[browY,target.brow],
    [craniumCenter[1]+craniumRadii[1],target.crown]]
  const mean=k=>pairs.reduce((n,p)=>n+p[k],0)/pairs.length,a=mean(0),b=mean(1)
  const sy=pairs.reduce((n,p)=>n+(p[0]-a)*(p[1]-b),0)/pairs.reduce((n,p)=>n+(p[0]-a)**2,0)
  if(!(sy>0)||!Number.isFinite(sy))throw Error('Could not find the face. Use an upright head that looks forward.')
  const sx=between(target.earX/earCenter[0],sy*.85,sy*1.15)
  const sz=between((target.noseZ-target.earZ)/(noseTip[2]-earCenter[2]),sy*.85,sy*1.15)
  return [sx,sy,sz,-noseTip[0]*sx,b-a*sy,(target.noseZ+target.earZ-(noseTip[2]+earCenter[2])*sz)/2]
}

const median=list=>list.sort((a,b)=>a-b)[list.length>>1]
function pigment({colors,pointsPerStrand:t},rows){
  const rgb=[0,1,2].map(d=>median(rows.map(i=>colors[(i*t+(t>>1))*3+d])))
  return new Color().setRGB(...rgb)
}

export function fitMeshStrands(cloud,radius){
  const {strandCount:n,pointsPerStrand:t,positions,strandGroupIds:zone,marks}=cloud
  const zones=zoneNames.map(()=>[])
  for(let i=0;i<n;i++)zones[zone[i]]?.push(i)
  if(n<guides)throw Error('No usable hair was found on this model.')
  const start=headFit(marks)
  // Let the scalp roots settle the skull size. The face keeps its landmarks.
  let scalp=start
  if(zones[0].length>=guides){
    const size=Math.min(2048,zones[0].length),roots=new Float32Array(3*size)
    for(let i=0;i<size;i++)roots.set(positions.subarray(zones[0][Math.floor(i*zones[0].length/size)]*t*3).subarray(0,3),i*3)
    scalp=refineFit(roots,radius,start,start.map((v,i)=>i<3?v*.9:v-12),start.map((v,i)=>i<3?v*1.1:v+12))
  }
  const mustache=start.slice(),beard=start.slice()
  mustache[4]=target.mouth-marks.mouthCleftY*start[1]
  beard[1]=between((target.mouth-target.chin)/(marks.mouthCleftY-marks.chinY),start[1]*.75,start[1]*1.25)
  beard[4]=target.mouth-marks.mouthCleftY*beard[1]
  const fits=[scalp,mustache,beard,beard,start]
  const fade=Float64Array.from({length:N},(_,j)=>1-smooth(0,.29,j/(N-1)))
  // The radius field ends at the jaw. Below it a ray grazes the neck, so leave those points alone.
  const skinAt=([x,y,z])=>{
    const angle=Math.atan2(y,Math.hypot(x,z))
    return angle<-.86?0:radius(Math.atan2(x,z),angle)
  }
  const q=[0,0,0]
  function path(row,out,at){
    const fit=fits[zone[row]],start=row*t*3
    // Traced locks leave partings a painted scalp would hide. Scatter scalp hair by up to 3 mm.
    const move=[0,1,2].map(d=>fit[3+d]+(zone[row]?0:6*((row*[.7549,.5698,.3247][d])%1-.5)))
    const p=[0,1,2].map(d=>positions[start+d]*fit[d]+move[d])
    const skin=skinAt(p)
    const snap=skin>40?skin/Math.hypot(...p)-1:0
    for(let j=0;j<N;j++){
      const f=j*(t-1)/(N-1),a=Math.min(t-2,Math.floor(f)),w=f-a
      for(let d=0;d<3;d++){
        const k=start+a*3+d,v=positions[k]*(1-w)+positions[k+3]*w
        q[d]=v*fit[d]+move[d]+p[d]*snap*fade[j]
      }
      // The traced head is not the studio head. Bring paths that dip under the skin back out.
      const r=Math.hypot(...q),floor=j&&skinAt(q)
      const lift=floor>40&&r<130?Math.max(1,(floor+Math.min(j,4)*(.3+.5*(row*.618%1)))/r):1
      for(let d=0;d<3;d++)out[at+j*3+d]=scalpOrigin[d]+q[d]*lift*.001
    }
  }
  const probe=new Float32Array(stride)
  zones[0]=zones[0].filter(row=>{path(row,probe,0);return !crossesEar(probe,0)})
  // Facial hair is finer and denser, so it never gets thinned below half the budget.
  const face=zones.slice(1).flat(),faceCount=zones[0].length?Math.min(face.length,count/2):count
  const rows=[]
  for(const [list,size] of [[face,faceCount],[zones[0],count-faceCount]])
    for(let i=0;i<size&&list.length;i++)rows.push(list[Math.floor(i*list.length/size)])
  const fibers=new Float32Array(count*stride),follicleIds=new Uint32Array(count),kind=new Uint8Array(count)
  // Interleave zones so a lower density thins them all evenly.
  for(let i=0;i<count;i++){
    const slot=i*7919%count
    path(rows[i],fibers,slot*stride)
    follicleIds[slot]=rows[i]
    kind[slot]=zone[rows[i]]
  }
  if(fibers.some(v=>!(Math.abs(v)<5)))throw Error('The converted hair does not fit this head.')
  const data={strandOnly:true,...groupFibers(fibers),follicleIds}
  const votes=Array.from({length:guides},()=>zoneNames.map(()=>0))
  data.links.forEach((id,i)=>votes[id][kind[i]]++)
  const groups=zoneNames.map(name=>({name,guides:[]}))
  votes.forEach((v,id)=>groups[v.indexOf(Math.max(...v))].guides.push(id))
  const lockGroups=groups.filter(g=>g.guides.length)
  const facial=groups.slice(1).flatMap(g=>g.guides)
  const lengths=[]
  for(let i=0;i<count;i+=40){
    let sum=0
    for(let k=i*stride+3;k<(i+1)*stride;k+=3)sum+=Math.hypot(fibers[k]-fibers[k-3],fibers[k+1]-fibers[k-2],fibers[k+2]-fibers[k-1])
    lengths.push(sum)
  }
  const short=median(lengths)<.06
  const main=pigment(cloud,zones[0].length?zones[0]:face),edits=[]
  const groom={...settings('custom'),fit:{...fitDefaults,follow:false},strandOnly:true,pending:false,
    density:count,clump:0,frizz:0,hold:rootHold(fibers),renderMode:'strands',width:short?180:145,coverage:145,strandDetail:true,roots:22,tips:10,lockGroups}
  if(facial.length){
    // Whiskers move with the skin, not like hanging hair.
    edits.push({op:'Pin',t:.5,delta:[0,0,0],hits:facial.map(id=>[id,1])})
    groom.guideWidths=Array.from({length:guides},()=>100)
    for(const id of facial)groom.guideWidths[id]=70
    const tone=pigment(cloud,face)
    if(zones[0].length&&Math.hypot(tone.r-main.r,tone.g-main.g,tone.b-main.b)>.01){
      groom.accent='#'+tone.getHexString()
      edits.push({op:'Tint',t:.5,delta:[0,0,0],hits:facial.map(id=>[id,1])})
    }
  }
  groom.edits=edits
  return {data,groom,color:'#'+main.getHexString(),zones:Object.fromEntries(zoneNames.map((name,i)=>[name,zones[i].length]).filter(z=>z[1]))}
}
