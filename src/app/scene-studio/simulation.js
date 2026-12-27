export const step=1/120
export const anchor=Object.freeze({x:0,z:0,y:0,height:1.8,locked:true,visible:true})
export const kinds=['native','model','prop']
// One serializable record per scene entity. `height` is the displayed height in
// metres and drives uniform scale. sx and sz are width and depth relative to it.
// native: an editable Humanoit character. model: a rigged import. prop: a static mesh.
export function actor(name,asset,x=1){
  return {id:crypto.randomUUID().slice(0,8),kind:'model',parent:null,name,asset,
    x,y:0,z:0,pitch:0,yaw:0,roll:0,height:1.75,sx:1,sz:1,girth:.18,mass:0,
    visible:true,locked:false,collide:true,auto:true,firm:.5,soft:.5,bounce:.5,range:1,react:1,sway:1,grip:1,pose:null,hips:null,stiff:null,pushable:false,lips:true,bite:null,smoke:null,holdLeft:null,holdRight:null,skeleton:false,hidden:[],
    clip:-1,play:null,then:[],take:null,takeStart:0,speed:1,keys:[],motion:'none',vx:0,vy:0,vz:0}
}
export const radius=a=>(a.girth||.18)*a.height
// An explicit mass wins. Otherwise mass follows volume, 70 kg at 1.75 m.
export const massOf=a=>a.mass>0?a.mass:70*(a.height/1.75)**3
// `gravity` is off while the scene is paused and only an edit pushes things.
// `bodies` holds characters that collide by their limbs instead of a cylinder,
// `shaped` objects that collide by their surface.
export function simulate(list,dt=step,{gravity=true,bodies=null,shaped=null}={}){
  const fixed=a=>a.locked||!!shaped?.has(a.id)&&!a.pushable
  const exact=a=>bodies?.has(a.id)||shaped?.has(a.id)
  for(const a of list){
    if(!a.visible||fixed(a))continue
    if(gravity){
      a.vy-=9.81*dt
      a.y+=a.vy*dt
      if(a.y<=0){a.y=0;a.vy=0}
    }
    a.x+=a.vx*dt;a.z+=a.vz*dt
    // Feet grip the floor.
    const drag=Math.exp(-(bodies?.has(a.id)&&a.y<=0?4.5:2)*dt)
    a.vx*=drag;a.vz*=drag
  }
  for(let n=0;n<6;n++)for(let i=0;i<list.length;i++){
    const a=list[i]
    if(!a.visible||a.collide===false)continue
    for(let j=i+1;j<list.length;j++){
      const b=list[j]
      if(!b.visible||b.collide===false||fixed(a)&&fixed(b)||exact(a)&&exact(b)||a.y>=b.y+b.height||b.y>=a.y+a.height)continue
      const dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),gap=radius(a)+radius(b)-d
      if(gap<=0)continue
      const x=d?dx/d:1,z=d?dz/d:0
      const wa=fixed(a)?0:1/massOf(a),wb=fixed(b)?0:1/massOf(b)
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
