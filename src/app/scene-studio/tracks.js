export const motions=[['none','Still'],['turn','Turntable'],['sway','Sway'],['hop','Hop'],['bounce','Bounce and turn']]
export function setKey(a,t){
  const {x,y,z,yaw}=a
  const time=+t.toFixed(3)
  a.keys=a.keys.filter(k=>k.time!==time)
  a.keys.push({time,x,y,z,yaw})
  a.keys.sort((a,b)=>a.time-b.time)
}
export function sample(a,time){
  if(!a.keys.length)return
  const i=a.keys.findIndex(k=>k.time>=time)
  const end=a.keys.at(i),start=i>0?a.keys[i-1]:end
  const f=start===end?0:(time-start.time)/(end.time-start.time)
  for(const k of ['x','y','z'])a[k]=start[k]+(end[k]-start[k])*f
  const angle=end.yaw-start.yaw
  a.yaw=start.yaw+((angle%360+540)%360-180)*f
  if(f===1)a.yaw=end.yaw
  a.vx=a.vy=a.vz=0
}
export function motionOffset(a,clock){
  const t=clock*a.speed,phase=t*Math.PI
  const f=t%1
  switch(a.motion){
    case 'turn':return [0,phase/2]
    case 'sway':return [0,.5*Math.sin(phase)]
    case 'hop':return [1.2*f*(1-f),0]
    case 'bounce':return [.48*f*(1-f),.8*Math.sin(phase)]
    default:return [0,0]
  }
}
