// Invented faces, authored for Humanoit with its own sliders. None is modelled
// on a real person. Values are the sliders in Face → Shape, look is the skin,
// eye, brow and lip appearance. The IDs are part of saved projects.
import {regionalPresets} from '../precision/region-presets.js'

const face=(section,id,label,values,anatomy,look)=>({id:section+'-'+id,label,section,recommendedFill:'realistic',values,anatomy,look})
const man=(...a)=>face('male',...a),woman=(...a)=>face('female',...a)
// Regional shapes from Precision added together, then adjusted one by one.
function form(list,own={}){
  const sum={}
  for(const item of list){
    const [region,name]=item.split(':')
    for(const [id,v] of Object.entries(regionalPresets[region][name]))sum[id]=(sum[id]??0)+v
  }
  return Object.fromEntries(Object.entries({...sum,...own}).filter(([,v])=>v).map(([id,v])=>[id,Math.max(-100,Math.min(100,v))]))
}
// Skin, iris, brow and lip color, then any other appearance setting.
const tone=(skin,eyeColor,browColor,lipColor,more={})=>({skin,eyeColor,browColor,lipColor,lipLowerColor:lipColor,...more})
const rough={skinTexture:78,skinRoughness:60,browDensity:88,lipTint:4,lipGloss:10,skinPoreScale:118}
const soft={skinTexture:48,skinRoughness:46,browDensity:62,lipTint:26,lipGloss:38}

