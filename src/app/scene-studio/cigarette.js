// A lit cigarette with ember, ash and smoke. It lives in scene space, so its smoke
// stays behind when the character moves. Everything here is drawn by code.
import {AdditiveBlending,BufferAttribute,BufferGeometry,CylinderGeometry,DynamicDrawUsage,Group,IcosahedronGeometry,InstancedBufferAttribute,InstancedBufferGeometry,
  InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,PlaneGeometry,Quaternion,ShaderMaterial,Vector3} from 'three'

const {sin,cos,exp,min,max,hypot}=Math
// Millimetres of a real one, in metres.
export const cigarette={radius:.0039,filter:.023,full:.084,least:.036,ash:.013}
const streams=2,trail=150,puffs=170,crumbs=14,rate=1/42
const noiseGLSL=`
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float cloud(vec2 p){return .55*soft(p)+.3*soft(p*2.1+7.)+.15*soft(p*4.3+19.);}`
const finishGLSL=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`
function shader(vertexShader,fragmentShader,extra={}){
  return new ShaderMaterial({transparent:true,depthWrite:false,side:2,uniforms:{tint:{value:new Vector3(.62,.66,.70)}},vertexShader,fragmentShader:noiseGLSL+fragmentShader,...extra})
}
// Slow swirling air. Its three parts have no divergence, so smoke never piles up.
function swirl(x,y,z,t,out){
  out[0]=sin(1.7*y+.9*t)+.5*sin(3.9*y-1.3*t+2.1*z);out[1]=.35*sin(2.3*x+1.1*t)+.2*sin(4.1*z-.7*t);out[2]=cos(1.9*y-.7*t+1.3)+.5*sin(4.3*y+1.1*t+1.7*x)
  return out
}
export function createCigarette(){
  const group=new Group(),body=new Group();group.name='Cigarette';group.add(body)
  const paper=new MeshStandardMaterial({color:0xf1eee6,roughness:.85}),cork=new MeshStandardMaterial({color:0xc48c4e,roughness:.8}),grey=new MeshStandardMaterial({color:0x8f8c88,roughness:1})
  const tube=new CylinderGeometry(1,1,1,20,1).rotateX(Math.PI/2).translate(0,0,.5)
  const band=new Mesh(tube,cork),stick=new Mesh(tube,paper),ash=new Mesh(new CylinderGeometry(.8,1,1,14,6).rotateX(Math.PI/2).translate(0,0,.5),grey)
  // Ash is lumpy and slightly bent.
  const lumps=ash.geometry.attributes.position
  for(let i=0;i<lumps.count;i++){const x=lumps.getX(i),y=lumps.getY(i),z=lumps.getZ(i),k=1+.13*sin(9*z+5*x)+.1*sin(23*z+7*y);lumps.setXYZ(i,x*k+.12*z*z,y*k-.1*z*z,z)}
  ash.geometry.computeVertexNormals()
  const heat={value:0},ember=new Mesh(new CylinderGeometry(1,1,1,20,3).rotateX(Math.PI/2).translate(0,0,.5),new ShaderMaterial({uniforms:{heat},
    vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:noiseGLSL+`varying vec3 p;uniform float heat;void main(){
      float crack=cloud(vec2(atan(p.y,p.x)*3.,p.z*5.)+heat*.7),edge=smoothstep(0.,.35,p.z)*(1.-.4*p.z);
      vec3 hot=mix(vec3(.9,.07,.01),vec3(1.9,.62,.12),clamp(heat*crack*1.6,0.,1.));
      gl_FragColor=vec4(mix(vec3(.035,.03,.028),hot,edge*smoothstep(.75-.6*heat,1.05-.5*heat,crack+.35)*(.35+heat)),1.);${finishGLSL}}`}))
  const halo=new Mesh(new PlaneGeometry(1,1),new ShaderMaterial({transparent:true,depthWrite:false,blending:AdditiveBlending,uniforms:{heat},
    vertexShader:'varying vec2 q;void main(){q=uv*2.-1.;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);float s=length(modelMatrix[0].xyz);gl_Position=projectionMatrix*(c+vec4(position.xy*s,.004,0.));}',
    fragmentShader:'varying vec2 q;uniform float heat;void main(){float r=dot(q,q);gl_FragColor=vec4(1.,.32,.07,heat*heat*.42*exp(-5.*r)*(1.-smoothstep(.6,1.,r)));}'}))
  for(const m of [band,stick,ash,ember]){m.castShadow=m===stick||m===band;body.add(m)}
  body.add(halo)
  // ---- thin smoke from the tip: ribbons that always face the camera
  const points=Array.from({length:streams},()=>[]),count=streams*trail*2
  const at=new BufferAttribute(new Float32Array(3*count),3),along=new BufferAttribute(new Float32Array(3*count),3),info=new BufferAttribute(new Float32Array(4*count),4)
  const ribbon=new BufferGeometry(),index=[]
  for(let s=0;s<streams;s++)for(let i=0;i<trail-1;i++){const a=2*(s*trail+i);index.push(a,a+1,a+2,a+1,a+3,a+2)}
  for(const [k,v] of Object.entries({position:at,along,info})){v.setUsage(DynamicDrawUsage);ribbon.setAttribute(k,v)}
  ribbon.setIndex(index)
  const wisps=new Mesh(ribbon,shader(`attribute vec3 along;attribute vec4 info;varying vec4 v;
    void main(){v=info;vec4 c=modelViewMatrix*vec4(position,1.);vec3 d=normalize((modelViewMatrix*vec4(along,0.)).xyz+vec3(0.,1e-5,0.)),side=cross(d,normalize(c.xyz));
      c.xyz+=side/max(length(side),.15)*info.x*info.y;gl_Position=projectionMatrix*c;}`,`
    uniform vec3 tint;varying vec4 v;
    void main(){float x=v.x,strand=exp(-5.*x*x)*.55+.75*exp(-90.*pow(x-.42*sin(v.w*2.3),2.))+.5*exp(-120.*pow(x+.5*cos(v.w*1.7+1.),2.));
      float a=v.z*strand*(1.-smoothstep(.75,1.,abs(x)))*(.55+.8*cloud(vec2(x*1.5,v.w*1.4)));
      if(a<.002)discard;gl_FragColor=vec4(tint,min(a,.85));${finishGLSL}}`))
  // ---- breath: soft clouds
  const cloudGeometry=new InstancedBufferGeometry(),quad=new PlaneGeometry(1,1)
  cloudGeometry.index=quad.index;cloudGeometry.setAttribute('position',quad.attributes.position)
  const middle=new InstancedBufferAttribute(new Float32Array(3*puffs),3),puff=new InstancedBufferAttribute(new Float32Array(4*puffs),4)
  for(const [k,v] of Object.entries({middle,puff})){v.setUsage(DynamicDrawUsage);cloudGeometry.setAttribute(k,v)}
  const breath=new Mesh(cloudGeometry,shader(`attribute vec3 middle;attribute vec4 puff;varying vec2 q;varying vec3 v;
    void main(){q=position.xy*2.;v=puff.yzw;float c=cos(puff.w),s=sin(puff.w);vec4 p=modelViewMatrix*vec4(middle,1.);p.xy+=mat2(c,s,-s,c)*position.xy*puff.x;gl_Position=projectionMatrix*p;}`,`
    uniform vec3 tint;varying vec2 q;varying vec3 v;
    void main(){float n=cloud(q*1.7+v.y*17.),r=length(q)+.55*(n-.5),a=v.x*(1.-smoothstep(.15,.95,r))*(.35+1.1*n);
      if(a<.002)discard;gl_FragColor=vec4(tint,a);${finishGLSL}}`))
  const clouds=[]
  // ---- ash that fell off
  const flakes=new InstancedMesh(new IcosahedronGeometry(1,0),grey,crumbs),falling=[]
  flakes.count=0
  for(const m of [wisps,breath,flakes])m.frustumCulled=false
  wisps.renderOrder=20;breath.renderOrder=21;halo.renderOrder=19
  group.add(wisps,breath,flakes)
  group.traverse(o=>{o.raycast=()=>{}})

  const tip=new Vector3(),last=new Vector3(),mouth=new Vector3(),out=new Vector3(),from=new Vector3(),lastMouth=new Vector3(),M=new Matrix4(),q=new Quaternion(),size=new Vector3(),w=[0,0,0]
  let clock=0,owed=0,burnt=0,ashes=.003,fresh=true,tapped=false,flow=0,breathOwed=0,scale=1,random=1
  const rnd=()=>{random=(random*16807)%2147483647;return random/2147483647}
  function clear(){for(const p of points)p.length=0;clouds.length=falling.length=0;fresh=true;owed=breathOwed=0}
  function drop(){
    const n=min(6,crumbs-falling.length)
    for(let i=0;i<n;i++)falling.push({p:tip.clone(),v:new Vector3((rnd()-.5)*.09,-.05*rnd(),(rnd()-.5)*.09),r:(.0009+.0019*rnd())*scale,a:0,turn:6*rnd()})
    ashes=.0015
  }
  // `pose` is the filter's end in the scene with z along the cigarette, `lips` the
  // mouth with z out of it. State comes from smokeAt.
  function update(dt,{pose,lips,state,settings}){
    dt=max(0,min(.1,dt));clock+=dt
    const {amount,glow,lasts}=settings,{full,least,radius:r,filter}=cigarette
    pose.decompose(body.position,body.quaternion,size);scale=size.x;body.scale.setScalar(scale)
    // It burns faster during a drag. A finished one is replaced by a new one.
    burnt+=dt/(60*lasts)*(.55+4*state.drag);if(burnt>=1){burnt=0;ashes=.002}
    ashes=min(cigarette.ash,ashes+dt*(full-least)/(60*lasts)*(.55+4*state.drag)*1.1)
    if(state.tap&&!tapped&&ashes>.004||ashes>=cigarette.ash)drop()
    tapped=state.tap
    const long=full-burnt*(full-least)-ashes
    band.scale.set(r*1.015,r*1.015,filter);stick.position.z=filter;stick.scale.set(r,r,long-filter)
    ember.position.z=long;ember.scale.set(r*.97,r*.97,.0042);ash.position.z=long+.0036;ash.scale.set(r*.93,r*.93,ashes)
    const flicker=.9+.1*sin(clock*13)+.05*sin(clock*31)
    heat.value=min(1.25,glow*(.32+.85*state.drag)*flicker)
    halo.position.z=long+.003;halo.scale.setScalar(.055*(.6+.5*state.drag))
    tip.set(0,0,long+.004).applyMatrix4(M.compose(body.position,body.quaternion,size.setScalar(scale)))
    mouth.setFromMatrixPosition(lips);out.setFromMatrixColumn(lips,2).normalize()
    if(!fresh&&(tip.distanceTo(last)>.6*scale||mouth.distanceTo(lastMouth)>.6*scale))clear()
    if(fresh){last.copy(tip);lastMouth.copy(mouth);fresh=false}
    // ---- wisps
    owed+=dt;const steps=Math.floor(owed/rate);owed-=steps*rate
    const life=3.3
    for(const [s,list] of points.entries()){
      for(const p of list){
        p.a+=dt;const k=min(1,p.a/1.5),rise=(.10+.13*exp(-p.a*1.1))*scale
        swirl(p.x*7/scale+3*s,p.y*6/scale,p.z*7/scale,clock*.8+s,w)
        const push=(.004+.085*k*k)*scale
        p.vx*=exp(-2.2*dt);p.vy*=exp(-2.2*dt);p.vz*=exp(-2.2*dt)
        p.x+=(p.vx+w[0]*push)*dt;p.y+=(p.vy+rise+.5*w[1]*push)*dt;p.z+=(p.vz+w[2]*push)*dt
      }
      // Several new points a frame are spread along the way the tip went.
      for(let i=1;i<=steps;i++){
        const f=i/steps,a=(steps-i)*rate+owed;from.lerpVectors(last,tip,f)
        list.unshift({x:from.x+.0012*scale*sin(clock*3+3*s),y:from.y+a*.2*scale,z:from.z+.0012*scale*cos(clock*3+3*s),vx:0,vy:0,vz:0,a,id:flow+i,
          k:(.62+.38*sin((flow+i)*.021+2*s))*(1-.75*state.drag)*amount})
      }
      while(list.length&&(list.length>trail||list.at(-1).a>life))list.pop()
      for(let i=0;i<trail;i++){
        const p=list[min(i,list.length-1)],n=list[min(i+1,list.length-1)],b=list[max(0,min(i,list.length-1)-1)],v=2*(s*trail+i),gone=!p||i>=list.length
        for(const j of [0,1]){
          at.setXYZ(v+j,p?.x??tip.x,p?.y??tip.y,p?.z??tip.z)
          along.setXYZ(v+j,p?b.x-n.x:0,p?b.y-n.y:1,p?b.z-n.z:0)
          const age=p?p.a/life:1
          info.setXYZW(v+j,j?1:-1,scale*(.0013+.03*age**1.25)*(s?.7:1),gone?0:.62*p.k*min(1,p.a*14)*(1-age)**1.6/(1+5*age),p?p.id*.022+9*s:0)
        }
      }
    }
    flow+=steps
    for(const v of [at,along,info])v.needsUpdate=true
    // ---- breath, leaves through the lips beside the cigarette
    for(const c of clouds){
      c.a+=dt;const slow=exp(-1.9*dt);c.v.multiplyScalar(slow)
      swirl(c.p.x*5/scale+c.s*9,c.p.y*5/scale,c.p.z*5/scale,clock*.7,w)
      c.p.addScaledVector(c.v,dt);c.p.x+=w[0]*.035*scale*dt;c.p.y+=(.045+.02*w[1])*scale*dt;c.p.z+=w[2]*.035*scale*dt
    }
    while(clouds.length&&clouds[0].a>clouds[0].l)clouds.shift()
    breathOwed+=dt*44*state.puff*(amount>0?1:0)
    while(breathOwed>=1){
      breathOwed--
      if(clouds.length>=puffs)clouds.shift()
      const speed=(.42+.2*rnd())*state.puff**.5*scale,side=()=>(rnd()-.5)*.17*scale
      clouds.push({p:mouth.clone().addScaledVector(out,.006*scale),v:out.clone().multiplyScalar(speed).add(from.set(side(),side()-.11*scale,side())),a:rnd()*.02,l:2.3+1.1*rnd(),s:rnd(),turn:6.28*rnd()})
    }
    clouds.forEach((c,i)=>{const age=c.a/c.l;middle.setXYZ(i,c.p.x,c.p.y,c.p.z);puff.setXYZW(i,scale*(.014+.17*age**.7),.26*min(1.6,amount)*min(1,c.a*9)*(1-age)**1.8/(1+1.6*age),c.s,c.turn+.4*c.a)})
    cloudGeometry.instanceCount=clouds.length;middle.needsUpdate=puff.needsUpdate=true;breath.visible=clouds.length>0
    // ---- falling ash
    for(const f of falling){f.a+=dt;f.v.y-=5.5*dt;f.v.multiplyScalar(exp(-1.4*dt));f.p.addScaledVector(f.v,dt);if(f.p.y<f.r){f.p.y=f.r;f.v.set(0,0,0)}}
    while(falling.length&&falling[0].a>4)falling.shift()
    falling.forEach((f,i)=>{q.set(sin(f.turn+3*f.a),cos(f.turn),.3,.5).normalize();flakes.setMatrixAt(i,M.compose(f.p,q,size.set(f.r,f.r*.6,f.r*1.3)))})
    flakes.count=falling.length;flakes.instanceMatrix.needsUpdate=true
    last.copy(tip);lastMouth.copy(mouth)
  }
  function dispose(){
    group.removeFromParent()
    group.traverse(o=>{o.geometry?.dispose();for(const m of [o.material].flat())m?.dispose()})
    flakes.dispose();quad.dispose()
  }
  return {group,update,clear,dispose,get tip(){return tip.clone()},get smoke(){return points[0].length+clouds.length},get ash(){return ashes},get heat(){return heat.value}}
}
// Where the filter's end is, with z along the cigarette. Between the lips it
// leans to one corner and hangs a little.
const held=new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),.24).multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),.13))).setPosition(.011,-.001,-.009)
export const lipPose=lips=>new Matrix4().multiplyMatrices(lips,held)
// Between the first two fingers, with the filter on the side of the palm.
// `at` gives a joint's place in the scene, `side` is l or r.
export function handPose(at,side,scale){
  const p=n=>at(n+'_'+side)
  const [i1,i2,i3,m1,m2,m3,k]=['index_01','index_02','index_03','middle_01','middle_02','middle_03','pinky_01'].map(p)
  if(![i1,i2,i3,m1,m2,m3,k].every(Boolean))return null
  const a=i2.clone().lerp(i3,.55),b=m2.clone().lerp(m3,.45),middle=a.clone().add(b).multiplyScalar(.5)
  const fingers=i2.clone().add(m2).sub(i1).sub(m1).normalize(),across=i1.clone().sub(k)
  // Away from the palm.
  const z=across.clone().cross(fingers).normalize();if(side==='l')z.negate()
  z.addScaledVector(fingers,.12).normalize()
  const x=across.addScaledVector(z,-across.dot(z)).normalize(),y=z.clone().cross(x)
  return new Matrix4().makeBasis(x.multiplyScalar(scale),y.multiplyScalar(scale),z.clone().multiplyScalar(scale)).setPosition(middle.addScaledVector(z,-.026*scale))
}
const pa=new Vector3(),pb=new Vector3(),qa=new Quaternion(),qb=new Quaternion(),sa=new Vector3(),sb=new Vector3()
export function between(a,b,t){
  if(t<=0||!b)return a
  if(t>=1)return b
  a.decompose(pa,qa,sa);b.decompose(pb,qb,sb)
  return new Matrix4().compose(pa.lerp(pb,t),qa.slerp(qb,t),sa.lerp(sb,t))
}
