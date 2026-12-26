export const step=1/120
export const anchor=Object.freeze({x:0,z:0,y:0,height:1.8,locked:true,visible:true})
export function actor(name,asset,x=1){
  return {name,asset,x,y:0,z:0,yaw:0,height:1.75,visible:true,locked:false,clip:-1,speed:1,vx:0,vy:0,vz:0}
}
export const radius=a=>.18*a.height
export function simulate(list,dt=step){
  for(const a of list){
    if(!a.visible||a.locked)continue
    a.vy-=9.81*dt
    a.y+=a.vy*dt
    if(a.y<=0){a.y=0;a.vy=0}
    a.x+=a.vx*dt;a.z+=a.vz*dt
    const drag=Math.exp(-2*dt)
    a.vx*=drag;a.vz*=drag
  }
  for(let n=0;n<6;n++)for(let i=0;i<list.length;i++){
    const a=list[i]
    if(!a.visible)continue
    for(let j=i+1;j<list.length;j++){
      const b=list[j]
      if(!b.visible||a.locked&&b.locked||a.y>=b.y+b.height||b.y>=a.y+a.height)continue
      const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),gap=radius(a)+radius(b)-d
      if(gap<=0)continue
      const x=d?dx/d:1,z=d?dz/d:0
      const wa=a.locked?0:1/a.height**3,wb=b.locked?0:1/b.height**3
      const v=((b.vx||0)-(a.vx||0))*x+((b.vz||0)-(a.vz||0))*z
      const impulse=Math.max(0,-1.15*v)/(wa+wb)
      if(wa){
        a.x-=x*gap*wa/(wa+wb);a.z-=z*gap*wa/(wa+wb)
        a.vx-=x*impulse*wa;a.vz-=z*impulse*wa
      }
      if(wb){
        b.x+=x*gap*wb/(wa+wb);b.z+=z*gap*wb/(wa+wb)
        b.vx+=x*impulse*wb;b.vz+=z*impulse*wb
      }
    }
  }
}
