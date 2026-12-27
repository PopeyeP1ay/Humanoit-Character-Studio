import test from 'node:test'
import assert from 'node:assert/strict'
import {facePresets,faceSections} from '../../src/content/face-presets.js'
import {starter} from '../../src/content/starter.js'
import {regionalPresets} from '../../src/precision/region-presets.js'

test('every face preset is complete, unique and in a section',()=>{
  const sections=faceSections.map(([id])=>id),ids=new Set(facePresets.map(f=>f.id))
  assert.equal(ids.size,facePresets.length)
  assert.equal(new Set(starter.faces.map(f=>f.id)).size,starter.faces.length)
  for(const s of sections)assert.equal(facePresets.filter(f=>f.section===s).length,12)
  for(const f of facePresets){
    assert.ok(f.id.startsWith(f.section+'-')&&f.label&&starter.faces.includes(f),f.id)
    const all=[...Object.values(f.values),...['left','right'].flatMap(side=>Object.values((f.anatomy?.[side])??f.anatomy??{}))].filter(v=>typeof v==='number')
    assert.ok(all.length&&all.every(v=>Number.isFinite(v)&&Math.abs(v)<=100),f.id)
  }
  const shapes=new Set(facePresets.map(f=>JSON.stringify([f.values,f.anatomy])))
  assert.equal(shapes.size,facePresets.length)
  assert.ok(regionalPresets)
})
