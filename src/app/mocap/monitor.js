// Draws what the tracker saw: the video, every landmark it returned, and the
// skeletons made from them. Reads real data only. Nothing tracked, nothing drawn.
import {FaceLandmarker} from '@mediapipe/tasks-vision'
import {drawFigure} from './figure.js'
const body=[[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28],[27,29],[29,31],[27,31],[28,30],[30,32],[28,32],[0,11],[0,12]]
const hand=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]]
const target=[['pelvis','spine_03'],['spine_03','spine_05'],['spine_05','neck_01'],['neck_01','head'],...['l','r'].flatMap(s=>[['spine_05','upperarm_'],['upperarm_','lowerarm_'],['lowerarm_','hand_'],['hand_','middle_01_'],['hand_','index_01_'],['index_01_','index_03_'],['pelvis','thigh_'],['thigh_','calf_'],['calf_','foot_'],['foot_','ball_']].map(pair=>pair.map(n=>n.endsWith('_')?n+s:n)))]
const sets=()=>({mesh:FaceLandmarker.FACE_LANDMARKS_TESSELATION,lines:[...FaceLandmarker.FACE_LANDMARKS_CONTOURS],iris:[...FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS,...FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS]})
// Green is sure, amber doubtful, red a guess.
const trust=v=>v>=.8?'#5fd6c1':v>=.5?'#e3b35f':'#f0776c'

// Where the picture lies inside the box. It keeps its shape, whatever the panel's size.
export function pictureBox(w,h,aspect){
  const k=Math.min(w/aspect,h)
  return {x:(w-k*aspect)/2,y:(h-k)/2,w:k*aspect,h:k}
}
export function drawOverlay(canvas,video,row,view){
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(2,devicePixelRatio||1)
  if(!w||!h)return
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
  const g=canvas.getContext('2d');g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h)
  const box=pictureBox(w,h,view.aspect||video.videoWidth/video.videoHeight||16/9),{x:x0,y:y0,w:iw,h:ih}=box
  if(row&&view.figure&&view.color!=='original')drawFigure(g,view.figure,view.color,box,view.mirror)
  if(view.target){
    const x=x0+(view.mirror?1-view.target.x:view.target.x)*iw,y=y0+view.target.y*ih
    for(const [color,width] of [['#0b0e12',5],['#ffd166',2.5]]){g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.arc(x,y,13,0,7);g.moveTo(x-20,y);g.lineTo(x-7,y);g.moveTo(x+7,y);g.lineTo(x+20,y);g.stroke()}
  }
  if(!row)return
  const at=p=>[x0+(view.mirror?1-p.x:p.x)*iw,y0+p.y*ih]
  const line=(points,a,b,color,width)=>{const p=points[a],q=points[b];if(!p||!q)return;g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(...at(p));g.lineTo(...at(q));g.stroke()}
  const dot=(p,color,r)=>{g.fillStyle=color;g.beginPath();g.arc(...at(p),r,0,7);g.fill()}
  const color=v=>view.confidence?trust(v):'#5fd6c1'
  g.lineCap='round'
  if(row.faceImage){
    const {mesh,lines,iris}=sets()
    if(view.mesh)for(const {start,end} of mesh)line(row.faceImage,start,end,'#ffffff38',.5)
    if(view.face)for(const {start,end} of lines)line(row.faceImage,start,end,'#e8f0ff',1.1)
    if(view.eyes)for(const {start,end} of iris)line(row.faceImage,start,end,'#7fb2f0',1.6)
    if(view.head&&row.head){
      const [x,y,z,s]=row.head,o=row.faceImage[1],size=.12*ih
      const axes=[[1-2*(y*y+z*z),2*(x*y+z*s),2*(x*z-y*s)],[2*(x*y-z*s),1-2*(x*x+z*z),2*(y*z+x*s)],[2*(x*z+y*s),2*(y*z-x*s),1-2*(x*x+y*y)]]
      axes.forEach((a,i)=>{const [px,py]=at(o);g.strokeStyle=['#f0776c','#7fce92','#7fb2f0'][i];g.lineWidth=2.5;g.beginPath();g.moveTo(px,py);g.lineTo(px+a[0]*size*(view.mirror?-1:1),py-a[1]*size);g.stroke()})
    }
  }
  if(view.body&&row.image){
    for(const [a,b] of body)line(row.image,a,b,color(Math.min(row.image[a].visibility,row.image[b].visibility)),3)
    row.image.forEach((p,i)=>{if(i===0||i>10)dot(p,color(p.visibility),3.4)})
  }
  if(view.hands)for(const [side,found] of Object.entries(row.hands??{})){
    const c=view.confidence?trust(found.trusted===false?0:found.score):side==='l'?'#7fb2f0':'#e3b35f'
    for(const [a,b] of hand)line(found.image,a,b,c,1.8)
    found.image.forEach(p=>dot(p,c,2))
  }
}

