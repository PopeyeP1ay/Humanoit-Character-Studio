import test from 'node:test'
import assert from 'node:assert/strict'
import {register} from 'node:module'
import {stopMotionOnTabChange} from '../../src/app/motion-navigation.js'
import {facialMapping} from '../../src/app/play-face-map.js'

// Exercise the capture controller without loading a real model or opening a device.
const mocks={
  './package-install.js':'export async function modelBytes(){return new Uint8Array()}',
  '@mediapipe/tasks-vision':'export const FaceLandmarker={async createFromOptions(){return {close(){}}}}',
  './ui.js':`
    export const buttons=new Map()
    export function h(){return {isConnected:true,querySelector(){return {}},style:{},pause(){},async play(){},append(){},add(){},setAttribute(){}}}
    export const div=h,span=h,row=h,select=h,toggle=h,info=h
    export function button(label,click){buttons.set(label,click);return {click}}
  `
}
const urlFor=source=>'data:text/javascript,'+encodeURIComponent(source)
// Scoped loader for Node 22.12+, limited to the camera controller.
register(urlFor(`
  const mocks=${JSON.stringify(mocks)}
  export async function resolve(id,context,next){
    if(context.parentURL?.endsWith('/play-face-capture.js')){
      const source=mocks[id]??(id.endsWith('url')?'export default ""':null)
      if(source)return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(source)}
    }
    return next(id,context)
  }
`))
const {playFaceCapture}=await import('../../src/app/play-face-capture.js')
const {buttons}=await import(urlFor(mocks['./ui.js']))

for(const pending of [false,true]){
  test('Live Motion to Dynamics releases '+(pending?'late':'active')+' camera tracks',async t=>{
    const tracks=[{stop:t.mock.fn()},{stop:t.mock.fn()}]
    const stream={getTracks:()=>tracks,getVideoTracks:()=>tracks}
    const requested=Promise.withResolvers(),permission=Promise.withResolvers()
    const browser={mediaDevices:{
      getUserMedia(){requested.resolve();return permission.promise},
      async enumerateDevices(){return []}
    }}
    for(const [name,value] of Object.entries({navigator:browser,Option:class {},
      document:{addEventListener(){}},window:{addEventListener(){}},
      requestAnimationFrame:()=>1,cancelAnimationFrame(){}})){
      const old=Object.getOwnPropertyDescriptor(globalThis,name)
      Object.defineProperty(globalThis,name,{configurable:true,value})
      t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name])
    }
    const capture=playFaceCapture()
    const ctx={tab:'Animation',sub:'Live Motion',motion:{stop:()=>capture.stop()}}
    let take
    capture.panel({saveTake:t=>{take=t},allowed:()=>ctx.tab==='Animation',available:()=>true,bodyAvailable:()=>true,names:[],changed(){}})
    const started=buttons.get('Start camera')()
    await requested.promise
    if(!pending){
      permission.resolve(stream)
      await started
      for(const track of tracks)assert.equal(track.stop.mock.callCount(),0)
      buttons.get('Record motion')()
      const now=performance.now()
      capture.update(now+20)
      capture.update(now+87)
    }
    stopMotionOnTabChange(ctx,'Dynamics','Load',true,true)
    if(!pending){assert.ok(take.frames.length>=3);assert.equal(take.frames[0].head.length,4)}
    ctx.tab='Dynamics'
    permission.resolve(stream)
    await started
    for(const track of tracks)assert.equal(track.stop.mock.callCount(),1)
    capture.stop()
  })
}

test('neutral calibration and side swap preserve authored controls',()=>{
  const base=new Float32Array([0,0,.5])
  const mapping=facialMapping(['eyeBlinkL','eyeBlinkR','unmapped'])
  const raw=mapping.apply(base.slice(),base,{eyeBlinkLeft:1,eyeBlinkRight:.2},{eyeBlinkRight:.2},1,true)
  assert.deepEqual([...raw],[0,1,.5])
  assert.deepEqual([...base],[0,0,.5])
})
