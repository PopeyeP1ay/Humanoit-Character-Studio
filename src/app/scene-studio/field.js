// The shape of an object as distances to its surface, on a small grid. Bodies
// ask it how deep they are and which way is out. It follows seats, arms and
// backs, also of open or overlapping meshes, where a hull or a box would not.
import {Box3,BufferAttribute,BufferGeometry,DoubleSide,Matrix3,Matrix4,Ray,Vector3} from 'three'
import {MeshBVH} from 'three-mesh-bvh'

const cells=44,around=2
// Every triangle of a node in one list, moved by `offset`.
export function trianglesOf(node,offset=new Vector3()){
  const parts=[],p=new Vector3(),m=new Matrix4();let size=0
  node.updateMatrixWorld(true)
  node.traverse(o=>{
    const at=o.isMesh&&!o.isSkinnedMesh&&o.geometry.attributes.position
    if(!at||at.itemSize!==3)return
    const copies=o.isInstancedMesh?o.count:1,index=o.geometry.index,count=index?.count??at.count
    for(let i=0;i<copies;i++){
      const M=o.matrixWorld.clone();if(o.isInstancedMesh){o.getMatrixAt(i,m);M.multiply(m)}
      parts.push({at,index,count:count-count%3,M});size+=count-count%3
    }
  })
  const out=new Float32Array(3*size);let k=0
  for(const {at,index,count,M} of parts)for(let i=0;i<count;i++,k+=3)p.fromBufferAttribute(at,index?index.getX(i):i).applyMatrix4(M).add(offset).toArray(out,k)
  return out
}
export function buildField(triangles){
  if(triangles.length<9)return null
  const geometry=new BufferGeometry();geometry.setAttribute('position',new BufferAttribute(triangles,3))
  const box=new Box3().setFromBufferAttribute(geometry.attributes.position),size=box.getSize(new Vector3()),longest=Math.max(...size)
  if(!(longest>0)||!Number.isFinite(longest))return null
  const bvh=new MeshBVH(geometry,{indirect:true,maxLeafTris:10})
  const h=longest/cells,min=box.min.clone().addScalar(-around*h),n=['x','y','z'].map(k=>Math.ceil(size[k]/h)+2*around+1)
  const [nx,ny,nz]=n,total=nx*ny*nz,d=new Float32Array(total),p=new Vector3(),hit={},steps=[1,-1,nx,-nx,nx*ny,-nx*ny]
  const place=(i,out)=>out.set(min.x+h*(i%nx),min.y+h*(Math.floor(i/nx)%ny),min.z+h*Math.floor(i/(nx*ny)))
  for(let i=0;i<total;i++){bvh.closestPointToPoint(place(i,p),hit);d[i]=hit.distance}
  // Air that can be reached from outside without touching the surface. What is
  // left over is inside.
  const kind=new Uint8Array(total),queue=[0];kind[0]=1
  const each=(i,fn)=>{
    const x=i%nx,y=Math.floor(i/nx)%ny,z=Math.floor(i/(nx*ny))
    if(x<nx-1)fn(i+steps[0]);if(x)fn(i+steps[1]);if(y<ny-1)fn(i+steps[2]);if(y)fn(i+steps[3]);if(z<nz-1)fn(i+steps[4]);if(z)fn(i+steps[5])
  }
  for(let k=0;k<queue.length;k++)each(queue[k],j=>{if(!kind[j]&&d[j]>.6*h){kind[j]=1;queue.push(j)}})
  let solid=0
  for(let i=0;i<total;i++)if(!kind[i]&&d[i]>.6*h){kind[i]=2;d[i]=-d[i];solid++}
  // Points beside the surface: inside when the surface lies between them and
  // the air. Sheets have no inside and stay solid from both sides.
  const ray=new Ray(),q=new Vector3()
  for(let i=0;i<total;i++)if(!kind[i]){
    let air=-1,deep=false
    each(i,j=>{if(kind[j]===1)air=j;if(kind[j]===2)deep=true;each(j,k=>{if(kind[k]===1&&air<0)air=k;if(kind[k]===2)deep=true})})
    if(!deep)continue
    if(air<0){d[i]=-d[i];continue}
    place(air,q);place(i,p);ray.origin.copy(q);ray.direction.subVectors(p,q);const far=ray.direction.length();ray.direction.divideScalar(far)
    if(bvh.raycastFirst(ray,DoubleSide,0,far))d[i]=-d[i]
  }
  geometry.dispose()
  const top=[nx-1.001,ny-1.001,nz-1.001],c=[0,0,0]
  // Distance at a point, with the direction away from the object.
  function sample(p,out){
    let outside=0
    for(let k=0;k<3;k++){
      const v=(p.getComponent(k)-min.getComponent(k))/h;c[k]=Math.max(0,Math.min(top[k],v));outside+=(v-c[k])**2
    }
    const [x,y,z]=c.map(Math.floor),[u,v,w]=[c[0]-x,c[1]-y,c[2]-z],i=x+nx*(y+ny*z),a=nx,b=nx*ny
    const v000=d[i],v100=d[i+1],v010=d[i+a],v110=d[i+a+1],v001=d[i+b],v101=d[i+b+1],v011=d[i+a+b],v111=d[i+a+b+1]
    const l=(s,t,k)=>s+(t-s)*k
    const x00=l(v000,v100,u),x10=l(v010,v110,u),x01=l(v001,v101,u),x11=l(v011,v111,u)
    if(out)out.set(l(l(v100-v000,v110-v010,v),l(v101-v001,v111-v011,v),w),l(x10-x00,x11-x01,w),l(l(x01,x11,v)-l(x00,x10,v),0,0)).divideScalar(h)
    return l(l(x00,x10,v),l(x01,x11,v),w)+Math.sqrt(outside)*h
  }
  // Dots on the surface, to show what bodies touch.
  function dots(){
    const at=[],g=new Vector3()
    for(let i=0;i<total;i++)if(Math.abs(d[i])<.55*h){place(i,p);const e=sample(p,g);if(g.lengthSq()>.1)p.addScaledVector(g.normalize(),-e);at.push(p.x,p.y,p.z)}
    return new Float32Array(at)
  }
  return {box,h,sample,dots,volume:solid*h**3}
}

const local=new Vector3()
// An object in the scene for one frame. `matrix` takes its natural size to the
// scene. Fixed ones only push, others are also pushed.
export function makeProp({a,field,matrix,fixed=true}){
  const into=new Matrix4(),normal=new Matrix3(),bounds=new Box3()
  const move=matrix=>{into.copy(matrix).invert();normal.getNormalMatrix(matrix);bounds.copy(field.box).applyMatrix4(matrix)}
  move(matrix)
  return {a,fixed,bounds,move,sample(p,n){
    const d=field.sample(local.copy(p).applyMatrix4(into),n),slope=n.length()
    // Deep inside, or between two surfaces, no way out is nearer than another.
    if(slope<1e-6)n.set(0,1,0);else n.divideScalar(slope)
    const size=n.applyMatrix3(normal).length();n.divideScalar(size)
    return d/size
  }}
}
