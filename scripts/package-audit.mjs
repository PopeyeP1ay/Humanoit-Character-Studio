// Check exactly what the source snapshot, static builds and Companion ZIPs
// can expose. This guards known bytes and paths. It cannot establish rights.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {constants,copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync} from 'node:fs'
import {dirname,join,relative,resolve} from 'node:path'
import {unzipSync} from 'fflate'
import {entries,fileVersions,managed} from '../services/package-catalog.mjs'
import {hairAssets} from '../services/safe-hair-assets.mjs'
import {companionDownloads} from '../services/web-downloads.mjs'

const sha=(bytes,algorithm='sha256')=>createHash(algorithm).update(bytes).digest('hex')
const unsafe=new Set(),sourceHashes=new Map()
const targets=[...entries.flatMap(([,f])=>fileVersions(f)),...Object.values(managed),...hairAssets]
// Include publisher inputs, compiled derivatives, old encodings and private
// generated C++ inputs. Very short stubs such as a lone newline carry no
// useful identity. GitDependencies stores SHA-1 of the raw payload, whereas
// a source repository Git ID includes an object header.
for(const file of ['services/character-pins.json','services/character/provenance.json']){
  if(!existsSync(file))continue
  const record=JSON.parse(regular(file))
  for(const item of Object.values(record.inputs??{})){
    if(/(?:^|\/)(?:license|notice)(?:\.|$)/i.test(item.path))continue
    targets.push(item)
  }
}
const hashes=new Set(targets.filter(t=>t.sha256&&(t.bytes===undefined||t.bytes>=64)).map(t=>t.sha256))
// Reject renamed historical binaries, private inputs and adapter sources too.
const retired='services/character/retired-hashes.json'
if(existsSync(retired)){
  for(const digest of JSON.parse(regular(retired))){
    if(!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid retired file fingerprint.')
    hashes.add(digest)
  }
}
const dependencies=new Map()
for(const item of targets){
  const digest=item.kind==='gitdeps'?item.sha1:item.blob
  if(!digest||!item.bytes||item.bytes<64)continue
  if(!dependencies.has(item.bytes))dependencies.set(item.bytes,new Set())
  dependencies.get(item.bytes).add(digest)
}
const publicFiles=new Set(regular('services/web-assets.txt').toString().trim().split(/\r?\n/))
const stale=new Set(entries.flatMap(([key])=>{
  if(key.startsWith('Runtime/'))return ['public/'+key.slice(8)]
  if(key.startsWith('Tables/')&&key.endsWith('.json'))return ['src/'+key.slice(7)]
  return []
}))
const privatePaths=[
  /(^|\/)(?:\.git|\.auth|PrivateAssets|Addons|Runtime\/(?:dna|head|epic|motion|posing|studio)|Tables)(\/|$)/i,
  /^(?:projects|backups?|private|references|research|studies|exports|renders)\//i,
  /(^|\/)(?:\.env(?:\..*)?|\.envrc|\.npmrc|\.netrc|api-keys\.json|credentials\.json|service-account[^/]*\.json|storageState\.json|Commit\.gitdeps\.xml)$/i,
  /\.(?:pem|key|p12|pfx|task|safetensors|ckpt|pt|pth|onnx|uasset|uexp|ubulk|npz|npy|obj|fmr|fmo|r8|dna|body|humanoit|uhtake|uhscene|forma|ultrahuman|skin|ao|hair|data|pca|mesh|binary|glb|gltf|fbx|blend|rar|tar|gz|tgz|7z|zip)$/i,
  /stocking-(?:tears(?:-low)?|weave|folds)(?:-[\w-]+)?\.(?:bin|png|js)$|head\/tissue\/atlas\/mesh\.js$/i
]
const forbidden=name=>privatePaths.some(pattern=>pattern.test(name))||stale.has(name)

// The source distribution intentionally includes two AnyHair executables
// and a procedurally synthesized micro-normal. Review changes to these bytes.
const resources=new Map([
  ['studio/micro-normal.bin','04368ec5ba46b942700e881e1890217f67e2bffd93efda89192f70ba9e0bb7f8'],
  ['hair-solver/mesh_to_groom.wasm','74add5e476fb62733bdff0c3e9721c280858439fa4686fb19093a646721764df'],
  ['hair-solver/mesh_to_groom_64.wasm','ea489f48bccc491948b389d21606f03d69b3e46e3dce0e6dfa5b3e1a57b52ad2']
])
// Reviewed guide media, recorded from the editor for the README. Pinned byte for
// byte: a changed or additional clip needs its own review.
const guideMedia=new Map([
  ['docs/amos-thorne.webp','b1ebb11f583260fdbdecdfb160c660204153004fa54bbfc93cccabfb7bd14723'],
  ['docs/amos-thorne.mp4','a092eb4bbda37315ecd142b5aa75475952884c72ec2210c35f2cab7080b7e157']
])
// The locked meshoptimizer JavaScript embeds WASM in chunks. Match those
// exact fragments instead of exempting every bundle that contains one.
const fragments=text=>text.match(/[A-Za-z0-9+/_-]{96,}/g)??[]
const meshopt=new Set(['clusterizer','decoder','encoder','simplifier'].flatMap(part=>
  fragments(readFileSync(new URL('../node_modules/meshoptimizer/meshopt_'+part+'.js',import.meta.url),'utf8'))
))
const modelRuntime=/^(?:dist|output\/web)\/assets\/ort-wasm-simd-threaded\.asyncify-[\w-]+\.wasm$/
function inspect(name,bytes,asset){
  const hash=sha(bytes)
  if(hashes.has(hash)||dependencies.get(bytes.length)?.has(sha(bytes,'sha1')))
    unsafe.add('Private package content · '+name)
  if(asset&&publicFiles.has(asset)){
    const expected=sourceHashes.get('public/'+asset)??resources.get(asset)
    if(expected&&expected!==hash)unsafe.add('Changed public asset · '+name)
    if(resources.has(asset)||/\.(?:png|webp|jpg)$/i.test(asset))return hash
  }
  if(/^(?:dist|output\/web)\/assets\/vision_wasm_internal-[\w-]+\.wasm$/.test(name)){
    if(hash!==sha(readFileSync('node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm')))
      unsafe.add('Unrecognized vision runtime · '+name)
    return hash
  }
  if(guideMedia.get(name)===hash)return hash
  if(modelRuntime.test(name)){
    if(hash!==sha(readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm')))
      unsafe.add('Unrecognized model runtime · '+name)
    return hash
  }
  if(/^(?:dist|output\/web)\/assets\/[^/]+\.woff2?$/.test(name)&&/^wO(?:FF|F2)$/.test(bytes.toString('ascii',0,4)))return hash
  if(bytes.includes(0)||/\.(?:bin|wasm|exe|dylib|dll|png|webp|jpe?g|tiff?|psd|dng|mp4|mov|wav|mp3)$/i.test(name))
    unsafe.add('Unreviewed binary · '+name)
  else{
    const text=bytes.toString()
    const encoded=fragments(text).filter(chunk=>!meshopt.has(chunk))
    if(encoded.some(chunk=>chunk.length>=2048)||encoded.reduce((total,part)=>total+part.length,0)>8192)
      unsafe.add('Review embedded binary · '+name)
    if(/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/.test(text))unsafe.add('Private key · '+name)
  }
  return hash
}

const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024}).split('\0').filter(Boolean)
function walk(dir){
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>{
    if(dir==='.'&&['.git','dist','node_modules','output'].includes(entry.name))return []
    const path=dir==='.'?entry.name:dir+'/'+entry.name
    return entry.isDirectory()?walk(path):[path]
  })
}
function regular(path){
  const file=lstatSync(path)
  if(!file.isFile()||realpathSync(path)!==resolve(path))throw Error('Unexpected link or special file · '+path)
  // The model runtime is larger. inspect() compares it with the installed package.
  if(file.size>16*1024*1024&&!modelRuntime.test(path))throw Error('Review oversized asset · '+path)
  return readFileSync(path)
}
const checkout=existsSync('.git')
const source=checkout?git('ls-files','-co','--exclude-standard','-z').filter(p=>lstatSync(p,{throwIfNoEntry:false})):walk('.')
// A tracked file can reappear despite a private path in the repository's
// ignore rules. Keep the release check independent of personal Git settings.
const trackedIgnored=checkout?new Set(git('ls-files','-ci','--exclude-per-directory=.gitignore','-z')):new Set()
for(const path of source){
  const asset=path.startsWith('public/')?path.slice(7):undefined
  if(forbidden(path)||trackedIgnored.has(path)||asset&&!publicFiles.has(asset))unsafe.add(path)
  sourceHashes.set(path,inspect(path,regular(path),asset))
}
for(const asset of publicFiles)if(!sourceHashes.has('public/'+asset))unsafe.add('Missing public source · '+asset)
console.log('Working tree · '+source.length+' candidate files')