// Side by side: the reconstructed performer and the character it drives.
export function drawSkeletons(canvas,{points,joints,angle,show}){
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(2,devicePixelRatio||1)
  if(!w||!h)return
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
  const g=canvas.getContext('2d'),c=Math.cos(angle),s=Math.sin(angle),scale=Math.min(h/2.3,w/(points&&joints&&show.source&&show.target?3.4:1.8))
  g.setTransform(ratio,0,0,ratio,0,0);g.lineCap='round'
  g.strokeStyle='#ffffff18';g.beginPath();g.moveTo(8,h-14);g.lineTo(w-8,h-14);g.stroke()
  const both=points&&show.source&&joints&&show.target
  const project=([x,y,z],shift)=>[w/2+shift+(x*c+z*s)*scale,h-14-y*scale]
  if(points&&show.source){
    const low=Math.min(...[27,28,29,30,31,32].map(i=>-points[i].y)),at=i=>[points[i].x,-points[i].y-low,-points[i].z]
    for(const [a,b] of body){g.strokeStyle=trust(Math.min(points[a].visibility,points[b].visibility));g.lineWidth=2.5;g.beginPath();g.moveTo(...project(at(a),both?-w/4:0));g.lineTo(...project(at(b),both?-w/4:0));g.stroke()}
  }
  // A character who walks away stays in the middle here.
  const hips=joints&&show.target&&joints('pelvis')||[0,0,0],near=p=>[p[0]-hips[0],p[1],p[2]-hips[2]]
  if(joints&&show.target)for(const [a,b] of target){
    const from=joints(a),to=joints(b)
    if(!from||!to)continue
    const p=near(from),q=near(to)
    g.strokeStyle='#e8ecf1';g.lineWidth=2.5;g.beginPath();g.moveTo(...project(p,both?w/4:0));g.lineTo(...project(q,both?w/4:0));g.stroke()
  }
  g.fillStyle='#8b939c';g.font='11px Geist,system-ui,sans-serif';g.textAlign='center'
  if(points&&show.source)g.fillText('Reconstructed',both?w/4:w/2,14)
  if(joints&&show.target)g.fillText('Character',both?3*w/4:w/2,14)
}

// One lane per tracked part. Colour tells detected from filled in and lost.
export const laneColors=['#f0776c','#a86f3c','#e3b35f','#3f9c8c']
export function drawLanes(canvas,lanes,at){
  const w=canvas.width=canvas.clientWidth*2,h=canvas.height=canvas.clientHeight*2,g=canvas.getContext('2d'),gap=4,height=(h-gap*(lanes.length-1))/lanes.length
  lanes.forEach(({state},i)=>{
    const n=state.length
    for(let a=0;a<n;){let b=a;while(b<n&&state[b]===state[a])b++;g.fillStyle=laneColors[state[a]];g.fillRect(a*w/n,i*(height+gap),(b-a)*w/n+.5,height);a=b}
  })
  g.fillStyle='#fff';g.fillRect(at*w-1,0,3,h)
}
export function drawWave(canvas,wave,length,offset,at){
  const w=canvas.width=canvas.clientWidth*2,h=canvas.height=canvas.clientHeight*2,g=canvas.getContext('2d')
  g.fillStyle='#7fb2f0'
  wave.values.forEach((v,i)=>{const x=(offset+i/wave.values.length*wave.length)/length*w;g.fillRect(x,h/2-v*h/2,Math.max(1,wave.length/length*w/wave.values.length*.7),Math.max(1,v*h))})
  g.fillStyle='#fff';g.fillRect(at*w-1,0,3,h)
}
