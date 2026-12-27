// Amos Thorne, a retired harbour mechanic. An original character made only
// from Humanoit's own controls: no scan, photo or outside model is used.
import {calculate} from '../app/models.js'
import {saveAsset} from '../app/storage.js'
import {encodeAsset} from '../hair-studio/import.js'
import {setHairStyle} from '../hair-studio/library.js'
import {growWhiskers} from '../hair-studio/whiskers.js'
import {addGarmentPreset} from '../clothing/atelier.js'
import {setFabric} from '../clothing/wardrobe.js'

// Fills a new project. The beard is grown afterwards, since it needs his face.
export function amosCard(s){
  s.name='Amos Thorne'
  s.targets={28:-1.71}
  s.head.values={faceWidth:26,forehead:16,temples:-12,browHeight:-64,browDepth:88,browArch:-8,eyeSize:-40,eyeOpen:-38,eyeTilt:-44,eyeDepth:-66,
    bridge:58,noseWidth:66,noseLength:44,noseDepth:58,tipAngle:-34,cheekbone:52,cheekHeight:-14,cheekVolume:-66,mouthWidth:14,upperLip:-62,lowerLip:-34,cornerLift:-30,
    jawWidth:40,jawHeight:-30,chinWidth:48,chinLength:20,earSize:58,earHeight:-12}
  // Age sits in the folds: hollow cheeks, bags, heavy lids and a loose jaw.
  const age={hollow:86,tearTrough:100,smileLine:100,jowlPad:74,orbitalFullness:-20,nasalDrop:54,outerCanthus:-46,upperRoll:-50,glabellaDepth:86,
    rimDepth:60,cornerFold:70,foreheadRound:-36,dorsum:46,tipSpan:34,wingFlare:22,upperNeck:40,lidHood:80,lidPad:60,
    ageBrow:78,ageTemple:100,ageBags:92,ageCheek:80,ageMidface:88,ageFold:100,ageMouth:85,ageJowl:90,ageNose:62,ageFrown:88,ageForehead:92}
  // The bridge was broken once and leans a little to one side.
  s.head.anatomy={left:{...age,dorsum:72,wingFlare:34},right:{...age,dorsum:14,wingFlare:8}}
  Object.assign(s.look,{skin:'#cfa288',eyeColor:'#4a2c18',browColor:'#c9c3b8',lipColor:'#9c6c64',lipLowerColor:'#9c6c64',lipTint:4,lipGloss:8,
    skinTexture:100,skinRoughness:66,skinLines:100,skinDry:52,skinSpots:44,skinSun:40,skinEye:62,skinFlush:58,skinPoreScale:124,skinOil:18,browDensity:84,browLength:20})
  dress(s)
  // A lit cigarette, see scene-studio/cigarette.js.
  s.look.smoke={amount:1,glow:1,every:12,lasts:5}
  return s
}
const dye=(item,color,keys=Object.keys(item.regions))=>{for(const k of keys)if(item.regions[k])item.regions[k].material.color=color}
// The solver writes every body into the same arrays. `shown` is the character on
// screen, which has to keep its shape while this one is worked out.
function borrow(shown){
  const kept=[]
  const keep=(o,depth)=>{for(const v of Object.values(o??{})){
    if(ArrayBuffer.isView(v))kept.push([v,v.slice()])
    else if(depth&&v&&typeof v==='object'&&!Array.isArray(v))keep(v,depth-1)
  }}
  keep(shown,2)
  return ()=>{for(const [v,old] of kept)v.set(old)}
}
export async function growAmosHair(root,s,shown){
  const restore=borrow(shown)
  let made
  try{
    const model=calculate(root,s)
    made=growWhiskers({positions:model.head?.anchor??root.anchor,triangles:root.triangles})
  }finally{restore()}
  const item=await saveAsset(encodeAsset(made.data),made.name)
  setHairStyle(s,{groom:made.groom,color:made.color,item,name:made.name})
}
function dress(s){
  delete s.wardrobe
  const boots=addGarmentPreset(s,'boots')
  dye(boots,'#9a6d41',['whole','upper','facing'])
  const jeans=addGarmentPreset(s,'cargo')
  jeans.name='Work trousers';jeans.regions.pockets.fit.height=0
  dye(jeans,'#6b6a64',['whole','waistband','pockets','seams']);dye(jeans,'#3b2a1e',['straps'])
  const henley=addGarmentPreset(s,'longTee')
  henley.name='Henley';dye(henley,'#3d3e40');Object.assign(henley.regions.whole.fit,{length:165,ease:8})
  const coat=addGarmentPreset(s,'motoJacket')
  coat.name='Canvas work coat'
  for(const k of ['whole','body','sleeves','belt','welts'])setFabric(coat,k,'denim')
  setFabric(coat,'lapels','wool')
  dye(coat,'#7a4327',['whole','body','sleeves','belt']);dye(coat,'#613420',['welts']);dye(coat,'#c9a97c',['thread']);dye(coat,'#6b4c33',['lapels'])
  Object.assign(coat.regions.whole.fit,{length:125,ease:14})
  // Room for the elbow when the hand is at the mouth.
  coat.regions.sleeves.fit.ease=22
  const cap=addGarmentPreset(s,'beanie')
  dye(cap,'#1b2740')
  Object.assign(s.look,{clothing:true,shade:'studio'})
}
