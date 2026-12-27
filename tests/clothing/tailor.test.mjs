import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {cuts,draftGarment,fits,measureBody} from '../../src/clothing/tailor.js'
import {normalizePattern,validatePattern} from '../../src/clothing/pattern.js'
import {meshPattern} from '../../src/clothing/pattern-mesh.js'
import {createGarment} from '../../src/clothing/wardrobe.js'
import {sew,sewingInput} from '../../src/clothing/sew.js'
import {hangSkirt} from '../../src/clothing/hang.js'

// A plain mannequin made of closed tubes. No character files are needed.
const joints={pelvis:[0,.95,0],neck_01:[0,1.48,0],thigh_l:[.09,.9,0],thigh_r:[-.09,.9,0],calf_l:[.09,.48,0],calf_r:[-.09,.48,0],foot_l:[.09,.08,0],foot_r:[-.09,.08,0],
  upperarm_l:[.18,1.4,0],upperarm_r:[-.18,1.4,0],lowerarm_l:[.36,1.2,0],lowerarm_r:[-.36,1.2,0],hand_l:[.54,1,0],hand_r:[-.54,1,0]}
function mannequin(wide=1){
  const p=[],t=[],arm=[]
  function tube(a,b,radius,isArm=0,rings=28,sides=32){
    const axis=new Vector3(...b).sub(new Vector3(...a)),turn=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),axis.clone().normalize()),base=p.length/3
    const add=v=>{p.push(v.x+a[0],v.y+a[1],v.z+a[2]);arm.push(isArm)}
    for(let i=0;i<=rings;i++)for(let j=0;j<sides;j++){
      const u=i/rings,[rx,rz]=radius(u),w=2*Math.PI*j/sides
      add(new Vector3(Math.sin(w)*rx,u*axis.length(),Math.cos(w)*rz).applyQuaternion(turn))
    }
    for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){
      const q=base+i*sides+j,r=base+i*sides+(j+1)%sides
      t.push(q,r,r+sides,q,r+sides,q+sides)
    }
    const low=p.length/3;add(new Vector3());add(axis)
    for(let j=0;j<sides;j++)t.push(low,base+(j+1)%sides,base+j,low+1,base+rings*sides+j,base+rings*sides+(j+1)%sides)
  }
  // Hips, a narrower waist and a chest.
  tube([0,.8,0],[0,1.45,0],u=>{const y=.8+.65*u,w=wide*(.135+.045*Math.min(1,((y-1.05)/.16)**2));return [w,w*.7]})
  for(const x of [.09,-.09])tube([x,.02,0],[x,.84,0],u=>[.045+.035*u,.045+.035*u])
  for(const s of ['l','r'])tube(joints['upperarm_'+s],joints['hand_'+s],u=>[.05-.022*u,.05-.022*u],1)
  const positions=Float32Array.from(p),names=Object.keys(joints)
  return {body:{jointNames:names,triangles:Uint32Array.from(t),anchor:positions,regions:{bicep:Float32Array.from(arm)}},
    frame:{positions,joints:Float32Array.from(names.flatMap(n=>joints[n])),rotations:Float32Array.from(names.flatMap(()=>[0,0,0,1])),stature:170}}
}

test('Measurements follow the skin and ignore the arms',()=>{
  const a=mannequin(),b=mannequin(1.2),m=measureBody(a.body,a.frame),w=measureBody(b.body,b.frame)
  const ellipse=r=>{const s=.7*r;return 1000*Math.PI*(3*(r+s)-Math.sqrt((3*r+s)*(r+3*s)))}
  assert.ok(Math.abs(m.waist-ellipse(.135))<6,'waist '+m.waist)
  assert.ok(Math.abs(w.waist-ellipse(.162))<7,'wide waist '+w.waist)
  assert.ok(m.bust<ellipse(.18)+5&&m.bust>m.waist)
  assert.ok(Math.abs(m.shoulder-360)<1)
})