// Inspect compressed members in memory. Reject duplicates, traversals,
// nested archives and unbounded output. Only skip the native launcher,
// app icon and Node executable at their exact locations.
const archives=new Set()
function checkZip(path,bytes){
  const digest=sha(bytes)
  if(archives.has(digest))return
  const app='Humanoit Companion.app/Contents/'
  const mac=path.endsWith('macos-arm64.zip')||path.endsWith('macos-x64.zip')
  const root=mac?app+'Resources/runtime/':'Humanoit Companion/'
  const native=new Set(path.includes('companion-cli-')?[]:mac?[root+'bin/node',app+'MacOS/HumanoitCompanion',app+'Resources/Humanoit.icns']:[root+'bin/node.exe'])
  const names=new Set()
  let total=0
  const contents=unzipSync(bytes,{filter:entry=>{
    const key=entry.name,lower=key.toLowerCase()
    total+=entry.originalSize
    if(names.size>=2000||total>256*1024*1024)throw Error('Unexpected Companion size · '+path)
    if(names.has(lower)||/(^|\/)\.{1,2}(\/|$)|^\/|\/\/|[\\:\0]/.test(key)||forbidden(key))
      unsafe.add(path+'/'+key)
    names.add(lower)
    if(native.has(key)||key.endsWith('/'))return false
    if(entry.originalSize>16*1024*1024)throw Error('Oversized Companion resource · '+key)
    return true
  }})
  for(const [key,data] of Object.entries(contents)){
    const asset=key.startsWith(root+'public/')?key.slice(root.length+7):undefined
    if(asset&&!publicFiles.has(asset))unsafe.add(path+'/'+key)
    inspect(path+'/'+key,Buffer.from(data),asset)
  }
  archives.add(digest)
}

