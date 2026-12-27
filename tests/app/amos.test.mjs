import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stateFor} from '../../src/app/runtime.js'
import {normalizeProject} from '../../src/app/storage.js'
import {bodyPreset} from '../../src/app/studio-presets.js'
import {studioClips} from '../../src/motion/studio.js'
import {anatomy} from '../../src/head/anatomy.js'
import {regionalPresets} from '../../src/precision/region-presets.js'
import {sliders} from '../../src/precision/solve/parameters.js'

test('Amos opens with his face, clothes and cigarette, and saves them',()=>{
  const s=stateFor('amos','epic')
  assert.equal(s.name,'Amos Thorne')
  assert.deepEqual(s.wardrobe.items.map(i=>i.type).sort(),['beanie','boots','cargo','longTee','motoJacket'])
  assert.ok(s.head.anatomy.left.ageJowl>50)
  assert.ok(studioClips[bodyPreset('amos').motion])
  const back=normalizeProject(structuredClone(s))
  assert.deepEqual(back.look.smoke,s.look.smoke);assert.equal(back.preset,'amos')
  const broken=structuredClone(s);broken.look.smoke={amount:'x'}
  assert.equal(normalizeProject(broken).look.smoke,undefined)
  // Nothing of him stays behind in the next character.
  const next=stateFor('asian','epic')
  assert.equal(next.look.smoke,undefined);assert.ok(!next.head.anatomy?.left?.ageJowl)
})
test('Age presets only use Age shapes, and a photo never sets them',()=>{
  const ids=new Set(anatomy.Age.map(c=>c.id))
  for(const values of Object.values(regionalPresets.Age))for(const [k,v] of Object.entries(values)){assert.ok(ids.has(k),k);assert.ok(v>=0&&v<=100)}
  for(const p of sliders({values:{},anatomy:{left:{},right:{}}}))assert.ok(!ids.has(p.key),p.key)
})
