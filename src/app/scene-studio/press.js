// Draws what contact.js solved: joints that gave way and skin that is pressed
// in. The open character is rebuilt on the processor, the others on the GPU.
import {Matrix4,Quaternion,Vector3,Vector4} from 'three'
import {normals} from '../../math/mesh.js'

const count=6
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
// How far skin moves along the press direction. `z` is its height over the
// pressing limb's axis and `rho` its distance to the side.
export function dent(z,rho,r,depth){
  if(z<-1.4*r||rho>2.6*r)return 0
  const top=rho<r?Math.sqrt(r*r-rho*rho):0,rim=.5*depth*(1-smooth(.5*r,2.6*r,rho))
  const wanted=rho<r?Math.max(Math.min(top-z,1.6*depth),rim):rim
  return Math.max(0,wanted)*(1-smooth(top+.5*r,top+3*r,z))
}
const glsl=`
uniform vec4 pressA[${count}],pressB[${count}],pressN[${count}];
vec3 pressed(vec3 p){
  vec3 move=vec3(0.);
  for(int i=0;i<${count};i++){
    float power=pressN[i].w,r=pressA[i].w,depth=pressB[i].w;
    if(power<.01)continue;
    vec3 a=pressA[i].xyz,ab=pressB[i].xyz-a,n=pressN[i].xyz;
    vec3 d=p-a-ab*clamp(dot(p-a,ab)/max(dot(ab,ab),1e-8),0.,1.);
    float z=dot(d,n),rho=length(d-n*z);
    if(z<-1.4*r||rho>2.6*r)continue;
    float top=rho<r?sqrt(r*r-rho*rho):0.;
    float rim=.5*depth*(1.-smoothstep(.5*r,2.6*r,rho));
    float want=rho<r?max(min(top-z,1.6*depth),rim):rim;
    move+=n*max(0.,want)*(1.-smoothstep(top+.5*r,top+3.*r,z))*power;
  }
  return move;
}
`
// Shared by every material of one character.
export const softUniforms=()=>({value:Array.from({length:4},()=>new Vector3())})
export function pressUniforms(){
  const four=()=>({value:Array.from({length:count},()=>new Vector4())})
  return {pressA:four(),pressB:four(),pressN:four(),softMove:softUniforms()}
}
export function yieldingMaterial(material,uniforms){
  if(!material.isMeshStandardMaterial)return material
  const compile=material.onBeforeCompile,key=material.customProgramCacheKey?.()??''
  material.onBeforeCompile=(shader,renderer)=>{
    compile?.call(material,shader,renderer)
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 softBust,softSeat;uniform vec3 softMove[4];attribute float mouthDepth;varying float vMouthDepth;'+glsl)
      .replace('#include <skinning_vertex>',`#include <skinning_vertex>
vMouthDepth=mouthDepth;
if(softBust.x+softBust.y+softSeat.x+softSeat.y>0.)transformed+=inverse(mat3(modelMatrix))*(softMove[0]*softBust.x+softMove[1]*softBust.y+softMove[2]*softSeat.x+softMove[3]*softSeat.y);
if(pressN[0].w>.01){
  vec3 pressAt=(modelMatrix*vec4(transformed,1.)).xyz,pressMove=pressed(pressAt);
  transformed+=inverse(mat3(modelMatrix))*pressMove;
  #ifndef FLAT_SHADED
    vec3 pressUp=normalize(inverseTransformDirection(vNormal,viewMatrix));
    vec3 pressU=normalize(cross(pressUp,abs(pressUp.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),pressV=cross(pressUp,pressU);
    vec3 pu=pressU*.003+pressed(pressAt+pressU*.003)-pressMove,pv=pressV*.003+pressed(pressAt+pressV*.003)-pressMove;
    vec3 bent=cross(pu,pv);
    if(dot(bent,bent)>1e-16)vNormal=normalize((viewMatrix*vec4(normalize(bent),0.)).xyz);
  #endif
}`)
    // Little light reaches the inside of a mouth.
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vMouthDepth;')
      .replace('#include <opaque_fragment>','outgoingLight*=1.-.72*clamp(vMouthDepth,0.,1.);\n#include <opaque_fragment>')
  }
  material.customProgramCacheKey=()=>key+'|humanoit-press'
  return material
}
const at=new Vector3(),turn=new Quaternion()
// `space` takes scene metres to the world the mesh is drawn in.
export function writePresses(uniforms,presses,space){
  turn.setFromRotationMatrix(space)
  for(let i=0;i<count;i++){
    const p=presses[i],[A,B,N]=[uniforms.pressA,uniforms.pressB,uniforms.pressN].map(x=>x.value[i])
    if(!p){N.w=0;continue}
    A.set(...at.copy(p.a).applyMatrix4(space).toArray(),p.r);B.set(...at.copy(p.b).applyMatrix4(space).toArray(),p.depth)
    N.set(...at.copy(p.n).applyQuaternion(turn).toArray(),p.now)
  }
}

