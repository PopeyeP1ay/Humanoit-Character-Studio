import {Matrix4,Quaternion,Vector3} from 'three'
import {facePlayer} from '../../motion/face-player.js'
import {openMouth} from '../../head/mouth.js'
import {exportGeometry} from '../../studio/bake.js'
import {restOf} from './live.js'
import {softOf} from './softness.js'
import {BufferAttribute} from 'three'
import {jawMatrix} from '../../head/dental-frame.js'
import {measureMouth,mouthShapes} from './mouth.js'

// Turn the character on the studio figure into a self-contained rigged asset for
// the scene. It stays in this editor's memory. Nothing is downloaded here: saving
// or exporting a scene asks for the character terms like every other file.
export async function captureCharacter(ctx){
  const [{glb},{withBakedHair}]=await Promise.all([import('../../studio/rig-export.js'),import('../../hair-studio/bake.js')])
  const inspecting=ctx.model?.head?.inspectTeeth||ctx.drawnDentalPose
  let mouth=null,soft=null
  try{soft=softOf(ctx.runtime.root,ctx.model.rest,ctx.s.detail)}catch(e){console.warn('Soft regions',e)}
  const run=()=>withBakedHair(ctx,()=>glb(ctx.stage,ctx.s.name,Math.min(ctx.resolution||1024,1024),null,{state:ctx.s,fitting:true,targets:mouth?.targets,finish:soft&&(out=>weigh(out,ctx,soft.weights)),data:{...soft&&{humanoitSoft:soft.parts},...mouth&&{humanoitMouth:mouth.lips},humanoitRest:restOf(ctx.runtime.root,ctx.model,ctx.stage.figure.geometry.boundingBox?.max.y)}}))
  try{
    if(inspecting){ctx.suspendDental=true;ctx.draw()}
    const bytes=await ctx.eyes.still(()=>ctx.motion.still(()=>{mouth=mouthOf(ctx);return run()}))
    return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  }finally{
    if(inspecting){ctx.suspendDental=false;ctx.draw()}
  }
}

