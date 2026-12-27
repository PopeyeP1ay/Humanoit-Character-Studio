// The capture worker must be a classic script: MediaPipe registers its loader
// through importScripts. A dev server sends it as a module, so tests bundle it.
import {build} from 'esbuild'
import {readFileSync} from 'node:fs'

let worker
export async function capturePage(browser){
  worker??=(await build({entryPoints:['src/app/live-motion-worker.js'],bundle:true,format:'iife',write:false,logLevel:'error'})).outputFiles[0].text
  const page=await (browser.contexts()[0]??await browser.newContext()).newPage()
  await page.setViewportSize({width:1600,height:950})
  page.on('pageerror',e=>console.log('PAGE',e.stack||e.message))
  await page.route(/live-motion-worker\.js\?worker_file/,async r=>r.fulfill({response:await r.fetch(),body:worker}))
  // A production build does not serve character files or packages. HUMANOIT_API
  // borrows them from a running development server. The app itself is the build's.
  const api=process.env.HUMANOIT_API
  if(api)await page.route(u=>u.protocol==='http:'&&!/^\/assets\/|\.html$|^\/editor$/.test(u.pathname),async r=>{
    const from=new URL(r.request().url())
    await r.fulfill({response:await r.fetch({url:api+from.pathname+from.search,headers:{...r.request().headers(),origin:api,referer:api+'/'}})})
  })
  // Serve local copies of packages that are not installed here.
  const models=Object.entries({hands:process.env.HUMANOIT_HAND_MODEL}).filter(([,file])=>file)
  if(models.length){
    await page.route('**/api/humanoit/packages',async r=>{
      const response=await r.fetch(api?{url:api+new URL(r.request().url()).pathname}:{}),json=await response.json()
      json.installed=[...new Set([...json.installed,...models.map(([id])=>id)])]
      await r.fulfill({response,json})
    })
    for(const [id,file] of models)await page.route('**/api/humanoit/packages/model/'+id,r=>r.fulfill({body:readFileSync(file),contentType:'application/octet-stream'}))
  }
  await page.goto(process.env.HUMANOIT_URL??'http://127.0.0.1:5850/editor.html')
  await page.waitForFunction(()=>window.humanoit&&!humanoit.loading&&document.documentElement.dataset.ready==='true',null,{timeout:25000})
  return page
}