// The open character. `turns` lists the joints that yielded as {name,A,from,to}
// in its own space, `presses` the dents in its own space.
export function yieldingFigure(body){
  const {jointNames,parents,triangles}=body,index=new Map(jointNames.map((n,i)=>[n,i])),shades=[]
  let buffers=null,part=null
  function partNormals(out,p,weights){
    if(part?.weights!==weights){
      const vertices=[],faces=[],on=i=>weights[4*i]+weights[4*i+1]+weights[4*i+2]+weights[4*i+3]>0
      for(let i=0;i<weights.length/4;i++)if(on(i))vertices.push(i)
      for(let t=0;t<triangles.length;t+=3)if(on(triangles[t])||on(triangles[t+1])||on(triangles[t+2]))faces.push(t)
      part={weights,vertices,faces,sum:new Float32Array(p.length)}
    }
    const {vertices,faces,sum}=part
    for(const i of vertices)sum[3*i]=sum[3*i+1]=sum[3*i+2]=0
    for(const t of faces){
      const a=3*triangles[t],b=3*triangles[t+1],c=3*triangles[t+2]
      const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2]
      const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
      for(const k of [a,b,c]){sum[k]+=x;sum[k+1]+=y;sum[k+2]+=z}
    }
    for(const i of vertices){
      const k=3*i,l=Math.hypot(sum[k],sum[k+1],sum[k+2])
      if(l>0){const w=Math.sign(sum[k]*out[k]+sum[k+1]*out[k+1]+sum[k+2]*out[k+2])||1;out[k]=w*sum[k]/l;out[k+1]=w*sum[k+1]/l;out[k+2]=w*sum[k+2]/l}
    }
    return out
  }
  const own=(name,source)=>{
    if(buffers[name]?.length!==source.length)buffers[name]=new source.constructor(source.length)
    buffers[name].set(source);return buffers[name]
  }
  return (frame,turns,presses,soft=null)=>{
    if(!turns.length&&!presses.length&&!soft)return frame
    buffers??={}
    const positions=own('positions',frame.positions),joints=own('joints',frame.joints),rotations=own('rotations',frame.rotations)
    let palette=frame.skinMatrices
    if(turns.length){
      const direct=new Map(turns.map(t=>[index.get(t.name),t])),by=new Array(jointNames.length)
      const m=new Float64Array(12*jointNames.length),change=new Uint8Array(jointNames.length)
      const R=new Matrix4(),q=new Quaternion(),v=new Vector3()
      if(!palette){palette=new Float64Array(12*jointNames.length);for(let i=0;i<palette.length;i+=12)palette[i]=palette[i+5]=palette[i+10]=1}
      palette=own('palette',palette)
      for(let i=0;i<jointNames.length;i++){
        const p=parents[i]
        by[i]=direct.get(i)??(p>=0&&p!==i?by[p]:null)
        const t=by[i]
        if(!t)continue
        change[i]=1
        R.makeRotationFromQuaternion(t.A)
        const e=R.elements,k=12*i
        v.copy(t.from).applyQuaternion(t.A).negate().add(t.to)
        for(let j=0;j<3;j++){m[k+4*j]=e[j];m[k+4*j+1]=e[j+4];m[k+4*j+2]=e[j+8];m[k+4*j+3]=v.getComponent(j)}
        const b=palette.slice(k,k+12)
        for(let r=0;r<3;r++)for(let c=0;c<4;c++)
          palette[k+4*r+c]=m[k+4*r]*b[c]+m[k+4*r+1]*b[4+c]+m[k+4*r+2]*b[8+c]+(c===3?m[k+4*r+3]:0)
        v.fromArray(joints,3*i).applyQuaternion(t.A).sub(new Vector3().copy(t.from).applyQuaternion(t.A)).add(t.to).toArray(joints,3*i)
        q.fromArray(rotations,4*i).premultiply(t.A).normalize().toArray(rotations,4*i)
      }
      const {offsets,jointIds,weights}=frame.skin
      for(let i=0,k=0;k<positions.length;i++,k+=3){
        let moved=false
        for(let h=offsets[i];h<offsets[i+1];h++)if(change[jointIds[h]]){moved=true;break}
        if(!moved)continue
        const x=positions[k],y=positions[k+1],z=positions[k+2]
        let a=0,b=0,c=0,rest=1
        for(let h=offsets[i];h<offsets[i+1];h++){
          const j=jointIds[h],n=weights[h]
          if(!change[j])continue
          const o=12*j;rest-=n
          a+=n*(m[o]*x+m[o+1]*y+m[o+2]*z+m[o+3]);b+=n*(m[o+4]*x+m[o+5]*y+m[o+6]*z+m[o+7]);c+=n*(m[o+8]*x+m[o+9]*y+m[o+10]*z+m[o+11])
        }
        positions[k]=a+rest*x;positions[k+1]=b+rest*y;positions[k+2]=c+rest*z
      }
    }
    if(soft){
      const {weights,moves}=soft
      for(let i=0,k=0;k<positions.length;i+=4,k+=3)for(let r=0;r<4;r++){
        const w=weights[i+r];if(w){positions[k]+=w*moves[r].x;positions[k+1]+=w*moves[r].y;positions[k+2]+=w*moves[r].z}
      }
    }
    for(const {a,b,n,r,depth,now} of presses){
      const X=b.x-a.x,Y=b.y-a.y,Z=b.z-a.z,L=Math.max(1e-8,X*X+Y*Y+Z*Z),far=2.6*r+Math.sqrt(L)/2+3*r
      const cx=(a.x+b.x)/2,cy=(a.y+b.y)/2,cz=(a.z+b.z)/2
      for(let k=0;k<positions.length;k+=3){
        const x=positions[k],y=positions[k+1],z=positions[k+2]
        if(Math.abs(x-cx)>far||Math.abs(y-cy)>far||Math.abs(z-cz)>far)continue
        const t=Math.max(0,Math.min(1,((x-a.x)*X+(y-a.y)*Y+(z-a.z)*Z)/L))
        const dx=x-a.x-t*X,dy=y-a.y-t*Y,dz=z-a.z-t*Z,up=dx*n.x+dy*n.y+dz*n.z
        const move=dent(up,Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-up*up)),r,depth)*now
        if(move){positions[k]+=n.x*move;positions[k+1]+=n.y*move;positions[k+2]+=n.z*move}
      }
    }
    if(shades.length!==1)shades[0]=new Float32Array(positions.length)
    // Soft movement alone changes a small part of the skin.
    if(soft&&!turns.length&&!presses.length&&frame.normals?.length===positions.length)
      return {...frame,positions,joints,rotations,normals:partNormals(own('normals',frame.normals),positions,soft.weights)}
    return {...frame,positions,joints,rotations,skinMatrices:palette,normals:normals(positions,triangles,shades[0])}
  }
}