// The lips of a model, with its face at each mouth shape at full strength.
export function lipsOfModel(ctx,model){
  const body=ctx.runtime?.root,h=body?.jointNames.indexOf('head')
  if(!(h>=0)||!model?.head?.raw||!body.head?.previewPose||!body.head.mirrorVertex)return null
  const face=facePlayer(body,model,ctx.s.head,false);if(!face)return null
  const names=body.head.rawControls,raw=model.head.raw
  const poses=[{open:1},{round:1},{lift:1},{open:1,tongue:1},{press:1}].map(shape=>{const f=face(openMouth(names,raw,shape));return {positions:f.positions.slice(),head:structuredClone({...f.head,raw:null})}})
  const joint=new Matrix4().compose(new Vector3().fromArray(model.joints,3*h),new Quaternion().fromArray(model.rotations,4*h).normalize(),new Vector3(1,1,1))
  const lips=measureMouth(model.positions,joint,{open:poses[0].positions,round:poses[1].positions,lift:poses[2].positions,edges:edgesOf(body,model,poses)},body.head.mirrorVertex(6135))
  return lips&&{lips,poses}
}
// Where the front teeth and the top of the tongue are, closed and open.
function edgesOf(body,model,poses){
  const layout=model.head.layout??body.head.layout,rest=model.head.teeth,uv=layout?.toothUV
  if(!layout?.jaws||!uv||!rest)return null
  const edge=(points,row)=>new Vector3(0,1.536,.111).applyMatrix4(jawMatrix(layout.jaws[row],points))
  const upper=edge(rest,0),out={upper,lower:edge(rest,1),opened:edge(poses[0].head.teeth,1)}
  // The highest point of the tongue's middle, one to three centimetres behind the teeth.
  let best=-1,high=-Infinity
  const back=new Vector3(0,0,1).transformDirection(jawMatrix(layout.jaws[0],rest)),up=new Vector3(0,1,0).transformDirection(jawMatrix(layout.jaws[0],rest)),v=new Vector3()
  for(let i=0;i<rest.length/3;i++){
    if(!(uv[2*i+1]>.42))continue
    v.fromArray(rest,3*i).sub(upper);const z=-v.dot(back),y=v.dot(up),x=Math.sqrt(Math.max(0,v.lengthSq()-z*z-y*y))
    if(z<.01||z>.03||x>.007||y<=high)continue
    high=y;best=i
  }
  if(best>=0){const at=p=>new Vector3().fromArray(p,3*best);out.tongue=at(rest);out.tongueOpen=at(poses[0].head.teeth);out.tongueDown=at(poses[3].head.teeth)}
  return out
}
// The same shapes as differences of every mesh that belongs to the face. The
// studio draws each one once, so teeth and lashes go along exactly.
function mouthOf(ctx){
  try{
    const model=ctx.stage.model,found=lipsOfModel(ctx,ctx.model);if(!found)return null
    const {figure}=ctx.stage,read=()=>{
      const out=new Map();figure.group.traverse(o=>{if(o.isMesh&&o!==figure.mesh&&o.name&&o.geometry.attributes.position?.itemSize===3&&!o.geometry.isInstancedBufferGeometry)out.set(o.name,o.geometry.attributes.position.array.slice())})
      const g=exportGeometry(figure);out.set('Fitted body',g.attributes.position.array.slice());out.shade=g.attributes.normal.array.slice();g.dispose();return out
    }
    const base=read(),shapes=[]
    try{
      for(const {positions,head} of found.poses){
        ctx.stage.update({...ctx.model,positions,head:{...ctx.model.head,...head,raw:ctx.model.head.raw}},ctx.s.look,false);shapes.push(read())
      }
    }finally{ctx.stage.update(model,ctx.s.look,false)}
    const parts=model.refinement?.uvLayout()
    return {lips:found.lips,targets(name,count){
      const from=base.get(name);if(!from||!['Fitted body','Teeth'].includes(name))return null
      const list=[]
      for(const [i,shape] of shapes.entries()){
        // The tongue moves in an open mouth, on top of that shape.
        const from=i===3?shapes[0].get(name):base.get(name),shadeFrom=i===3?shapes[0].shade:base.shade
        const to=shape.get(name),delta=new Float32Array(3*count);let most=0
        if(to?.length!==from.length)return null
        const n=Math.min(delta.length,from.length)
        for(let k=0;k<n;k++){const d=to[k]-from[k];if(Math.abs(d)>2e-5){delta[k]=d;most=Math.max(most,Math.abs(d))}}
        // Refined skin adds the middle of two known points.
        if(delta.length>n){
          if(!parts||name!=='Fitted body'||parts.base*3!==n)return null
          for(let v=parts.base;v<count;v++)for(let a=0;a<3;a++)delta[3*v+a]=(delta[3*parts.parents[2*(v-parts.base)]+a]+delta[3*parts.parents[2*(v-parts.base)+1]+a])/2
        }
        // The light has to follow the lips and the inside of the mouth.
        let shade=null
        if(name==='Fitted body'){
          shade=new Float32Array(3*count)
          for(let k=0;k<n;k++){const d=shape.shade[k]-shadeFrom[k];if(Math.abs(d)>2e-3)shade[k]=d}
        }
        if(most>1e-4||name==='Fitted body')list.push({name:mouthShapes[i],delta,shade})
      }
      return list.length?list:null
    }}
  }catch(e){console.warn('Mouth shapes',e);return null}
}

// Soft weights for the skin, and for clothes from the skin beneath them.
function weigh(out,ctx,weights){
  const {baseIndex}=ctx.runtime.root,skin=ctx.model.positions,cell=.03,grid=new Map(),key=(x,y,z)=>x+','+y+','+z,at=v=>Math.floor(v/cell)
  for(let i=0;i<weights.length/4;i++)if(weights[4*i]+weights[4*i+1]+weights[4*i+2]+weights[4*i+3]>0){
    const k=key(at(skin[3*i]),at(skin[3*i+1]),at(skin[3*i+2]));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i)
  }
  out.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return
    const p=mesh.geometry.attributes.position,list=new Uint8Array(4*p.count),body=mesh.name==='Fitted body';let any=false
    for(let v=0;v<p.count;v++){
      let from=body?baseIndex[v]??-1:-1
      if(from<0){
        const x=p.getX(v),y=p.getY(v),z=p.getZ(v);let best=cell*cell
        for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(let c=-1;c<2;c++)for(const i of grid.get(key(at(x)+a,at(y)+b,at(z)+c))??[]){
          const d=(skin[3*i]-x)**2+(skin[3*i+1]-y)**2+(skin[3*i+2]-z)**2;if(d<best){best=d;from=i}
        }
      }
      if(from>=0)for(let r=0;r<4;r++){const w=Math.round(255*weights[4*from+r]);if(w){list[4*v+r]=w;any=true}}
    }
    if(any)mesh.geometry.setAttribute('soft',new BufferAttribute(list,4,true))
  })
}
