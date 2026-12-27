// Known motions for measuring video capture against ground truth. Runs in the
// page. Angles are turns about the character's rest axes: x left, y up, z front.
export async function known(){
  const {Quaternion,Vector3,Euler}=await import('/node_modules/three/build/three.module.js')
  const wave=(t,f=1,p=0)=>Math.sin(2*Math.PI*(f*t+p)),up=x=>.5-.5*Math.cos(2*Math.PI*x)
  // name -> [x,y,z] degrees, `root` lift in metres.
  const motions={
    arms:t=>({upperarm_l:[0,0,up(t/3)*125],upperarm_r:[0,0,-up(t/3)*125],lowerarm_l:['bend',up(t/1.5)*70],lowerarm_r:['bend',up(t/1.5+.5)*70]}),
    reach:t=>({upperarm_l:[-up(t/2)*95,0,0],upperarm_r:[-up(t/2+.5)*95,0,0],lowerarm_l:['bend',up(t/2+.5)*75],lowerarm_r:['bend',up(t/2)*75]}),
    walk:t=>{const s=wave(t),b=x=>Math.max(0,x);return {thigh_l:[-28*s,0,0],thigh_r:[28*s,0,0],calf_l:[8+48*b(wave(t,1,.18)),0,0],calf_r:[8+48*b(wave(t,1,.68)),0,0],
      upperarm_l:[22*s,0,-28],upperarm_r:[-22*s,0,28],spine_03:[0,8*s,0],pelvis:[0,-6*s,0]}},
    squat:t=>{const s=up(t/3);return {thigh_l:[-95*s,14*s,0],thigh_r:[-95*s,-14*s,0],calf_l:[110*s,0,0],calf_r:[110*s,0,0],foot_l:[-28*s,0,0],foot_r:[-28*s,0,0],pelvis:[13*s,0,0],spine_02:[12*s,0,0],upperarm_l:[-70*s,0,0],upperarm_r:[-70*s,0,0]}},
    turn:t=>({pelvis:[0,75*wave(t/3),0],upperarm_l:[0,0,45],upperarm_r:[0,0,-45],head:[0,20*wave(t/1.5),0]}),
    kick:t=>({thigh_r:[-85*up(t/1.5),0,0],calf_r:[70*up(t/1.5)*(1-up(t/1.5))*2,0,0],spine_02:[-10*up(t/1.5),0,0],upperarm_l:[-40,0,20],lowerarm_l:['bend',50],upperarm_r:[30,0,-15]}),
    bend:t=>({spine_01:[14*up(t/3),0,8*wave(t/3)],spine_02:[14*up(t/3),0,8*wave(t/3)],spine_03:[12*up(t/3),15*wave(t/3),6*wave(t/3)],head:[15*wave(t/1.5),0,0],upperarm_l:[0,0,35],upperarm_r:[0,0,-35]}),
    // Walk up to the camera, then gesture. The camera closes in on the face.
    approach:t=>{const w=1-Math.min(1,Math.max(0,(t-1.2)/.3)),g=Math.min(1,Math.max(0,(t-1.3)/.4)),s=wave(t)*w,b=x=>Math.max(0,x)*w
      return {thigh_l:[-28*s,0,0],thigh_r:[28*s,0,0],calf_l:[4+50*b(wave(t,1,.18)),0,0],calf_r:[4+50*b(wave(t,1,.68)),0,0],upperarm_l:[22*s,0,-28],upperarm_r:[-22*s,0,28],lowerarm_l:['bend',75*g],lowerarm_r:['bend',(60+25*wave(t))*g],head:[0,18*wave(t/1.5),0],pelvis:[0,20*g*wave(t/3),0]}},
    jump:t=>{const s=t%1.5,c=s<.45?up(s/.9*2/2):s<.9?0:up((s-.9)/.6)*.7;const k=s<.45?up(s/.45):s>=.9?up((s-.9)/.6)*.6:0;void c
      return {root:s>=.45&&s<.9?.35*4*((s-.45)/.45)*(1-(s-.45)/.45):0,thigh_l:[-55*k,0,0],thigh_r:[-55*k,0,0],calf_l:[85*k,0,0],calf_r:[85*k,0,0],foot_l:[-30*k,0,0],foot_r:[-30*k,0,0],upperarm_l:[-60*(1-k),0,20],upperarm_r:[-60*(1-k),0,-20]}}
  }
  function clip(name,length=3){
    const q=new Quaternion(),e=new Euler(0,0,0,'XYZ'),out=new Euler(0,0,0,'ZYX'),w=new Quaternion()
    return {length,fps:30,frames:length*30,body:true,external:true,sampler:()=>()=>({raw:[]}),bind(rig,rest){
      const id=n=>rig.jointNames.indexOf(n),at=n=>new Vector3().fromArray(rest.joints,3*id(n))
      return (t,d)=>{
        for(const [key,v] of Object.entries(motions[name](t))){
          if(key==='root')continue
          const i=id(key)
          if(v[0]==='bend'){
            const s=key.slice(-2),a=at('upperarm'+s),b=at(key),c=at('hand'+s)
            q.setFromAxisAngle(b.clone().sub(a).cross(c.sub(b)).normalize(),v[1]*Math.PI/180)
          }else q.setFromEuler(e.set(...v.map(x=>x*Math.PI/180),'XYZ'))
          w.fromArray(rest.rotations,4*i).normalize()
          out.setFromQuaternion(w.clone().invert().multiply(q).multiply(w),'ZYX')
          d[9*i+3]=out.x;d[9*i+4]=out.y;d[9*i+5]=out.z
        }
      }
    },lift:t=>motions[name](t).root??0}
  }
  return {names:Object.keys(motions),clip}
}
