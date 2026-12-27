import {Quaternion,Vector3} from 'three'

const smooth=v=>{const t=Math.min(1,Math.max(0,v));return t*t*(3-2*t)}

// Between the legs there is no skin to follow, and the nearest leg changes
// from one point to the next. Carry the hanging part of a skirt on the hips
// and share it between both thighs instead.
export function hangSkirt(body,ref,fitted){
  const joints=['pelvis','thigh_l','thigh_r'].map(name=>body.jointNames.indexOf(name))
  if(joints.some(i=>i<0))return null
  const hip=ref.joints[3*joints[1]+1],rows=[]
  for(let i=0;i<fitted.length;i+=3){
    const w=smooth((hip+.03-fitted[i+1])/.16)
    // Front and back centers move with the average of both legs.
    if(w)rows.push([i,w,smooth(.5+fitted[i]/.24)])
  }
  const rest=joints.map(i=>new Quaternion().fromArray(ref.rotations,4*i).invert()),turn=joints.map(()=>new Quaternion())
  const v=new Vector3(),sum=new Vector3(),from=joints.map(i=>new Vector3().fromArray(ref.joints,3*i))
  return (frame,out,tree,gap)=>{
    joints.forEach((i,k)=>turn[k].fromArray(frame.rotations,4*i).multiply(rest[k]))
    const part=(k,i)=>{
      const j=3*joints[k]
      v.fromArray(fitted,i).sub(from[k]).applyQuaternion(turn[k])
      v.x+=frame.joints[j];v.y+=frame.joints[j+1];v.z+=frame.joints[j+2]
      return v
    }
    for(const [i,w,left] of rows){
      // The cloth swings less than the legs that push it.
      sum.copy(part(0,i)).multiplyScalar(.2).addScaledVector(part(1,i),.8*left).addScaledVector(part(2,i),.8*(1-left))
      let x=out[i]+w*(sum.x-out[i]),y=out[i+1]+w*(sum.y-out[i+1]),z=out[i+2]+w*(sum.z-out[i+2])
      if(tree)for(let pass=0;pass<2&&tree.closest(x,y,z,.12,null);pass++){
        const d=gap-tree.dx*tree.nx-tree.dy*tree.ny-tree.dz*tree.nz
        if(d<=0)break
        x+=d*tree.nx;y+=d*tree.ny;z+=d*tree.nz
      }
      out[i]=x;out[i+1]=y;out[i+2]=z
    }
  }
}
