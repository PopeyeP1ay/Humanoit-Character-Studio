import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Euler,Vector3} from 'three'
import {moveCrowns} from '../../src/portrait/dentition.js'
test('crowns move exactly like a matrix does, and only in their own arch',()=>{
  const from=Float32Array.from({length:300},(_,i)=>Math.sin(i*1.7)*.1+i%3),to=new Float32Array(300).fill(9),p=new Vector3()
  const m=new Matrix4().makeRotationFromEuler(new Euler(.3,-1.1,.6)).scale(new Vector3(1.1,.9,1.02)).setPosition(.2,1.5,-.1)
  moveCrowns(from,to,30,270,m.elements)
  for(let i=30;i<270;i+=3){p.fromArray(from,i).applyMatrix4(m);for(let k=0;k<3;k++)assert.equal(to[i+k],Math.fround(p.getComponent(k)))}
  assert.ok(to.slice(0,30).every(v=>v===9)&&to.slice(270).every(v=>v===9))
})
