// Sound of a performance: mono WAV taken from the video, played in step with
// whichever clock drives the character.
const rate=24000
export async function extractSound(file){
  const Offline=globalThis.OfflineAudioContext
  if(!Offline)return null
  let audio
  try{audio=await new Offline(1,1,rate).decodeAudioData(await file.arrayBuffer())}catch{return null}
  if(!audio.length)return null
  const samples=new Float32Array(audio.length)
  for(let c=0;c<audio.numberOfChannels;c++){const data=audio.getChannelData(c);for(let i=0;i<data.length;i++)samples[i]+=data[i]/audio.numberOfChannels}
  // Digital silence is an empty track, not a sound track.
  if(!samples.some(v=>Math.abs(v)>1e-4))return null
  return {wav:base64(encode(samples.subarray(0,120*rate))),offset:0,volume:1}
}
export function encode(samples){
  const bytes=new Uint8Array(44+2*samples.length),view=new DataView(bytes.buffer),text=(at,s)=>[...s].forEach((c,i)=>{bytes[at+i]=c.charCodeAt(0)})
  text(0,'RIFF');view.setUint32(4,36+2*samples.length,true);text(8,'WAVEfmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true)
  view.setUint32(24,rate,true);view.setUint32(28,2*rate,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,2*samples.length,true)
  for(let i=0;i<samples.length;i++)view.setInt16(44+2*i,Math.max(-1,Math.min(1,samples[i]))*32767,true)
  return bytes
}
function base64(bytes){let s='';for(let i=0;i<bytes.length;i+=32766)s+=btoa(String.fromCharCode(...bytes.subarray(i,i+32766)));return s}
export const wavBytes=sound=>Uint8Array.from(atob(sound.wav),c=>c.charCodeAt(0))
export function peaks(sound,count){
  const view=new DataView(wavBytes(sound).buffer),n=(view.byteLength-44)/2,out=new Float32Array(count)
  for(let i=0;i<n;i++){const k=Math.floor(i*count/n);out[k]=Math.max(out[k],Math.abs(view.getInt16(44+2*i,true))/32768)}
  return {values:out,length:n/rate}
}
export function soundPlayer(){
  let current,audio,url
  function dispose(){audio?.pause();if(url)URL.revokeObjectURL(url);audio=url=current=null}
  return {dispose,pause(){audio?.pause()},
    // Positive offset starts the sound later than the motion.
    sync(sound,time,playing,speed=1){
      if(!sound){dispose();return}
      if(current!==sound.wav){dispose();current=sound.wav;url=URL.createObjectURL(new Blob([wavBytes(sound)],{type:'audio/wav'}));audio=new Audio(url)}
      const at=time-sound.offset
      audio.volume=sound.volume
      if(!playing||at<0||at>=(audio.duration||Infinity)){audio.pause();return}
      audio.playbackRate=Math.max(.1,Math.min(4,speed))
      if(Math.abs(audio.currentTime-at)>.12)audio.currentTime=at
      if(audio.paused)audio.play().catch(()=>{})
    }}
}
