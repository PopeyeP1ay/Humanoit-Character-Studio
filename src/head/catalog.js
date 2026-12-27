import {starter} from '../content/starter.js'
import {browMuscles} from './brow-muscles.js'
// A presentation rig can be applied from the Face library but is not an
// independent Creator shape for precision editing or blending.
export const faceCards=Object.fromEntries(starter.faces.map(({id,...card})=>[id,card]))
export const presets=Object.fromEntries(Object.entries(faceCards).filter(([,card])=>!card.base))

// Retired identities still supply the original shape for saves and blend layers.
export const allPresets={
  ...presets,
  iris:{label:'Iris',values:{temples:-8,browHeight:19,browArch:12,eyeSize:24,eyeSpace:8,eyeTilt:18,bridge:-17,noseWidth:-24,noseLength:-15,tipAngle:12,cheekbone:31,cheekVolume:6,mouthWidth:-4,upperLip:26,lowerLip:21,jawWidth:-31,chinLength:-11,chinWidth:-14}},
  lena:{label:'Lena',values:{faceWidth:17,forehead:9,eyeSpace:-12,eyeTilt:-16,eyeOpen:14,noseWidth:11,noseLength:-26,cheekVolume:38,cheekbone:13,mouthWidth:20,upperLip:13,lowerLip:17,mouthHeight:5,chinLength:-26,jawWidth:-8}},
  mira:{label:'Mira',values:{temples:9,browHeight:18,browArch:18,eyeSize:12,eyeSpace:21,eyeTilt:31,noseWidth:36,bridge:-32,noseLength:-8,noseDepth:-20,tipAngle:11,cheekbone:28,cheekVolume:11,mouthWidth:28,upperLip:37,lowerLip:31,chinDepth:19,jawWidth:-7}},
  noa:{label:'Noa',values:{faceWidth:-21,forehead:8,temples:-13,browHeight:-5,eyeSize:7,eyeTilt:9,eyeDepth:-18,noseWidth:-18,bridge:18,noseLength:16,noseDepth:14,cheekbone:14,cheekVolume:-17,lowerLip:9,mouthWidth:-11,jawWidth:-8,chinDepth:9,chinLength:19}},
  orion:{label:'Orion',values:{faceWidth:22,temples:19,browHeight:-22,browDepth:35,browArch:-11,eyeSize:-6,eyeSpace:-7,eyeDepth:-16,bridge:23,noseWidth:17,noseDepth:22,noseLength:16,cheekbone:7,cheekVolume:-21,jawWidth:36,jawHeight:-26,chinLength:15,chinWidth:27,chinDepth:25,mouthWidth:11}},
  kai:{label:'Kai',values:{faceWidth:11,browHeight:-18,browArch:-21,eyeSize:5,eyeTilt:19,eyeOpen:-14,eyeSpace:17,noseWidth:9,bridge:-22,cheekbone:24,cheekVolume:-7,mouthWidth:10,lowerLip:13,chinWidth:18,jawWidth:22,chinLength:10}},
  ari:{label:'Ari',values:{faceWidth:-4,temples:-9,browHeight:-13,browDepth:19,eyeSpace:3,eyeOpen:-14,bridge:21,noseLength:32,noseDepth:26,tipAngle:-14,cheekbone:24,cheekVolume:-13,mouthWidth:13,chinWidth:12,chinLength:7,chinDepth:24,earSize:13}},
}

export function selectedPreset(head){
  const recipe=allPresets[head.recipe]?.settings
  return recipe&&recipe.preset===head.preset?head.recipe:head.preset
}

function presetShape(id){
  id=faceCards[id]?.base??id
  const settings=allPresets[id]?.settings
  // A finer shape stays editable in Precision, one side at a time.
  const {anatomy}=faceCards[id]??{}
  return settings?{...structuredClone(settings),recipe:id}:{preset:id,...(anatomy?{anatomy:{left:{...anatomy},right:{...anatomy}}}:{})}
}