test('Every cut drafts a valid pattern in each fit and length',()=>{
  const {body,frame}=mannequin(),m=measureBody(body,frame)
  for(const cut in cuts)for(const fit in fits)for(const length of [60,100,140]){
    const pattern=draftGarment(cut,m,{fit,length}),saved=normalizePattern(JSON.parse(JSON.stringify(pattern)))
    validatePattern(pattern)
    assert.deepEqual(saved.tailor,{cut,fit,length})
    assert.deepEqual(saved.panels.map(p=>p.wrap),pattern.panels.map(p=>p.wrap))
  }
  assert.throws(()=>draftGarment('cape',m),/Choose a garment/)
  assert.throws(()=>draftGarment('skirt',{...m,waist:NaN}),/Could not measure/)
})

test('Drafts have no open slits or stretched triangles',()=>{
  const {body,frame}=mannequin(),m=measureBody(body,frame)
  for(const cut in cuts)for(const fit in fits){
    const pattern=draftGarment(cut,m,{fit}),item=createGarment('custom',{pattern}),{indices,rest2d}=meshPattern(pattern,{body,frame,item})
    let longest=0
    for(let i=0;i<indices.length;i+=3)for(let e=0;e<3;e++){
      const a=indices[i+e],b=indices[i+(e+1)%3]
      longest=Math.max(longest,1000*Math.hypot(rest2d[2*a]-rest2d[2*b],rest2d[2*a+1]-rest2d[2*b+1]))
    }
    assert.ok(longest<2.6*pattern.spacing,cut+' '+fit+' '+longest.toFixed(0)+' mm')
  }
})

test('A skirt is sewn around the body without entering it',()=>{
  const {body,frame}=mannequin(),pattern=draftGarment('skirt',measureBody(body,frame))
  pattern.spacing=24
  const item=createGarment('custom',{pattern}),mesh=meshPattern(pattern,{body,frame,item})
  const {positions,stats}=sew(sewingInput(body,frame,mesh,pattern,item,.004))
  assert.equal(positions.length,mesh.positions.length)
  assert.ok(positions.every(Number.isFinite))
  let inside=0,top=-Infinity,low=Infinity
  for(let i=0;i<positions.length;i+=3){
    const [x,y,z]=positions.slice(i,i+3)
    top=Math.max(top,y);low=Math.min(low,y)
    if(y>.86){const w=.135+.045*Math.min(1,((y-1.05)/.16)**2);if((x/w)**2+(z/(.7*w))**2<.95)inside++}
  }
  assert.equal(inside,0)
  assert.ok(stats.strain<.08,'strain '+stats.strain)
  assert.ok(top>1&&top<1.12&&low<.75&&low>.2,'hangs from the waist '+top+' to '+low)
})

test('A skirt between the legs follows both of them',()=>{
  const {body,frame}=mannequin(),fitted=Float32Array.from([0,.5,.1, .001,.5,.1, 0,1.2,.1]),hang=hangSkirt(body,frame,fitted)
  const next={...frame,rotations:frame.rotations.slice()},swing=(name,angle)=>new Quaternion().setFromAxisAngle(new Vector3(1,0,0),angle).toArray(next.rotations,4*body.jointNames.indexOf(name))
  swing('thigh_l',-.5);swing('thigh_r',.5)
  const out=fitted.slice();hang(next,out)
  assert.ok(Math.hypot(out[0]-out[3],out[1]-out[4],out[2]-out[5])<.01,'neighbours stay together')
  assert.deepEqual([...out.slice(6)],[...fitted.slice(6)])
})

test('A preview sends only solver garments to the cloth solver',async()=>{
  const {solvesPattern}=await import('../../src/motion/preview-outfit.js')
  const {body,frame}=mannequin(),pattern=draftGarment('skirt',measureBody(body,frame))
  assert.equal(solvesPattern({pattern}),false)
  assert.equal(solvesPattern({pattern:{...pattern,tailor:undefined}}),true)
  assert.equal(solvesPattern({type:'knitCrew'}),false)
})
