import {actor} from './simulation.js'
export function packScene(actors,assets,time){
  const data=new TextEncoder().encode(JSON.stringify({format:'Humanoit cast',version:1,actors,time,sizes:assets.map(a=>a.byteLength)}))
  if(data.length>2**20)throw Error("Scene metadata exceeds 1 MiB.")
  const header=new DataView(new ArrayBuffer(4))
  header.setUint32(0,data.length,true)
  return new Blob([header,data,...assets])
}
export function unpackScene(bytes){
  const length=new DataView(bytes).getUint32(0,true)
  if(length>2**20||length+4>bytes.byteLength)throw Error('Invalid scene header.')
  const {format,version,actors,time,sizes}=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,4,length)))
  const valid=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max
  if(format!=='Humanoit cast'||version!==1||!Array.isArray(actors)||!Array.isArray(sizes)||!valid(time,0,1e6))throw Error('Unsupported scene.')
  let pos=4+length
  const assets=sizes.map(n=>{
    if(!Number.isSafeInteger(n)||n<20||pos+n>bytes.byteLength)throw Error('Invalid scene asset.')
    const data=bytes.slice(pos,pos+n);pos+=n;return data
  })
  if(pos!==bytes.byteLength)throw Error('Unexpected data after scene.')
  for(const a of actors){
    if(!a||typeof a.name!=='string'||a.name.length>100||!Number.isInteger(a.asset)||!assets[a.asset]||
      !valid(a.height,.25,5)||!valid(a.y,0,100)||!valid(a.speed,0,4)||!Number.isInteger(a.clip)||a.clip< -1||
      typeof a.visible!=='boolean'||typeof a.locked!=='boolean'||
      !['x','z','yaw','vx','vy','vz'].every(k=>valid(a[k],-10000,10000)))throw Error('Invalid actor.')
  }
  return {time,assets,actors:actors.map(a=>Object.fromEntries(Object.keys(actor()).map(k=>[k,a[k]])))}
}