const builtFile=/^(?:(?:index|editor|face)\.html|pack-worker\.js|assets\/[^/]+\.(?:js|css|woff2?|wasm))$/
// An isolated Railway release is checked before its ZIP leaves this machine.
const release=process.argv[2]==='--release-web'?process.argv[3]??'':null
if(release!=null&&!/^output\/\.railway-[a-zA-Z0-9]{6}\/output\/web$/.test(release))throw Error('Unexpected Railway build directory.')
const builds=release?[release]:process.argv.includes('--source-only')?[]:['dist','output/web','output/companion']
for(const root of builds){
  if(!existsSync(root)&&!release)continue
  if(realpathSync(root)!==resolve(root))throw Error('Unexpected build link · '+root)
  const list=walk(root)
  const downloads=root==='output/companion'?root:root+'/companion'
  const verified=new Set()
  if(downloads&&existsSync(downloads)){
    if(realpathSync(downloads)!==resolve(downloads))throw Error('Unexpected download link · '+downloads)
    const manifest=downloads+'/manifest.json'
    if(existsSync(manifest))regular(manifest)
    await companionDownloads(({fileName,source})=>{
      if(!fileName.endsWith('.zip'))return
      const path=downloads+'/'+fileName.slice('companion/'.length)
      checkZip(path,source)
      verified.add(path)
    },resolve(downloads))
  }
  for(const path of list){
    if(verified.has(path))continue
    const asset=path.slice(root.length+1)
    if(forbidden(path))unsafe.add(path)
    if(downloads&&path.startsWith(downloads+'/')){
      if(path!==downloads+'/manifest.json')unsafe.add('Unlisted Companion file · '+path)
    }else if(!publicFiles.has(asset)&&!builtFile.test(asset))unsafe.add('Unlisted build file · '+path)
    if(!path.endsWith('.zip'))inspect(release?'output/web/'+asset:path,regular(path),asset)
  }
  console.log(root+' · '+list.length+' files')
}
// Direct tree references (for example, editor checkpoints) have no commit
// and so are invisible to git log. Keep those warnings separate from what
// someone would share by publishing the branch.
const historical=checkout?new Set(git('log','--all','--no-renames','--format=','--name-only','-z').filter(forbidden)):new Set()
const checkpointPaths=new Set()
if(checkout){
  const refs=git('for-each-ref','--format=%(objecttype) %(objectname)').join('').split('\n')
  const trees=new Set(refs.filter(row=>row.startsWith('tree ')).map(row=>row.slice(5)))
  for(const tree of trees){
    for(const path of git('ls-tree','-rz','--name-only',tree))
      if(forbidden(path)&&!historical.has(path))checkpointPaths.add(path)
  }
}
if(checkpointPaths.size){
  console.warn('Local Git tree references contain '+checkpointPaths.size+' additional private paths. Exclude Git metadata from the source copy.')
  if(process.argv.includes('--history'))for(const path of checkpointPaths)unsafe.add('Local tree · '+path)
}
if(historical.size){
  console.warn('Existing history contains '+historical.size+' private asset paths. Do not publish this history.')
  if(process.argv.includes('--history'))for(const path of historical)unsafe.add('History · '+path)
}
if(unsafe.size){
  console.error([...unsafe].join('\n'))
  throw Error('Package audit failed.')
}
console.log('No catalogued private assets found. Source provenance and export terms still need review.')
if(process.argv[2]==='snapshot'){
  mkdirSync('output',{recursive:true})
  if(realpathSync('output')!==resolve('output'))throw Error('Unexpected output link.')
  const target=mkdtempSync(resolve('output','source-'))
  try{
    for(const path of source){
      const dest=join(target,path)
      mkdirSync(dirname(dest),{recursive:true})
      copyFileSync(path,dest,constants.COPYFILE_EXCL)
      if(sha(regular(dest))!==sourceHashes.get(path))throw Error('Source changed during snapshot · '+path)
    }
  }catch(e){
    rmSync(target,{recursive:true,force:true})
    throw e
  }
  console.log('History-free review copy · '+relative('.',target))
}
