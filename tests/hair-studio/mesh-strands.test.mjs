import test from 'node:test'
import assert from 'node:assert/strict'
import {fitMeshStrands,headFit} from '../../src/hair-studio/mesh-strands.js'
import {encodeAsset,decodeAsset,validateGroomAsset} from '../../src/hair-studio/import.js'
import {validateGroom,N,stride,guides} from '../../src/hair-studio/curves.js'

// A made-up head, 1/200 of a millimetre per unit, turned into landmarks and strands.
const unit=1/200,lift=.9
const at=([x,y,z])=>[x*unit,(y+120)*unit+lift,z*unit]
const marks={noseTip:at([0,-38,131]),browY:at([0,8,0])[1],mouthCleftY:at([0,-75,0])[1],chinY:at([0,-120,0])[1],
  earCenter:at([79,-22,-8]),craniumCenter:at([0,10,0]),craniumRadii:[79*unit,100*unit,95*unit]}
const radius=()=>100
function cloud(scalp,mustache){
  const n=scalp+mustache,t=12,positions=new Float32Array(n*t*3),colors=new Float32Array(n*t*3),strandGroupIds=new Uint8Array(n)
  for(let i=0;i<n;i++){
    const face=i>=scalp,a=face?((i-scalp)/mustache-.5)*.5:i*2.4,e=face?-.72:.1+1.3*((i*.618)%1)
    strandGroupIds[i]=+face
    for(let j=0;j<t;j++){
      const r=100+j*(face?.6:4)
      positions.set(at([Math.sin(a)*Math.cos(e)*r,Math.sin(e)*r,Math.cos(a)*Math.cos(e)*r]),(i*t+j)*3)
      colors.set(face?[.3,.1,.02]:[.02,.02,.02],(i*t+j)*3)
    }
  }
  return {strandCount:n,pointsPerStrand:t,positions,colors,strandGroupIds,marks}
}
test('landmarks give the scale of the model',()=>{
  const fit=headFit(marks)
  for(const s of fit.slice(0,3))assert.ok(Math.abs(s-200)<4,'scale '+fit)
  assert.throws(()=>headFit({...marks,chinY:marks.browY+1,mouthCleftY:marks.browY+.5}),/face/)
})
test('converted hair is a complete editable style with a pinned mustache',()=>{
  const {data,groom,color,zones}=fitMeshStrands(cloud(3000,600),radius)
  validateGroom(groom,true);validateGroomAsset(groom,data)
  const reopened=decodeAsset(encodeAsset(data))
  assert.equal(reopened.links.length,20000)
  assert.deepEqual(zones,{'Scalp hair':3000,'Mustache':600})
  const whiskers=groom.lockGroups.find(g=>g.name==='Mustache').guides
  assert.ok(whiskers.length>2&&whiskers.length<guides/2)
  assert.deepEqual(groom.edits.find(e=>e.op==='Pin').hits.map(h=>h[0]),whiskers)
  assert.ok(parseInt(groom.accent.slice(1,3),16)>parseInt(color.slice(1,3),16),'the mustache keeps its own color')
  for(const id of whiskers){
    const y=data.src[id*stride+1]*1000-1610
    assert.ok(y>-85&&y<-50,'mustache root at '+y)
  }
})
test('no strand starts or runs under the skin',()=>{
  const c=cloud(3000,0)
  // Squash the tips toward the center, as on a head smaller than ours.
  for(let i=0;i<c.strandCount;i++)for(let j=6;j<12;j++)for(let d=0;d<3;d++){
    const k=(i*12+j)*3+d,mid=at([0,0,0])[d];c.positions[k]=mid+(c.positions[k]-mid)*.6
  }
  const {data}=fitMeshStrands(c,radius)
  let low=1e9
  for(let i=0;i<20000*N;i+=7)low=Math.min(low,Math.hypot(data.fibers[i*3],data.fibers[i*3+1]-1.61,data.fibers[i*3+2]-.01)*1000)
  assert.ok(low>99.5,'lowest point '+low)
})
test('a model without hair is refused',()=>assert.throws(()=>fitMeshStrands(cloud(10,0),radius),/No usable hair/))
