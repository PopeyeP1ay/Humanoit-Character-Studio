// Run the app's own tracker over test videos and keep the raw rows.
import {chromium} from 'playwright-core'
import {readFileSync,writeFileSync} from 'node:fs'
import {basename} from 'node:path'
import {capturePage} from './mocap-page.mjs'
const browser=await chromium.connectOverCDP(process.env.HUMANOIT_CDP??'http://127.0.0.1:9333')
const page=await capturePage(browser)
await page.bringToFront()
for(const file of process.argv.slice(2)){
  const data=readFileSync(file).toString('base64'),t=Date.now()
  const take=await page.evaluate(async data=>{
    const {reconstruct}=await import('/src/app/mocap/video.js')
    const video=document.createElement('video');video.muted=true;video.preload='auto'
    document.body.append(video)
    video.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'video/mp4'}))
    await new Promise((ok,no)=>{video.onloadeddata=ok;video.onerror=()=>no(Error('video'))})
    const take=await reconstruct(video,{body:true,hands:true,face:true,fps:30,signal:new AbortController().signal,progress(){}})
    for(const row of take.frames)if(row.faceImage)row.faceImage=row.faceImage.length
    return JSON.stringify(take)
  },data)
  writeFileSync(file.replace('.mp4','.take.json'),take)
  const {found,frames}=JSON.parse(take);console.log(basename(file),JSON.stringify(found),frames.length,'frames',Date.now()-t,'ms')
}
await page.close();process.exit()