export const faceSections=[['male','Male'],['female','Female']]
export const facePresets=[
  man('adrian','Adrian',{faceWidth:18,temples:16,browHeight:-55,browDepth:81,browArch:-55,eyeSize:-29,eyeOpen:-26,eyeDepth:-49,bridge:60,noseWidth:16,noseLength:29,noseDepth:34,cheekbone:34,cheekVolume:-44,mouthWidth:21,upperLip:-44,lowerLip:-13,jawWidth:46,jawHeight:-49,chinLength:36,chinWidth:68,chinDepth:55},
    form(['Outline:Square','Lower jaw:Angular','Skeleton:Broad jaw','Brows:Full','Eyes:Deep set','Tissue:Sculpted','Chin:Cleft'],{lidUpper:-22,chinSquare:70,masseter:22,foreheadRound:-50,glabellaDepth:60,upperNeck:70,jawFlare:8,taper:-16,angleSpan:12,boneSpan:10,gonialAngle:30,masseterBulk:0,jawSlope:-25}),
    tone('#c8926f','#5b7f95','#2c1c16','#a3645b',{...rough})),
  man('marcus','Marcus',{faceWidth:29,forehead:18,temples:23,browHeight:-34,browDepth:70,browArch:-34,eyeSize:-10,eyeSpace:16,eyeDepth:-23,bridge:-21,noseWidth:96,noseDepth:18,noseLength:8,cheekbone:57,cheekVolume:-16,mouthWidth:44,upperLip:81,lowerLip:86,mouthDepth:36,jawWidth:42,jawHeight:-36,chinWidth:57,chinDepth:29,chinLength:16,earSize:-16},
    form(['Outline:Square','Nose:Broad','Lips:Full','Brows:Full','Upper jaw:Broad','Lower jaw:Defined'],{masseter:30,glabellaDepth:50,rimDepth:50,foreheadRound:-35,upperNeck:80,chinSquare:50,jawFlare:12,taper:-20,jawSlope:-20}),
    tone('#6b4230','#3a2216','#15100e','#7d4a42',{...rough,skinOil:40})),
  man('kenji','Kenji',{faceWidth:21,temples:-8,browHeight:18,browDepth:16,browArch:-44,eyeSize:-16,eyeSpace:29,eyeTilt:39,eyeOpen:-44,eyeDepth:39,bridge:-52,noseWidth:29,noseLength:-8,noseDepth:-18,cheekbone:62,cheekHeight:29,cheekVolume:-10,mouthWidth:-5,upperLip:-10,lowerLip:21,jawWidth:44,jawHeight:-21,chinLength:5,chinWidth:26,chinDepth:18},
    form(['Eyes:Hooded','Outline:Diamond','Brows:Straight','Lower jaw:Angular','Cheeks:Sculpted'],{cornerFold:80,globeDepth:40,lidFold:-60,dorsum:-20,chinSquare:35,upperNeck:40,hairMidWidth:30}),
    tone('#d9a582','#3b2417','#17110f','#ad6a61',{...rough,browDensity:80,skinTexture:58})),
  man('mateo','Mateo',{faceWidth:-8,browHeight:-29,browDepth:52,browArch:13,eyeSize:16,eyeTilt:13,eyeDepth:-26,bridge:44,noseWidth:13,noseLength:21,noseDepth:29,tipAngle:-13,cheekbone:47,cheekVolume:-34,mouthWidth:18,upperLip:29,lowerLip:47,jawWidth:47,jawHeight:-29,chinLength:16,chinWidth:39,chinDepth:36},
    form(['Outline:Oval','Lower jaw:Defined','Brows:Full','Nose:Straight','Tissue:Sculpted'],{chinSquare:50,masseter:35,foreheadRound:-40,glabellaDepth:35,dorsum:40,chinCleft:40,upperNeck:55,jawFlare:10}),
    tone('#b67d57','#54331d','#1d1411','#a35a52',{...rough,browDensity:96})),
  man('elias','Elias',{faceWidth:-44,forehead:26,temples:-26,browHeight:-13,browDepth:44,browArch:-13,eyeSize:5,eyeSpace:-13,eyeTilt:-18,eyeDepth:-44,bridge:73,noseWidth:-26,noseLength:60,noseDepth:52,tipAngle:-26,cheekbone:39,cheekHeight:21,cheekVolume:-78,mouthWidth:-8,upperLip:-34,lowerLip:-5,jawWidth:5,chinLength:65,chinWidth:13,chinDepth:26,earSize:21},
    form(['Outline:Long','Eyes:Deep set','Cheeks:Sculpted','Nose:Convex','Skeleton:Long jaw','Lips:Narrow'],{foreheadRound:-30,glabellaDepth:30,tipSpan:-30,chinSquare:30,upperNeck:10}),
    tone('#e3b79f','#6f8f8a','#5a3a24','#b5736a',{...rough,skinTexture:66,skinFlush:46,browDensity:74})),
  man('omar','Omar',{faceWidth:5,forehead:10,browHeight:-44,browDepth:60,browArch:29,eyeSize:26,eyeSpace:-8,eyeTilt:5,eyeDepth:-34,bridge:94,noseWidth:34,noseLength:52,noseDepth:68,tipAngle:-44,cheekbone:29,cheekVolume:-29,mouthWidth:13,upperLip:5,lowerLip:31,jawWidth:49,jawHeight:-23,chinLength:31,chinWidth:36,chinDepth:34},
    form(['Nose:Convex','Brows:Full','Eyes:Defined rim','Outline:Square','Tissue:Sculpted'],{browInnerY:-40,hairStart:-50,glabellaDepth:60,foreheadRound:-30,nasalDrop:50,chinPad:30,upperNeck:60,taper:-10,jawFlare:12,jawSlope:-15}),
    tone('#a8714e','#432616','#120d0c','#92564d',{...rough,browDensity:100})),
  man('viktor','Viktor',{faceWidth:44,forehead:-13,temples:39,browHeight:-70,browDepth:100,browArch:-73,eyeSize:-44,eyeSpace:-5,eyeOpen:-34,eyeDepth:-68,bridge:31,noseWidth:52,noseLength:18,noseDepth:26,cheekbone:47,cheekVolume:-21,mouthWidth:34,upperLip:-70,lowerLip:-36,jawWidth:62,jawHeight:-75,chinLength:34,chinWidth:80,chinDepth:60,earSize:16},
    form(['Outline:Square','Skeleton:Broad jaw','Lower jaw:Angular','Eyes:Hooded','Brows:Straight','Lips:Narrow'],{masseter:34,angleSpan:18,rimDepth:90,glabellaDepth:90,browPeakY:-60,foreheadRound:-70,tipSpan:50,wingFlare:20,chinSquare:90,upperNeck:100,upperRoll:-50,jawFlare:14,taper:-24,boneSpan:14,gonialAngle:30,jawSlope:-25}),
    tone('#dba78c','#7e9db0','#6b4a31','#ad6f66',{...rough,skinTexture:88,skinFlush:54,browDensity:78})),
  man('jonah','Jonah',{faceWidth:-13,forehead:8,browHeight:16,browDepth:-5,browArch:-16,eyeSize:36,eyeOpen:21,eyeSpace:5,eyeTilt:-13,bridge:10,noseWidth:10,noseLength:-16,noseDepth:5,tipAngle:23,cheekbone:13,cheekVolume:23,mouthWidth:5,upperLip:10,lowerLip:29,jawWidth:16,chinLength:-13,chinWidth:18,chinDepth:10,earSize:34,earAngle:57},
    form(['Outline:Oval','Nose:Upturned','Eyes:Wide awake','Lower jaw:Rounded','Brows:Fine'],{apple:40,chinPad:35,foreheadRound:20,tipSpan:30,hairMidWidth:20,supratip:10,rimLift:12,tipLift:40}),
    tone('#e8bea4','#71906a','#8a5a34','#bd746b',{...rough,skinTexture:50,skinFreckles:52,skinClusters:40,skinFlush:48,browDensity:58})),
  man('raj','Raj',{faceWidth:10,forehead:5,browHeight:-23,browDepth:39,browArch:18,eyeSize:34,eyeDepth:-18,eyeTilt:-5,bridge:39,noseWidth:47,noseLength:26,noseDepth:31,tipAngle:-18,cheekbone:16,cheekVolume:21,mouthWidth:16,upperLip:34,lowerLip:57,jawWidth:34,jawHeight:-13,chinLength:5,chinWidth:29,chinDepth:16},
    form(['Outline:Round','Brows:Full','Eyes:Defined rim','Nose:Straight','Lips:Full'],{tipSpan:40,wingFlare:30,lowerPad:40,chinSquare:35,glabellaDepth:30,taper:-6,upperNeck:55,tearTrough:80}),
    tone('#8f5d40','#38200f','#110c0b','#83483f',{...rough,browDensity:100,skinEye:44})),
  man('tane','Tane',{faceWidth:60,temples:34,browHeight:-29,browDepth:57,browArch:-29,eyeSize:-8,eyeSpace:34,eyeTilt:16,eyeOpen:-16,eyeDepth:-5,bridge:-29,noseWidth:100,noseLength:5,noseDepth:23,cheekbone:75,cheekVolume:39,mouthWidth:57,upperLip:47,lowerLip:62,jawWidth:50,jawHeight:-52,chinLength:13,chinWidth:81,chinDepth:26},
    form(['Outline:Square','Nose:Broad','Lips:Wide','Brows:Full','Upper jaw:Broad','Tissue:Full','Skeleton:Broad jaw'],{upperWidth:80,masseter:28,glabellaDepth:50,rimDepth:40,foreheadRound:-30,chinSquare:70,upperNeck:100,upperRoll:35,lowerRoll:40,jawFlare:8,taper:-12,boneSpan:0,buccalPad:0,jawSlope:-15}),
    tone('#8a5a3f','#34200f','#130e0c','#855048',{...rough,skinTexture:74,browDensity:92})),
  man('silas','Silas',{faceWidth:-18,forehead:29,temples:-31,browHeight:-36,browDepth:75,browArch:-23,eyeSize:-34,eyeTilt:-39,eyeOpen:-42,eyeDepth:-73,bridge:52,noseWidth:29,noseLength:70,noseDepth:44,tipAngle:-39,cheekbone:60,cheekHeight:-18,cheekVolume:-100,mouthWidth:16,upperLip:-81,lowerLip:-52,cornerLift:-34,jawWidth:34,jawHeight:-26,chinLength:49,chinWidth:36,chinDepth:44,earSize:57,earHeight:-18},
    form(['Outline:Long','Eyes:Hooded','Cheeks:Sculpted','Nose:Convex','Lips:Narrow','Tissue:Lean'],{hollow:100,tearTrough:100,smileLine:100,jowlPad:60,orbitalFullness:-60,nasalDrop:60,outerCanthus:-50,upperRoll:-80,glabellaDepth:60,hairMidWidth:40,temporalPad:-80,globeDepth:-60}),
    tone('#d6a48c','#83949c','#8d8580','#a56f69',{...rough,skinTexture:100,skinLines:92,skinDry:40,skinSpots:42,skinSun:26,skinEye:60,browDensity:64})),
  man('leo','Leo',{faceWidth:-21,temples:-8,browHeight:5,browDepth:21,browArch:10,eyeSize:31,eyeSpace:10,eyeTilt:31,eyeOpen:5,bridge:29,noseWidth:-18,noseLength:5,noseDepth:16,tipAngle:13,cheekbone:57,cheekHeight:36,cheekVolume:-39,mouthWidth:5,upperLip:39,lowerLip:44,jawWidth:14,jawHeight:-34,chinLength:10,chinWidth:21,chinDepth:29},
    form(['Outline:Heart','Cheeks:Sculpted','Lower jaw:Defined','Brows:Lifted','Nose:Straight','Lips:Bow'],{hairMidWidth:40,hairInnerWidth:30,outerCanthus:40,chinSquare:35,jawFlare:6,taper:20,foreheadRound:-20,upperNeck:30,angleSpan:0}),
    tone('#dba88a','#4f7a74','#3a2519','#b8686a',{...rough,skinTexture:46,browDensity:80,lipTint:12})),

  woman('elena','Elena',{faceWidth:-23,temples:-8,browHeight:23,browDepth:-21,browArch:44,eyeSize:44,eyeSpace:8,eyeTilt:23,eyeOpen:13,bridge:10,noseWidth:-44,noseLength:-13,noseDepth:5,tipAngle:26,cheekbone:55,cheekHeight:29,cheekVolume:-8,mouthWidth:5,upperLip:47,lowerLip:49,jawWidth:-44,jawHeight:18,chinLength:-5,chinWidth:-34,chinDepth:10},
    form(['Outline:Heart','Eyes:Wide awake','Brows:Arched','Nose:Narrow','Lips:Bow','Cheeks:Sculpted'],{hollow:-40,outerCanthus:40,upperNeck:-60,upperEdge:20}),
    tone('#dba585','#4c6f52','#35221a','#b8545c',{...soft})),
  woman('amara','Amara',{faceWidth:-5,forehead:29,temples:5,browHeight:26,browDepth:-13,browArch:34,eyeSize:47,eyeSpace:21,eyeTilt:31,eyeOpen:10,bridge:-34,noseWidth:62,noseLength:-13,noseDepth:-5,tipAngle:13,cheekbone:75,cheekHeight:34,cheekVolume:8,mouthWidth:29,upperLip:96,lowerLip:94,mouthDepth:26,jawWidth:-23,jawHeight:10,chinLength:3,chinWidth:-16,chinDepth:5},
    form(['Outline:Oval','Lips:Full','Nose:Broad','Brows:Arched','Eyes:Wide awake','Cheeks:Sculpted'],{hollow:-35,wingFlare:-30,outerCanthus:50,upperNeck:-60,foreheadRound:40}),
    tone('#5f3a2a','#2f1b10','#120d0b','#8d4644',{...soft,skinOil:42,lipGloss:46})),
  woman('yuna','Yuna',{faceWidth:5,browHeight:36,browDepth:-34,browArch:-34,eyeSize:34,eyeSpace:26,eyeTilt:29,eyeOpen:-10,eyeDepth:49,bridge:-60,noseWidth:-23,noseLength:-21,noseDepth:-18,tipAngle:18,cheekbone:29,cheekVolume:31,mouthWidth:-34,upperLip:29,lowerLip:39,jawWidth:-39,jawHeight:21,chinLength:-18,chinWidth:-42,chinDepth:3},
    form(['Outline:Round','Eyes:Soft lids','Brows:Straight','Nose:Soft','Lips:Bow','Chin:Tapered'],{upperWidth:-40,taper:70,cornerFold:60,lidPad:20,upperNeck:-80,jawFlare:-50,globeDepth:30,bridgeSpan:-20}),
    tone('#f0c6ad','#3d2418','#2a1b16','#cf5f68',{...soft,lipGradient:46,browDensity:50})),
  woman('sofia','Sofia',{faceWidth:-8,browHeight:8,browDepth:5,browArch:62,eyeSize:39,eyeTilt:18,eyeDepth:-18,bridge:39,noseWidth:5,noseLength:10,noseDepth:18,tipAngle:5,cheekbone:44,cheekVolume:5,mouthWidth:36,upperLip:60,lowerLip:70,jawWidth:-8,jawHeight:-10,chinLength:3,chinWidth:-10,chinDepth:18},
    form(['Outline:Oval','Brows:Arched','Lips:Full','Eyes:Defined rim','Nose:Straight','Lips:Wide'],{hairMidWidth:25,lidPad:-30,apple:35,dimple:40,upperNeck:-40}),
    tone('#bd835c','#4b2d18','#1d1410','#ad4a4f',{...soft,browDensity:84})),
  woman('freya','Freya',{faceWidth:-13,forehead:13,temples:-5,browHeight:13,browDepth:-8,browArch:10,eyeSize:29,eyeSpace:18,eyeTilt:-10,eyeDepth:-10,bridge:26,noseWidth:-29,noseLength:5,noseDepth:13,tipAngle:34,cheekbone:68,cheekHeight:39,cheekVolume:-26,mouthWidth:10,upperLip:5,lowerLip:21,jawWidth:5,jawHeight:-21,chinLength:16,chinWidth:-5,chinDepth:23},
    form(['Outline:Diamond','Cheeks:Sculpted','Nose:Upturned','Brows:Fine','Eyes:Wide awake','Lower jaw:Defined'],{templeCurve:30,hollow:-10,upperNeck:-50,lidFoldHeight:-20,supratip:10,rimLift:10,tipLift:40}),
    tone('#f2cbb6','#7fa3b8','#a97f55','#c9777a',{...soft,skinFlush:48,skinFreckles:26,browDensity:52})),
  woman('leila','Leila',{faceWidth:-18,browHeight:3,browDepth:10,browArch:73,eyeSize:57,eyeSpace:-5,eyeTilt:26,eyeOpen:16,eyeDepth:-21,bridge:73,noseWidth:-5,noseLength:29,noseDepth:36,tipAngle:-10,cheekbone:52,cheekVolume:-13,mouthWidth:8,upperLip:42,lowerLip:57,jawWidth:-29,jawHeight:8,chinLength:10,chinWidth:-26,chinDepth:18},
    form(['Outline:Oval','Brows:Arched','Eyes:Defined rim','Nose:Convex','Lips:Bow','Brows:Full'],{lidPad:-20,lidUpper:35,outerCanthus:50,tipSpan:-40,wingFlare:-40,upperNeck:-55,lipSpan:-15}),
    tone('#c48e6a','#5b3a1c','#140e0d','#a94c50',{...soft,browDensity:100})),
  woman('priya','Priya',{faceWidth:10,browHeight:10,browDepth:-5,browArch:39,eyeSize:55,eyeOpen:18,eyeTilt:5,bridge:21,noseWidth:29,noseLength:5,noseDepth:10,tipAngle:8,cheekbone:26,cheekVolume:44,mouthWidth:13,upperLip:52,lowerLip:65,jawWidth:-18,chinLength:-16,chinWidth:-13,chinDepth:3},
    form(['Outline:Round','Eyes:Wide awake','Brows:Tapered','Lips:Full','Nose:Soft','Cheeks:Full'],{upperWidth:-30,hollow:20,taper:40,tearTrough:40,upperNeck:-50,lidFold:40}),
    tone('#9a6545','#351e10','#120d0b','#96464a',{...soft,browDensity:90})),
  woman('ruby','Ruby',{faceWidth:18,forehead:-5,browHeight:21,browDepth:-26,browArch:16,eyeSize:44,eyeOpen:29,eyeSpace:10,eyeTilt:-13,bridge:-26,noseWidth:5,noseLength:-22,noseDepth:-3,tipAngle:34,cheekbone:18,cheekVolume:75,mouthWidth:-5,upperLip:23,lowerLip:36,cornerLift:23,jawWidth:-16,jawHeight:26,chinLength:-20,chinWidth:-21,chinDepth:-5,earSize:13,earAngle:34},
    form(['Outline:Heart','Nose:Upturned','Cheeks:Full','Eyes:Wide awake','Brows:Fine','Lips:Lifted','Chin:Rounded'],{dimple:80,upperNeck:-70,chinRise:0,chinPad:20,chinPoint:10,septum:0,supratip:8,rimLift:8,apple:50,lowerPad:20,tipLift:35}),
    tone('#f3cdb9','#6f9a78','#a65c34','#cf6f6c',{...soft,skinFreckles:80,skinClusters:74,skinFreckleDark:62,skinFlush:58,browDensity:50})),
  woman('ingrid','Ingrid',{faceWidth:13,temples:18,browHeight:-16,browDepth:34,browArch:-13,eyeSize:0,eyeSpace:8,eyeTilt:8,eyeOpen:-16,eyeDepth:-34,bridge:44,noseWidth:5,noseLength:18,noseDepth:23,cheekbone:73,cheekVolume:-31,mouthWidth:23,upperLip:-16,lowerLip:10,jawWidth:22,jawHeight:-39,chinLength:18,chinWidth:29,chinDepth:34},
    form(['Outline:Square','Cheeks:Sculpted','Brows:Straight','Eyes:Deep set','Nose:Straight','Lower jaw:Defined'],{taper:20,jawFlare:0,upperNeck:-30,lidHood:30,hollow:-10,jawSlope:-10}),
    tone('#e2b196','#6a8794','#7c5836','#b96a68',{...soft,skinTexture:62,browDensity:66})),
  woman('mei','Mei',{faceWidth:29,browHeight:29,browDepth:-23,browArch:8,eyeSize:16,eyeSpace:31,eyeTilt:47,eyeOpen:-23,eyeDepth:42,bridge:-49,noseWidth:16,noseLength:-23,noseDepth:-13,tipAngle:13,cheekbone:60,cheekHeight:13,cheekVolume:47,mouthWidth:-10,upperLip:36,lowerLip:44,jawWidth:3,jawHeight:5,chinLength:-23,chinWidth:-18,chinDepth:5},
    form(['Outline:Round','Eyes:Hooded','Nose:Soft','Lips:Soft','Brows:Fine','Cheeks:Full'],{cornerFold:70,lidFold:-50,outerCanthus:50,globeDepth:40,taper:20,upperNeck:-70,hollow:30}),
    tone('#e6b592','#2e1b12','#1c1310','#c2565c',{...soft})),
  woman('zola','Zola',{faceWidth:-29,forehead:36,temples:-10,browHeight:16,browDepth:8,browArch:52,eyeSize:26,eyeSpace:23,eyeTilt:49,eyeOpen:-13,eyeDepth:-8,bridge:5,noseWidth:44,noseLength:13,noseDepth:10,cheekbone:100,cheekHeight:44,cheekVolume:-62,mouthWidth:31,upperLip:86,lowerLip:78,mouthDepth:21,jawWidth:0,jawHeight:-26,chinLength:23,chinWidth:-10,chinDepth:29},
    form(['Outline:Diamond','Cheeks:Sculpted','Lips:Full','Eyes:Hooded','Brows:Fine','Lower jaw:Defined'],{tipSpan:40,outerCanthus:80,hollow:0,hairPeak:40,upperNeck:-70,lidUpper:20,wingFlare:20}),
    tone('#4d2f23','#4a2c17','#0f0b0a','#7a3a3a',{...soft,skinOil:48,lipGloss:52})),
  woman('margot','Margot',{faceWidth:-8,forehead:13,browHeight:-10,browDepth:10,browArch:47,eyeSize:8,eyeTilt:-29,eyeOpen:-21,eyeDepth:-39,bridge:34,noseWidth:13,noseLength:34,noseDepth:26,tipAngle:-18,cheekbone:49,cheekHeight:-13,cheekVolume:-47,mouthWidth:13,upperLip:-39,lowerLip:-16,cornerLift:-18,jawWidth:10,jawHeight:-8,chinLength:16,chinWidth:0,chinDepth:18,earSize:29},
    form(['Outline:Long','Eyes:Hooded','Cheeks:Sculpted','Nose:Straight','Lips:Narrow','Brows:Fine'],{tearTrough:90,smileLine:90,jowlPad:55,outerCanthus:-40,upperRoll:-40,cornerRise:-30,hollow:-20,upperNeck:-50}),
    tone('#e4b7a0','#7493a0','#8f827a','#b5646a',{...soft,skinTexture:86,skinLines:84,skinDry:32,skinSpots:34,skinEye:52,browDensity:52,lipGloss:16}))
]