export function faceSettings(preset='neutral',previous={}){
  const {expression={},rawExpression={},lashes='default',teeth={},scale=1}=previous
  return {values:{},symmetry:true,edits:{},strokes:{},pairedLayout:true,pins:[],transforms:{},blend:{},blendMode:'both',
    hfVariant:0,hfStrength:1,hfRegions:{},expression,rawExpression,...(previous.tissue===true?{tissue:true}:{}),lashes,teeth,...(previous.smileStyle?{smileStyle:previous.smileStyle}:{}),globalDelta:1,detailScale:1,scale,added:[],removed:[],...presetShape(preset)}
}

// Each operation is either a regional transform (patch name) or a sculpt
// marker delta (vertex). Positive X points to the model's anatomical left.
// Bilateral semantic sliders always adjust both halves.
export const semantics=[
  ['Proportions','faceWidth','Face width',['skullSide_L',5,0,0],['cheekbone_L',4.5,0,0],['cheek_L',4,0,0],['jaw_L',3.5,0,0],['ear_L',4.2,0,0]],
  ['Proportions','forehead','Forehead height',['forheadTop',0,5,0],['skullTop',0,7,0]],
  ['Proportions','temples','Temple width',['skullSide_L',5,0,0],['forhead_L',3,0,0]],
  ['Proportions','skullDepth','Cranial depth',['skullBack',0,0,-8],['skullTop',0,0,-3]],
  ['Brows','browHeight','Brow height',['forhead_L',0,4.2,0],[5117,0,1.8,0],[5120,0,2.6,0],[5118,0,2.2,0]],
  ['Brows','browArch','Arch',[5117,0,-2,0],[5120,0,5,0],[5118,0,-2,0]],
  ['Brows','browDepth','Brow projection',['forhead_L',0,0,4.8],[16044,0,0,2]],
  ['Eyes','eyeSize','Eye size',['eye_L',0,0,0,.135]],
  ['Eyes','eyeSpace','Eye spacing',['eye_L',4.75,0,0]],
  ['Eyes','eyeHeight','Eye height',['eye_L',0,3.8,0],['forhead_L',0,1.5,0]],
  ['Eyes','eyeDepth','Eye depth',['eye_L',0,0,4.25]],
  ['Eyes','eyeTilt','Outer tilt',['eye_L',0,0,0,0,0,0,8]],
  ['Eyes','eyeOpen','Opening',[4050,0,3.9,0],[7636,0,-2.9,0]],
  ['Eyes','eyeWidth','Corner span',[3891,4,0,-1],[4019,-2,0,.2]],
  ['Nose','bridge','Bridge',[2935,0,0,6.7],[9819,0,0,2.8]],
  ['Nose','noseWidth','Nostril width',[11424,6,0,0],[22588,2,0,0]],
  ['Nose','noseLength','Length',['nose',0,-3,0],[17088,0,-4.1,0],[17148,0,-2,0]],
  ['Nose','noseDepth','Projection',['nose',0,0,3.2],[17088,0,0,5]],
  ['Nose','tipAngle','Tip angle',[17088,0,5,0],[17148,0,2,0],['nose',0,0,0,0,-6]],
  ['Cheeks','cheekbone','Cheekbone prominence',['cheekbone_L',2,1.25,5],[5111,1,0,2]],
  ['Cheeks','cheekHeight','Cheekbone height',['cheekbone_L',0,4.1,0]],
  ['Cheeks','cheekVolume','Cheek fullness',['cheek_L',3.8,0,5],[5369,2,0,3],[3667,1,0,2]],
  ['Mouth','mouthWidth','Width',[6135,7.4,0,-1.1],[6099,2.4,0,0],[3121,2.4,0,0]],
  ['Mouth','mouthHeight','Mouth assembly height',['mouth',0,4.2,0]],
  ['Mouth','mouthDepth','Projection',['mouth',0,0,4.4]],
  ['Mouth','upperLip','Upper lip fullness',[2909,2,3.6,2.4],[6099,0,2.5,2.1]],
  ['Mouth','lowerLip','Lower lip fullness',[2879,0,-3.6,2.5],[3121,0,-2.1,1.9]],
  ['Mouth','cornerLift','Corner height',[6135,0,4.6,0],[6405,0,1.4,0]],
  ['Jaw and chin','jawWidth','Jaw width',['jaw_L',5.7,0,0],[5339,5,0,0]],
  ['Jaw and chin','jawHeight','Jaw angle',['jaw_L',0,6,0],[5339,0,3,0]],
  ['Jaw and chin','chinLength','Chin length',['chin',0,-4.7,0],['jaw',0,-3,0],[16958,0,-2.1,0]],
  ['Jaw and chin','chinDepth','Chin projection',['chin',0,0,5.5],[16958,0,0,2.8]],
  ['Jaw and chin','chinWidth','Chin width',[5542,6.2,0,0],[10985,3,0,0]],
  ['Ears','earSize','Ear size',['ear_L',0,0,0,.14]],
  ['Ears','earHeight','Ear height',['ear_L',0,5.6,0]],
  ['Ears','earAngle','Ear angle',['ear_L',1,0,0,0,0,-9],[8020,3,0,0],[8143,3,0,0]]
]
const def=(id,label,group,min=-100,max=100,step=1,value=0)=>({id,label,group,min,max,step,default:value})
export const controls=semantics.map(([group,id,label])=>def(id,label,group))
export const faces=[
  ['browRaise','Raise brows','Brows','browRaiseIn','browRaiseOuter'],
  ['browInner','Inner brow','Brows','browRaiseIn'],
  ['browOuter','Outer brow raise','Brows','browRaiseOuter'],
  ['browSpread','Brow spread','Brows','browLateral'],
  ['browDown','Knit brows','Brows','browDown'],
  ...browMuscles,
  ['browOuterL','Raise left brow','Brows','browRaiseOuterL',['browRaiseInL',.45]],
  ['browOuterR','Raise right brow','Brows','browRaiseOuterR',['browRaiseInR',.45]],
  ['browDownL','Lower left brow','Brows','browDownL'],
  ['browDownR','Lower right brow','Brows','browDownR'],
  ['blink','Blink','Eyes','eyeBlink'],
  ['blinkL','Blink left','Eyes','eyeBlinkL'],
  ['blinkR','Blink right','Eyes','eyeBlinkR'],
  ['widen','Widen eyes','Eyes','eyeWiden'],
  ['squint','Squint','Eyes','eyeSquintInner',['eyeCheekRaise',.48]],
  ['squintL','Squint left','Eyes','eyeSquintInnerL',['eyeCheekRaiseL',.48]],
  ['squintR','Squint right','Eyes','eyeSquintInnerR',['eyeCheekRaiseR',.48]],
  ['lidRelax','Relax upper lids','Eyes','eyeRelax'],
  ['lidRaise','Lift lower lids','Eyes','eyeLowerLidUp'],
  ['cheekRaise','Raise cheeks','Eyes','eyeCheekRaise'],
  ['lookX','Look left / right','Eyes','eyeLookLeft','eyeLookRight'],
  ['lookY','Look down / up','Eyes','eyeLookDown','eyeLookUp'],
  ['wrinkle','Wrinkle nose','Nose','noseWrinkle'],
  ['sneerL','Sneer left','Nose','noseWrinkleL',['mouthUpperLipRaiseL',.8]],
  ['sneerR','Sneer right','Nose','noseWrinkleR',['mouthUpperLipRaiseR',.8]],
  ['nostril','Flare nostrils','Nose','noseNostrilDilate'],
  ['smile','Smile','Mouth','mouthCornerPull',['eyeCheekRaise',.24],['mouthDimple',.12]],
  ['smileL','Smile left','Mouth','mouthCornerPullL',['eyeCheekRaiseL',.24],['mouthDimpleL',.12]],
  ['smileR','Smile right','Mouth','mouthCornerPullR',['eyeCheekRaiseR',.24],['mouthDimpleR',.12]],
  ['frown','Frown','Mouth','mouthCornerDepress'],
  ['purse','Purse lips','Mouth','mouthLipsPurseU','mouthLipsPurseD'],
  ['funnel','Round lips','Mouth','mouthFunnelU','mouthFunnelD'],
  ['lipContact','Hold lip corners','Mouth',['mouthLipsStickyLPh1',.63],['mouthLipsStickyRPh1',.63],['mouthLipsStickyLPh2',.74],['mouthLipsStickyRPh2',.74]],
  ['stretch','Stretch lips','Mouth','mouthStretch'],
  ['upperLip','Raise upper lip','Mouth','mouthUpperLipRaise'],
  ['lowerLip','Lower bottom lip','Mouth','mouthLowerLipDepress'],
  ['puff','Puff cheeks','Mouth','mouthCheekBlow'],
  ['cheekSuck','Suck in cheeks','Mouth','mouthCheekSuck'],
  ['lipPress','Press lips','Mouth','mouthLipsPress'],
  ['lipBite','Bite lower lip','Mouth','mouthLowerLipBite'],
  ['mouthShift','Shift mouth left / right','Mouth','mouthLeft','mouthRight'],
  ['jawOpen','Open jaw','Jaw','jawOpen'],
  ['jawShift','Shift jaw','Jaw','jawRight','jawLeft'],
  ['jawFwd','Jaw forward','Jaw','jawFwd'],
  ['jawClench','Clench jaw','Jaw','jawClench'],
  ['chinRaise','Raise chin','Jaw','jawChinRaiseD','jawChinRaiseU'],
  // Below zero the first entry applies, above zero the second. The jaw opens
  // along, because a tongue cannot pass closed teeth.
  ['tongueOut','Tongue in / out','Tongue',['tongueIn'],['tongueOut',['jawOpen',.36]]],
  ['tongueSize','Tongue scale','Tongue',['tongueNarrow','tongueThin'],['tongueWide','tongueThick']],
  ['tongueWidth','Narrow / wide','Tongue','tongueNarrow','tongueWide'],
  ['tongueThickness','Thin / thick','Tongue','tongueThin','tongueThick'],
  ['tongueSide','Move left / right','Tongue','tongueLeft','tongueRight'],
  ['tongueLift','Move down / up','Tongue','tongueDown','tongueUp'],
  ['tongueCurl','Curl tip down / up','Tongue','tongueTipDown','tongueTipUp'],
  ['tongueRoll','Roll sides up','Tongue',['tongueRoll',.7]]
]
export const signed=new Set(['lookX','lookY','jawShift','mouthShift','tongueOut','tongueSize','tongueWidth','tongueThickness','tongueSide','tongueLift','tongueCurl'])
export const expressions=faces.map(([id,label,group])=>def(id,label,group,signed.has(id)?-1:0,1,.01))
export const allExpressionPresets={
  neutral:{label:'Neutral',values:{}},
  smile:{label:'Smile',values:{smile:.76,upperLip:.19,jawOpen:.11}},
  laugh:{label:'Laugh',values:{smile:.91,squint:.53,jawOpen:.58,upperLip:.41,lowerLip:.28}},
  surprise:{label:'Surprise',values:{browRaise:.79,widen:.58,jawOpen:.41,funnel:.36}},
  browFurrow:{label:'Furrow',values:{corrugatorL:.85,corrugatorR:.85,depressorBrowL:.55,depressorBrowR:.55,procerus:.48}},
  browQuery:{label:'Question',values:{frontalLateralL:.82,frontalMedialL:.3,corrugatorR:.44,depressorBrowR:.32}},
  concern:{label:'Concern',values:{browInner:.65,browDown:.26,frown:.47}},
  blink:{label:'Blink',values:{blink:1}},
  teeth:{label:'Show teeth',values:{smile:.48,upperLip:.52,lowerLip:.57,jawOpen:.21}},
  // Everyday moods, then stronger ones, then play. The groups head the lists in the panel.
  grin:{group:'Happy',label:'Big grin',values:{smile:1,upperLip:.35,lowerLip:.3,cheekRaise:.4,jawOpen:.12}},
  softSmile:{group:'Happy',label:'Soft smile',values:{smile:.38,squint:.12}},
  joy:{group:'Happy',label:'Joy',values:{smile:.95,jawOpen:.4,browRaise:.45,cheekRaise:.45,upperLip:.3}},
  laughHard:{group:'Happy',label:'Laugh hard',values:{smile:1,squint:.85,blink:.55,jawOpen:.85,upperLip:.5,lowerLip:.3,wrinkle:.2}},
  proud:{group:'Happy',label:'Proud',values:{smile:.35,lidRelax:.35,chinRaise:.35,browOuter:.2}},
  love:{group:'Happy',label:'In love',values:{smile:.55,lidRelax:.45,browInner:.4,cheekRaise:.25}},
  relief:{group:'Happy',label:'Relief',values:{blink:.85,smile:.3,browInner:.35,jawOpen:.14,funnel:.12}},
  sad:{group:'Sad and afraid',label:'Sad',values:{browInner:.85,frown:.65,lidRelax:.35,lookY:-.25,chinRaise:.25}},
  cry:{group:'Sad and afraid',label:'Crying',values:{browInner:1,browDown:.3,frown:.85,squint:.7,blink:.35,stretch:.45,jawOpen:.28,chinRaise:.35,lowerLip:.3}},
  sob:{group:'Sad and afraid',label:'Sobbing',values:{browInner:1,browDown:.45,blink:.9,squint:.6,stretch:.6,frown:.7,jawOpen:.6,upperLip:.35,lowerLip:.3}},
  hurt:{group:'Sad and afraid',label:'Pain',values:{browDown:.85,blink:.8,squint:.8,wrinkle:.55,stretch:.6,upperLip:.4,lowerLip:.5,jawOpen:.12}},
  worry:{group:'Sad and afraid',label:'Worried',values:{browInner:.8,browDown:.25,widen:.2,lipBite:.35,frown:.25}},
  fear:{group:'Sad and afraid',label:'Fear',values:{browRaise:.7,browInner:.45,browDown:.3,widen:.95,stretch:.65,jawOpen:.25,lowerLip:.25}},
  terror:{group:'Sad and afraid',label:'Terror',values:{browRaise:.9,browInner:.5,widen:1,stretch:.7,jawOpen:.85,lowerLip:.35}},
  shy:{group:'Sad and afraid',label:'Shy',values:{smile:.32,lookY:-.5,lookX:.35,browInner:.35,lipPress:.3}},
  annoyed:{group:'Angry',label:'Annoyed',values:{browDown:.55,lidRelax:.35,lipPress:.5,frown:.25}},
  angry:{group:'Angry',label:'Angry',values:{browDown:1,widen:.35,squint:.3,wrinkle:.25,lipPress:.65,nostril:.6,jawClench:.7}},
  rage:{group:'Angry',label:'Rage',values:{browDown:1,widen:.55,wrinkle:.85,upperLip:.75,lowerLip:.7,stretch:.55,jawOpen:.32,nostril:.9}},
  shout:{group:'Angry',label:'Shout',values:{browDown:.9,squint:.4,wrinkle:.5,jawOpen:1,upperLip:.5,lowerLip:.5,nostril:.6,stretch:.25}},
  snarl:{group:'Angry',label:'Snarl',values:{browDown:.85,sneerL:1,sneerR:.35,upperLip:.35,jawClench:.5,squint:.3}},
  disgust:{group:'Angry',label:'Disgust',values:{wrinkle:.9,browDown:.55,upperLip:.55,frown:.4,squint:.45,chinRaise:.3}},
  contempt:{group:'Angry',label:'Contempt',values:{smileL:.6,lidRelax:.4,browOuterR:.5,lipPress:.2}},
  shock:{group:'Surprised',label:'Shock',values:{browRaise:1,widen:1,jawOpen:.8,funnel:.15}},
  awe:{group:'Surprised',label:'Awe',values:{browRaise:.6,widen:.55,jawOpen:.32,lookY:.45,smile:.12}},
  gasp:{group:'Surprised',label:'Gasp',values:{browRaise:.8,widen:.75,jawOpen:.55,funnel:.6}},
  confused:{group:'Thinking',label:'Confused',values:{browOuterL:.85,browDownR:.75,squintR:.4,mouthShift:-.35,frown:.15}},
  skeptical:{group:'Thinking',label:'Skeptical',values:{browOuterR:.95,browDownL:.55,lidRelax:.3,lipPress:.3,mouthShift:.3}},
  thinking:{group:'Thinking',label:'Thinking',values:{lookX:.55,lookY:.55,browDown:.25,purse:.35,mouthShift:.4}},
  focus:{group:'Thinking',label:'Focused',values:{browDown:.5,squint:.45,lipPress:.35}},
  bored:{group:'Thinking',label:'Bored',values:{lidRelax:.75,frown:.2,lookX:-.35}},
  sleepy:{group:'Thinking',label:'Sleepy',values:{lidRelax:1,blink:.45,browRaise:.25,jawOpen:.06}},
  yawn:{group:'Thinking',label:'Yawn',values:{blink:.85,browRaise:.45,jawOpen:1,funnel:.35,nostril:.4,tongueOut:-.4}},
  asleep:{group:'Thinking',label:'Asleep',values:{blink:1,jawOpen:.07}},
  wink:{group:'Playful',label:'Wink',values:{blinkL:1,smileL:.75,smile:.25,cheekRaise:.2}},
  winkRight:{group:'Playful',label:'Wink right',values:{blinkR:1,smileR:.75,smile:.25,cheekRaise:.2}},
  smirk:{group:'Playful',label:'Smirk',values:{smileR:.85,lidRelax:.25,browOuterL:.35}},
  flirt:{group:'Playful',label:'Flirt',values:{lidRelax:.5,smileL:.5,lipBite:.45,browOuterR:.4}},
  evil:{group:'Playful',label:'Evil grin',values:{smile:.9,browDown:.95,squint:.3,upperLip:.25,lowerLip:.35,jawOpen:.08}},
  kiss:{group:'Playful',label:'Kiss',values:{purse:1,funnel:.25,blink:.8}},
  duck:{group:'Playful',label:'Duck face',values:{purse:.75,funnel:.5,cheekSuck:.6,browRaise:.3}},
  puffed:{group:'Playful',label:'Puffed cheeks',values:{puff:1,lipPress:.4,widen:.25}},
  whistle:{group:'Playful',label:'Whistle',values:{purse:.85,funnel:.55,jawOpen:.08,browRaise:.25}},
  bite:{group:'Playful',label:'Bite lip',values:{lipBite:1,browInner:.25,smile:.15}},
  tongue:{group:'Tongue',label:'Tongue out',values:{tongueOut:1,jawOpen:.1}},
  cheeky:{group:'Tongue',label:'Cheeky',values:{tongueOut:.75,smile:.65,blinkL:1,cheekRaise:.3}},
  silly:{group:'Tongue',label:'Silly',values:{tongueOut:1,tongueSide:.7,widen:.85,browOuterL:.8,jawOpen:.25,smile:.35}},
  bleh:{group:'Tongue',label:'Yuck',values:{tongueOut:1,tongueLift:-.4,wrinkle:.75,browDown:.6,squint:.65,upperLip:.35,jawOpen:.25}},
  wildTongue:{group:'Tongue',label:'Rock tongue',values:{tongueOut:1,tongueSize:.7,jawOpen:.6,browDown:.7,widen:.7,smile:.4,lowerLip:.3}},
  lickLips:{group:'Tongue',label:'Lick lips',values:{tongueOut:.6,tongueLift:.6,jawOpen:.12,smile:.3,lidRelax:.2}},
  tongueRolled:{group:'Tongue',label:'Rolled tongue',values:{tongueOut:.8,tongueRoll:1,jawOpen:.12,funnel:.3}},
  tongueCurled:{group:'Tongue',label:'Curled tongue',values:{tongueCurl:1,tongueOut:.35,jawOpen:.4}},
}
export const expressionPresets=allExpressionPresets
export const toothModes=[
  ['length','Tooth length',0,1],['spacing','Spacing',2,3],['upperShift','Upper shift',4,5],
  ['lowerShift','Lower shift',6,7],['overbite','Overbite',8,9],['overjet','Overjet',-1,10],
  ['wear','Worn down',-1,11],['canine','Polycanine',-1,12],['recession','Receding gums',-1,13],
  ['narrow','Narrowness',-1,14]
]
export const teethControls=toothModes.map(([id,label,a])=>def(id,label,'Teeth',a<0&&id!=='overjet'?0:-1,1,.001))
teethControls.push(def('variation','Variation','Teeth',0,1,.001))
export const lashes=['default','LongCurl','LongSlightCurl','LongThickCurl','ShortFine','ShortSparse','ShortThin'].map(id=>({
  id,label:id==='default'?'Natural':id.replace(/([a-z])([A-Z])/g,'$1 $2')
}))
