// Draw original UI symbols. No photographs, scans, project data or remote requests.
import {chromium} from 'playwright-core'
import {mkdir, writeFile} from 'node:fs/promises'
import {dirname,join} from 'node:path'
const root=process.env.ART_OUTPUT || 'public'
const groups={
  '':['humanoit','humanoit-favicon'],
  faces:['neutral','sora-05','anime'], bodies:['anime'],
  garments:['diamondCuff','railCuff','ribbon','sandShorts','sandTop','silverRing','silverStack','skirt','stocking','sweater'],
  features:['Angled','Apple','CatEye','ClassicBar','Cupid','DoubleMod','DramaticSmudge','FullThinLiner',
    'HighCurve','Hollywood','LongCurl','LongSlightCurl','LongThickCurl','LowSweep','Natural',
    'PandaSmudge','ShortFine','ShortSparse','ShortThin','SoftSmokey','teeth','ThinLiner']
}
function render({group,key,i}){
  const canvas=document.createElement('canvas')
  const size=key==='humanoit-favicon'?64:group?320:512
  canvas.width=canvas.height=size
  const c=canvas.getContext('2d')
  c.scale(size/160,size/160)
  c.lineJoin=c.lineCap='round'
  const palette=['#6de1d7','#9caaff','#f3c39d','#f0a9ce','#a6ddac']
  const color=palette[i%palette.length]
  function draw(path,fill,stroke,width=3){
    const shape=new Path2D(path)
    if(fill){c.fillStyle=fill;c.fill(shape)}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke(shape)}
  }
  function dot(x,y,r,fill){
    c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
  }
  const grad=c.createLinearGradient(0,0,160,160)
  grad.addColorStop(0,'#26394a');grad.addColorStop(1,'#101721')
  c.fillStyle=grad;c.beginPath();c.roundRect(0,0,160,160,group?8:34);c.fill()
  if(!group){
    draw('M39 36V124M121 36V124M39 80H121',null,'#62e8d6',15)
    dot(80,80,22,'#14202c');dot(80,80,13,'#ffbb78')
  }else{
    dot(80,80,62,color+'12')
    c.strokeStyle=color+'55';c.lineWidth=1;c.beginPath();c.arc(80,80,62,0,Math.PI*2);c.stroke()
    if(group==='garments'){
      const paths={
        sweater:'M58 42L31 54L21 103L40 110L50 79V118H110V79L120 110L139 103L129 54L102 42Q80 66 58 42Z',
        sandTop:'M57 43H67Q80 78 93 43H103Q102 67 113 73L111 105H49L47 73Q58 67 57 43Z',
        skirt:'M55 46H105L125 115Q80 124 35 115Z M54 55H106 M71 58L63 115M89 58L97 115',
        sandShorts:'M48 50H112L121 107L87 112L80 87L73 112L39 107Z M48 59H112',
        stocking:'M52 35H92L87 95L115 111Q129 128 104 129L55 115Z M54 48H91',
        ribbon:'M80 80Q19 16 33 83Q25 130 80 80Q142 130 126 71Q134 27 80 80L50 127M80 80L110 127',
        diamondCuff:'M35 75Q80 101 125 75V95Q80 118 35 95Z M60 57L70 43H90L100 57L80 80Z',
        railCuff:'M36 55Q80 75 124 55V104Q80 124 36 104Z M36 66Q80 86 124 66M36 93Q80 113 124 93',
        silverRing:'M44 85A36 36 0 1 0 116 85A36 36 0 1 0 44 85M61 44L69 32H91L99 44L80 60Z',
        silverStack:'M44 58C44 35 116 35 116 58C116 81 44 81 44 58ZM44 58V102C44 125 116 125 116 102V58M44 76C44 99 116 99 116 76M44 90C44 113 116 113 116 90'
      }
      draw(paths[key],color+'22',color,3.5)
    }else if(group==='bodies'){
      dot(80,38,13,color);draw('M80 57V89M38 75L80 57L122 75M56 128L80 89L104 128',null,color,8)
    }else if(group==='faces'){
      draw('M43 67Q44 32 80 32Q116 32 117 67L110 100Q80 145 50 100Z',color+'18',color)
      for(const x of [65,95]){
        dot(x,74,4+i*2,color)
        c.beginPath();c.moveTo(x-8,59);c.lineTo(x+8,59+i*2);c.strokeStyle=color;c.lineWidth=3;c.stroke()
      }
      draw(i?'M68 98Q80 108 92 98':'M70 100H90',null,color)
    }else if(key==='teeth'){
      draw('M31 76Q80 42 129 76Q80 135 31 76Z M39 78H121 M65 63V97M80 61V100M95 63V97',null,color,3)
    }else if(['Cupid','Apple','Hollywood'].includes(key)){
      draw('M28 80Q61 56 80 67Q99 56 132 80Q78 137 28 80Z M28 80Q80 88 132 80',color+'45',color)
    }else{
      draw('M26 86Q80 27 134 86Q80 130 26 86Z','#f3f6fc')
      dot(80,81,21,color);dot(80,81,12,'#182437');dot(74,75,5,'white')
      draw('M26 86Q80 27 134 86L143 73',null,color,2+i%5)
      const count=4+i%9
      for(let k=0;k<count;k++){
        const t=(k+1)/(count+1),x=26+108*t,y=86-118*t*(1-t)
        c.beginPath();c.moveTo(x,y);c.lineTo(x+(t-.5)*20,y-8-i%6*2);c.stroke()
      }
    }
  }
  return canvas.toDataURL(group?'image/webp':'image/png',.94).split(',')[1]
}
const browser=await chromium.launch({channel:'msedge'})
try{
  const page=await browser.newPage()
  await page.route('**/*',route=>route.abort())
  for(const [group,keys] of Object.entries(groups))for(const [i,key] of keys.entries()){
    const file=join(root,group?'thumbs/'+group+'/'+key+'.webp':key+'.png')
    await mkdir(dirname(file),{recursive:true})
    await writeFile(file,Buffer.from(await page.evaluate(render,{group,key,i}),'base64'))
  }
}finally{await browser.close()}
