// Humanoit's own loops and tests, written as poses. No recorded performance is
// used, so they ship with the app and fit any character.
import {allExpressionPresets} from '../head/catalog.js'
import {moveClip} from './moves.js'
import {beats,handUp,smokeAt,smokeId,smokeLength,tapping} from './smoking.js'

const {sin,cos,abs,max,min,PI}=Math,tau=2*PI
const ease=(v,a=0,b=1)=>{const t=max(0,min(1,(v-a)/(b-a)));return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t
const fract=v=>v-Math.floor(v)
// One rise and fall inside a cycle, still at both ends.
const bump=(v,a,b)=>v<=a||v>=b?0:.5-.5*cos(tau*(v-a)/(b-a))
const plateau=(v,a,b,edge=.08)=>ease(v,a,a+edge)*(1-ease(v,b-edge,b))
const fist=[.75,1,1,1,1],open=[0,0,0,0,0],point=[.8,0,1,1,1],loose=.3
const blinks=(u,...at)=>at.reduce((v,a)=>max(v,bump(u,a,a+.05)),0)
const shows=id=>allExpressionPresets[id].values
const scaled=(values,by)=>Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v*by]))
const blend=(...all)=>{const out={};for(const values of all)for(const [k,v] of Object.entries(values))out[k]=max(-1,min(1,(out[k]??0)+v));return out}

// A foot on a treadmill: heel first, roll over the ball, push off, swing.
function step(u,{stride,lift,duty,strike=-18,push=42,width=0,back=0}){
  u=fract(u)
  if(u<duty){
    const k=u/duty
    return {at:[width,0,stride*(.5-k)+back],pitch:k<.18?strike*(1-ease(k,0,.18)):push*ease(k,.58,1.02)}
  }
  const k=(u-duty)/(1-duty)
  return {at:[width,lift*sin(PI*k)**1.2,stride*(mix(-.5,.5,ease(k))+.06*sin(PI*k))+back],pitch:mix(push*.98,strike,ease(k,0,.85))}
}
function gait(u,{stride=.62,lift=.09,duty=.6,strike,push,width=-.03,drop=-.045,bob=.014,lean=3,sway=.02,arm=24,elbow=16,out=8,turn=5,back=0,head=[0,0,0],curl=loose}={}){
  const foot={stride,lift,duty,strike,push,width,back},s=cos(tau*u),low=cos(2*tau*(u-.04))
  return {hip:[sway*sin(tau*(u-.05)),drop-bob*low,0],hips:[lean*.5,-turn*s,-2.4*sin(tau*u)],spine:[lean*.7,1.9*turn*s,2.6*sin(tau*u)],
    head:[head[0]-lean*.4,head[1]-.9*turn*s,head[2]],
    footL:step(u,foot),footR:step(u+.5,foot),
    armL:{swing:-arm*s+arm*.1,out,bend:elbow+elbow*.35*(1-s),curl},armR:{swing:arm*s+arm*.1,out,bend:elbow+elbow*.35*(1+s),curl}}
}
const stand=(u,n=1)=>({hip:[.012*sin(tau*u*n),-.012+.003*sin(2*tau*u*n),0],hips:[0,0,.8*sin(tau*u*n)],spine:[1.2*sin(2*tau*u*n),0,-1.2*sin(tau*u*n)]})
const onHips={to:{on:'hips',point:[.27,.1,.0],elbow:[1,-.05,-.55]},palm:{on:'hips',fingers:[-.45,-.35,.8],face:[-1,0,.1]},curl:.2}
const guard={swing:38,out:12,twist:38,bend:122,turn:0,curl:fist}
const loops=[]
// `u` runs from 0 to 1 through the loop. Whole cycles keep the seam invisible.
function loop(group,id,label,length,pose,face=u=>({blink:blinks(u,.22,.74)})){
  loops.push(moveClip({id,label,group,length,pose:t=>pose(fract(t/length)),face:t=>face(fract(t/length))}))
}
const Move='Loops · Moving',Every='Loops · Everyday',Sport='Loops · Exercise',Dance='Loops · Dance'

loop(Move,'Walk','Walk',1.1,u=>gait(u))
loop(Move,'WalkSlow','Slow walk',1.6,u=>gait(u,{stride:.44,lift:.06,duty:.64,arm:13,strike:-12,push:32,drop:-.03,bob:.008,turn:3}))
loop(Move,'WalkSwagger','Swagger',1.25,u=>{const p=gait(u,{stride:.6,arm:30,sway:.045,turn:9,out:15,elbow:24,lean:-2});p.spine[2]*=2.6;p.head=[-3,-4*cos(tau*u),-3*sin(tau*u)];return p},()=>shows('smirk'))
loop(Move,'WalkRunway','Catwalk',1.15,u=>{const p=gait(u,{stride:.62,width:-.105,sway:.05,turn:10,arm:22,lean:-3,elbow:10});p.hips[2]*=2.8;p.spine[2]*=2.4;return p},u=>({lidRelax:.25,chinRaise:.15,blink:blinks(u,.4)}))
loop(Move,'WalkSad','Sad walk',1.7,u=>{const p=gait(u,{stride:.36,lift:.035,duty:.66,arm:7,strike:-6,push:24,drop:-.04,lean:10,turn:2,head:[24,0,0]});p.spine[0]+=10;return p},u=>blend(shows('sad'),{blink:blinks(u,.5)}))
loop(Move,'WalkBack','Walk backward',1.2,u=>{const p=gait(1-u,{stride:.42,lift:.07,arm:13,strike:-6,push:30,drop:-.035,lean:-2});return p})
loop(Move,'Sneak','Sneak',2,u=>{
  const p=gait(u,{stride:.52,lift:.15,duty:.66,strike:8,push:34,drop:-.17,bob:.02,lean:26,arm:14,turn:4,head:[-16,14*sin(tau*u),0]})
  p.armL={swing:34+14*sin(tau*u),out:16,twist:25,bend:92,flex:24,curl:.35};p.armR={...p.armL,swing:34-14*sin(tau*u)};return p
},u=>({squint:.35,lookX:.7*sin(tau*u),lipPress:.4,blink:blinks(u,.5)}))
loop(Move,'March','March',1,u=>{
  const foot=v=>{v=fract(v);const k=v<.5?0:sin(PI*(v-.5)/.5)**1.3;return {at:[0,.4*k,.3*k],pitch:14*k}}
  const s=cos(tau*(u-.25))
  return {hip:[.018*sin(tau*(u+.25)),-.008-.006*cos(2*tau*u),0],spine:[-3,-5*s,0],footL:foot(u),footR:foot(u+.5),
    armL:{swing:38*s+4,out:7,bend:24,curl:fist},armR:{swing:-38*s+4,out:7,bend:24,curl:fist}}
},()=>({browDown:.3,lipPress:.3}))
const run=(u,{stride,lift,lean,arm,bob,drop,duty,knee=.12,push=52})=>{
  const foot=v=>{const f=step(v,{stride,lift,duty,strike:-6,push,width:-.05}),k=(fract(v)-duty)/(1-duty)
    if(k>0){f.at[1]+=knee*bump(k,.02,.72);f.pitch+=26*bump(k,.0,.6)}
    return f}
  // Highest between the steps, when neither foot is down.
  const air=cos(2*tau*(u-duty/2)),s=cos(tau*(u-duty*.25))
  return {hip:[0,drop-bob*air,0],hips:[lean*.45,-7*s,0],spine:[lean*.55,15*s,0],head:[-lean*.7,-8*s,0],footL:foot(u),footR:foot(u+.5),
    armL:{swing:-arm*s+4,out:15,twist:4,bend:92-12*s,curl:[.4,.6,.65,.7,.7]},armR:{swing:arm*s+4,out:15,twist:4,bend:92+12*s,curl:[.4,.6,.65,.7,.7]}}
}
loop(Move,'Jog','Jog',.75,u=>run(u,{stride:.6,lift:.13,lean:8,arm:30,bob:.03,drop:-.04,duty:.42}),()=>({jawOpen:.12,browDown:.12}))
loop(Move,'Run','Run',.6,u=>run(u,{stride:.86,lift:.2,lean:15,arm:46,bob:.04,drop:-.055,duty:.34,knee:.2,push:58}),()=>({jawOpen:.22,browDown:.35,squint:.2}))
loop(Move,'SideStep','Side step',1.2,u=>{
  // Out, together, back, together.
  const lift=v=>.055*bump(fract(v),0,.25)
  const L=.17*(u<.5?ease(u,0,.25):1-ease(u,.5,.75)),R=.17*(u<.75?ease(u,.25,.5):1-ease(u,.75,1))
  return {hip:[(L+R)/2-.02,-.04-.012*cos(4*tau*u),0],spine:[4,0,2*sin(tau*u)],footL:{at:[L,lift(u)+lift(u-.5),0]},footR:{at:[-R,lift(u-.25)+lift(u-.75),0]},
    arms:{swing:14,out:20,bend:55,curl:.4}}
})
loop(Move,'Skip','Skip',1.1,u=>{
  const air=max(0,sin(2*tau*(u-.12))),h=.075*air,s=cos(tau*(u-.2))
  const foot=v=>{const up=bump(fract(v),.42,1);return {at:[0,h+.32*up,.22*up],pitch:18*up+26*air*(1-up)}}
  return {hip:[0,-.025+h-.02*max(0,-sin(2*tau*(u-.12))),0],spine:[4,8*s,0],footL:foot(u),footR:foot(u+.5),
    armL:{swing:-42*s+10,out:12,bend:42},armR:{swing:42*s+10,out:12,bend:42}}
},()=>shows('joy'))

loop(Every,'Breathe','Calm breathing',4,u=>{const b=sin(tau*u);return {hip:[0,-.008+.002*b,0],spine:[-1.6*b,0,0],head:[1.2*b,0,0],arms:{shrug:2.4*b,out:9+1.4*b}}},u=>({noseNostrilDilate:.18*max(0,sin(tau*u)),blink:blinks(u,.6)}))
loop(Every,'Sit','Sit',5,u=>{const b=sin(tau*u);return {hip:[0,-.42+.002*b,-.4],hips:[-6,0,0],spine:[6-1.4*b,0,0],head:[2+b,5*sin(tau*u),0],feet:{at:[.05,0,.03],yaw:8,knee:4},
  arms:{to:{on:'hips',point:[.17,.13,.3],elbow:[.7,-.3,-.7]},palm:{on:'hips',fingers:[-.1,-.2,1],face:[0,-1,-.1]},curl:.25,shrug:1.5*b}}},u=>({blink:blinks(u,.3,.8),noseNostrilDilate:.15*max(0,sin(tau*u))}))
loop(Every,'LookAround','Look around',6,u=>{
  const a=42*(plateau(u,.04,.34)-plateau(u,.46,.78)),p=-14*plateau(u,.8,.98,.06)
  return {...stand(u),spine:[1,a*.35,0],head:[p,a,0]}
},u=>({lookX:.6*(plateau(u,.44,.62,.04)-plateau(u,.02,.2,.04)),blink:blinks(u,.03,.45,.79)}))
loop(Every,'ShiftWeight','Shift weight',5,u=>{const s=sin(tau*u),k=Math.sign(s)*abs(s)**.6
  return {hip:[.062*k,-.028,0],hips:[0,3*k,-5*k],spine:[2,-4*k,7*k],head:[2,5*sin(tau*u-.6),-3*k],footL:{at:[.02,0,0],yaw:8,knee:6*max(0,-k)},footR:{at:[.02,0,0],yaw:8,knee:6*max(0,k)}}})
loop(Every,'Wave','Wave hello',2,u=>({...stand(u),head:[0,-5,-5],armR:{swing:18,out:72,twist:-88,bend:88+20*sin(2*tau*u),side:12*sin(2*tau*u-.5),turn:0,curl:open,spread:7}}),u=>blend(shows('grin'),{blink:blinks(u,.5)}))
loop(Every,'WaveBoth','Wave both arms',1.6,u=>({...stand(u),arms:{swing:160,out:24+16*sin(2*tau*u),twist:0,bend:24,curl:open,spread:8}}),()=>shows('joy'))
const palms=(gap,y=.0,z=.36)=>({to:{on:'chest',point:[.035+gap,y,z],elbow:[.75,-.7,-.2]},palm:{on:'chest',fingers:[-.12,.62,.75],face:[-1,0,.0]},curl:.06})
loop(Every,'Clap','Clap',.7,u=>({hip:[0,-.014-.006*cos(2*tau*u),0],spine:[4,0,0],head:[2,0,0],arms:palms(.15*(.5-.5*cos(2*tau*u)))}),()=>shows('grin'))
loop(Every,'Cheer','Cheer',1.2,u=>{const h=abs(sin(tau*u)),air=.1*max(0,sin(tau*u))
  return {hip:[0,-.05+.045*h+air,0],spine:[-6,0,0],head:[-10,0,0],feet:{at:[.03,air,0],pitch:26*ease(air,0,.06)},arms:{swing:166,out:26,bend:26+26*(1-h),twist:20,curl:fist}}
},()=>shows('laughHard'))
loop(Every,'Yes','Nod yes',1.5,u=>({...stand(u),head:[10-14*cos(2*tau*u),0,0]}),()=>shows('softSmile'))
loop(Every,'No','Shake head',1.6,u=>({...stand(u),head:[4,26*sin(2*tau*u),0]}),()=>({browDown:.35,frown:.35,lipPress:.3}))
loop(Every,'Shrug','Shrug',3,u=>{const k=plateau(u,.12,.68,.16);return {...stand(u),head:[-4*k,0,12*k],
  arms:{swing:mix(0,16,k),out:mix(9,24,k),twist:mix(14,-38,k),bend:mix(14,82,k),turn:-70*k,shrug:20*k,curl:mix(.24,.08,k)}}},
  u=>scaled(blend(shows('confused'),{chinRaise:.6,frown:.4}),plateau(u,.12,.68,.16)))
loop(Every,'Talk','Talk with hands',5,u=>{
  const a=sin(2*tau*u),b=sin(3*tau*u+.8),c=sin(tau*u)
  return {...stand(u),spine:[2+1.5*a,4*c,0],head:[3*b,9*c+4*a,3*sin(2*tau*u+1)],
    armL:{swing:26+14*a,out:14,twist:12+16*b,bend:78+16*b,turn:-46-14*a,flex:-8+10*b,curl:.18+.1*b},armR:{swing:24+15*b,out:14,twist:10-16*a,bend:74-18*a,turn:-42+18*b,flex:-6-10*a,curl:.2-.1*a}}
},u=>talking(u*5))
loop(Every,'Think','Think',5,u=>({...stand(u),spine:[5,0,2],head:[8+1.5*sin(tau*u),-10,7],
  armR:{to:{on:'head',point:[.045,-.115,.165],elbow:[.35,-1,.35]},palm:{on:'head',fingers:[-.3,.82,.1],face:[-.35,0,-.9]},curl:[.1,.32,.72,.85,.92]},
  armL:{to:{on:'chest',point:[-.02,-.2,.21],elbow:[1,-.45,.1]},palm:{on:'chest',fingers:[-1,.1,.05],face:[0,-.25,-1]},curl:.25}}),
  u=>blend(shows('thinking'),{lookX:.35*sin(tau*u),blink:blinks(u,.3,.7)}))
// The right hand takes the cigarette out, taps the ash off and puts it back. Then a
// look to the left, one to the right, and standing at ease. scene-studio/cigarette.js
// draws the cigarette from the same beats.
loop(Every,smokeId,'Smoke a cigarette',smokeLength,u=>{
  const k=handUp(u),{drag,puff}=smokeAt(0,1,u),holds=ease(u,beats.take,beats.lowered)*(1-ease(u,beats.raise,beats.give)),tap=tapping(u)
  const turn=36*plateau(u,...beats.left,.035)-38*plateau(u,...beats.right,.035),shift=sin(tau*u)
  return {hip:[.016*shift,-.012+.003*sin(6*tau*u),0],hips:[0,-.05*turn,1.4*shift],spine:[1+1.4*sin(6*tau*u)-2.5*drag,.22*turn,-2*shift],head:[2*k-5*puff+1.5*sin(3*tau*u),.82*turn,.06*turn],
    footL:{at:[.03,0,.02],yaw:12},footR:{at:[.02,0,0],yaw:8},
    armL:{swing:3+2*shift,out:8,twist:16,bend:20,curl:.34},
    armR:{swing:4+13*holds,out:9+3*holds,twist:14+16*holds,bend:15+53*holds+4*tap,flex:-8*holds,side:-7*tap,
      to:{on:'head',point:[.108,-.125,.225],elbow:[.75,-1,.1],weight:k},palm:{on:'head',fingers:[-.72,.68,.12],face:[-.12,-.06,-1],weight:k},
      curl:[.42-.25*tap,mix(.28,.2,max(k,holds)),mix(.3,.24,max(k,holds)),mix(.34,.7,max(k,holds)),mix(.36,.8,max(k,holds))]}}
},u=>{
  const {drag,puff}=smokeAt(0,1,u),turn=plateau(u,beats.left[0]-.008,beats.left[1]-.012,.02)-plateau(u,beats.right[0]-.008,beats.right[1]-.012,.02)
  return {purse:.55*drag+.12*puff,cheekSuck:.75*drag,funnel:.5*puff,jawOpen:.13*puff,squint:.32*drag+.12,lookX:.55*turn,browDown:.12,blink:blinks(u,.06,.215,.33,.45,.625,.755,.89,.96)}
})
loop(Every,'HandsOnHips','Hands on hips',4,u=>{const s=sin(tau*u);return {hip:[.035*s,-.018,0],hips:[0,0,-3*s],spine:[-3,3*s,4*s],head:[-2,8*sin(tau*u+.7),0],feet:{at:[.05,0,0],yaw:10},arms:onHips}},u=>blend(shows('proud'),{blink:blinks(u,.3,.8)}))
loop(Every,'Bow','Bow',4,u=>{const k=plateau(u,.1,.8,.28);return {hip:[0,-.012,-.12*k],hips:[42*k,0,0],spine:[26*k,0,0],head:[10*k,0,0],arms:{swing:18*k,out:mix(9,3,k),bend:mix(14,8,k)}}},u=>({lidRelax:.6*plateau(u,.1,.8,.28),smile:.15}))
loop(Every,'Cold','Shiver',1,u=>{const s=sin(6*tau*u);return {hip:[.003*s,-.06,0],hips:[6,0,0],spine:[14,.8*s,0],head:[8,1.4*s,0],feet:{knee:-8},
  arms:{to:{on:'chest',point:[-.09,-.14,.2+.003*s],elbow:[.55,-1,.05]},palm:{on:'chest',fingers:[-1,.35,-.1],face:[0,.1,-1]},shrug:12,curl:.35}}},u=>({browInner:.7,squint:.4,stretch:.45+.2*sin(6*tau*u),jawOpen:.07+.06*sin(6*tau*u)}))

loop(Sport,'JumpingJacks','Jumping jacks',1,u=>{
  const k=.5-.5*cos(tau*u),hop=.05*max(0,sin(2*tau*(u-.04)))
  return {hip:[0,-.045+hop-.06*k,0],spine:[2,0,0],feet:{at:[.24*k,hop,0],yaw:12*k,pitch:22*ease(hop,0,.04)},arms:{swing:0,out:mix(14,158,k),twist:0,bend:14,curl:.08}}
},()=>({jawOpen:.2,smile:.3}))
loop(Sport,'Squats','Squats',2,u=>{const k=.5-.5*cos(tau*u);return {hip:[0,-.02-.44*k,-.2*k],hips:[34*k,0,0],spine:[10*k,0,0],head:[-30*k,0,0],feet:{at:[.09,0,0],yaw:20,knee:6},arms:{swing:mix(6,128,k),out:8,bend:12,twist:0,curl:.2}}},u=>({purse:.4*bump(u,.4,1),jawOpen:.12,browDown:.3*bump(u,.1,.9)}))
loop(Sport,'Lunges','Lunges',3.2,u=>{
  const one=v=>{v=fract(v);return plateau(v,.02,.48,.2)},l=one(u),r=one(u-.5),k=l+r
  const foot=(f,v)=>({at:[0,.07*(bump(fract(v),.02,.2)+bump(fract(v),.3,.48)),.62*f]})
  return {hip:[0,-.02-.32*k,.26*k],spine:[3*k,0,0],footL:{...foot(l,u),pitch:52*r},footR:{...foot(r,u-.5),pitch:52*l},arms:onHips}
},()=>({lipPress:.25,browDown:.2}))
loop(Sport,'HighKnees','High knees',.7,u=>{const p=gait(u,{arm:26,elbow:74,stride:0,lean:4,bob:0});const foot=v=>{v=fract(v);const k=bump(v,.42,1);return {at:[0,.46*k,.3*k],pitch:20*k+16*bump(v,.2,.55)}};return {...p,hip:[0,-.02+.018*cos(2*tau*u),0],footL:foot(u),footR:foot(u+.5)}},()=>({jawOpen:.25}))
loop(Sport,'ArmCircles','Arm circles',2,u=>({...stand(u),arms:{swing:18*sin(tau*u*2),out:88+18*cos(tau*u*2),twist:0,bend:6,curl:.05}}))
loop(Sport,'SideBends','Side bends',4,u=>{const s=sin(tau*u);return {hip:[-.05*s,-.02,0],hips:[0,0,4*s],spine:[0,0,34*s],head:[0,0,10*s],feet:{at:[.12,0,0],yaw:10},armL:{...onHips,swing:0,to:{...onHips.to,weight:1-ease(s,-.35,.65)},palm:{...onHips.palm,weight:1-ease(s,-.35,.65)},out:9+150*ease(s,-.15,1),twist:0},armR:{...onHips,to:{...onHips.to,weight:1-ease(-s,-.35,.65)},palm:{...onHips.palm,weight:1-ease(-s,-.35,.65)},out:9+150*ease(-s,-.15,1),twist:0}}})
const plank=k=>({hip:[0,mix(-.60,-.755,k),0],hips:[mix(71,83,k),0,0],spine:[0,0,0],head:[-24,0,0],feet:{at:[0,0,-1.16],pitch:mix(70,80,k)},
  arms:{to:{on:'floor',point:[.29,.06,.53],elbow:[.75,.45,-.75]},palm:{on:'floor',fingers:[-.08,.0,1],face:[0,-1,0]},curl:.04,spread:5}})
loop(Sport,'PushUps','Push-ups',2,u=>plank(.5-.5*cos(tau*u)),u=>({squint:.4*bump(u,.3,1),stretch:.3*bump(u,.4,1),browDown:.4,jawOpen:.1}))
loop(Sport,'Boxing','Boxing',1.6,u=>{
  const jab=bump(u,.05,.32),cross=bump(u,.36,.7),s=sin(2*tau*u),reachOut=(g,k)=>({...g,swing:mix(38,96,k),out:mix(12,2,k),twist:mix(38,70,k),bend:mix(122,8,k),turn:60*k,front:16*k})
  return {hip:[.015*s,-.06-.012*cos(4*tau*u),.03*(jab+cross)],hips:[4,-18+8*jab+26*cross,0],spine:[8,-14+2*jab+34*cross,0],head:[4,22-8*jab-44*cross,0],
    footL:{at:[.02,0,.2],yaw:-6},footR:{at:[.05,0,-.2],yaw:34-20*cross,pitch:14+22*cross},armL:reachOut(guard,jab),armR:reachOut(guard,cross)}
},u=>({browDown:.8,lipPress:.5,squint:.25,noseNostrilDilate:.6*bump(u,.05,.32)+.6*bump(u,.36,.7)}))
loop(Sport,'FrontKick','Front kicks',2.4,u=>{
  const one=v=>bump(fract(v),.04,.46),foot=v=>{const k=one(v),e=ease(k,.35,1);return {at:[0,.36*ease(k,0,.6)+.44*e,.28*ease(k,0,.6)+.6*e],pitch:-6*e+22*bump(k,0,1),toe:0}}
  const l=one(u),r=one(u-.5)
  return {hip:[-.07*l+.07*r,-.03,-.05*(l+r)],hips:[-12*(l+r),0,0],spine:[6,0,0],head:[4,0,0],footL:foot(u),footR:foot(u-.5),arms:{...guard,swing:30,bend:112}}
},()=>({browDown:.6,lipPress:.4}))

loop(Dance,'Groove','Groove',1,u=>{const s=sin(tau*u),b=cos(2*tau*u);return {hip:[.05*s,-.05-.022*b,0],hips:[2,7*s,-5*s],spine:[4+3*b,-9*s,7*s],head:[5*b,4*s,-6*s],footL:{at:[.03,0,0],yaw:9,pitch:22*max(0,-s)},footR:{at:[.03,0,0],yaw:9,pitch:22*max(0,s)},
  armL:{swing:24+16*s,out:20,bend:74+12*b,curl:.55},armR:{swing:24-16*s,out:20,bend:74+12*b,curl:.55}}},()=>shows('softSmile'))
loop(Dance,'Bounce','Bounce',.8,u=>{const b=.5-.5*cos(2*tau*u),s=sin(tau*u);return {hip:[0,-.02-.075*b,0],hips:[5*b,0,0],spine:[6*b,0,4*s],head:[12*b-4,0,4*s],feet:{at:[.06,0,0],yaw:12},arms:{swing:34+16*b,out:20,twist:8,bend:80-24*b,curl:.4}}},()=>shows('grin'))
loop(Dance,'Disco','Disco point',2,u=>{const k=.5-.5*cos(tau*u),s=cos(tau*u);return {hip:[-.05*s,-.035-.016*cos(4*tau*u),0],hips:[0,-8*s,6*s],spine:[-3,-6*s,-8*s],head:[-10*k,-24*k,0],footL:{at:[.08,0,0],yaw:14,pitch:20*k},footR:{at:[.08,0,0],yaw:14},
  armR:{swing:mix(24,150,k),out:mix(-16,44,k),twist:mix(30,0,k),bend:mix(28,8,k),curl:point},armL:onHips}},()=>shows('joy'))
loop(Dance,'BodyWave','Body wave',2,u=>{const w=o=>sin(tau*(u-o));return {hip:[0,-.055+.012*w(.1),.055*w(0)],hips:[-13*w(0),0,0],spine:[22*w(.17),0,0],head:[14*w(.38),0,0],feet:{at:[.03,0,0]},arms:{swing:26+16*w(.3),out:24+6*w(.4),bend:40+18*w(.45),flex:22*w(.6),curl:.2+.12*w(.7)}}},()=>shows('softSmile'))
loop(Dance,'HipSway','Hip circles',2,u=>{const c=cos(tau*u),s=sin(tau*u);return {hip:[.08*c,-.045,.05*s],hips:[-9*s,0,-9*c],spine:[7*s,0,9*c],head:[-2,0,-2*c],feet:{at:[.08,0,0],yaw:12},arms:{swing:158,out:22+6*c,twist:-20,bend:46+10*s,flex:14*s,curl:.15}}},()=>shows('flirt'))
loop(Dance,'Robot','Robot',4,u=>{
  // Hard stops: every move snaps, then holds.
  const hold=list=>{const x=u*list.length,i=Math.floor(x)%list.length;return mix(list[(i+list.length-1)%list.length],list[i],ease(x%1,0,.3))}
  return {hip:[hold([0,.03,0,-.03]),-.02,0],spine:[hold([0,10,0,10]),hold([0,24,-24,0]),0],head:[0,hold([0,-34,34,0]),hold([0,0,12,-12])],
    armL:{swing:hold([88,88,0,0]),out:hold([4,4,88,20]),twist:hold([0,0,-88,0]),bend:hold([4,90,90,90]),curl:.02},armR:{swing:hold([0,0,88,88]),out:hold([88,20,4,4]),twist:hold([88,0,0,0]),bend:hold([90,90,4,90]),curl:.02}}
},()=>({widen:.25}))
loop(Dance,'TwistDance','The twist',1,u=>{const s=sin(tau*u);return {hip:[.02*s,-.11,0],hips:[6,30*s,0],spine:[6,-46*s,0],head:[-4,14*s,0],feet:{at:[.03,0,0]},footL:{yaw:26*s,pitch:14},footR:{yaw:-26*s,pitch:14},armL:{swing:26-26*s,out:20,bend:86,curl:.6},armR:{swing:26+26*s,out:20,bend:86,curl:.6}}},()=>shows('grin'))

// --- Tests ---------------------------------------------------------------
// A test starts and ends at rest, so tests can also be joined into one.
const steps=(list,move=.5,hold=.25)=>{
  const keys=[[0,{}]];let t=0
  for(const pose of [...list,{}]){t+=move;keys.push([t,pose]);if(hold){t+=hold;keys.push([t,pose])}}
  return keys
}
const join=parts=>{const out=[];let t=0;for(const keys of parts){for(const [at,pose] of keys)out.push([t+at,pose]);t+=keys.at(-1)[0]}return out}
const T={swing:0,out:90,twist:0,bend:3,curl:.02}
const wide={at:[.12,0,0],yaw:10}
export const bodyParts={
  neck:['Head and neck',steps([{head:[38,0,0]},{head:[-36,0,0]},{head:[0,62,0]},{head:[0,-62,0]},{head:[0,0,34]},{head:[0,0,-34]},{head:[28,40,0]},{head:[-24,-40,0]}])],
  shoulders:['Shoulders',steps([{arms:{shrug:24}},{arms:{shrug:-8}},{arms:{front:24,swing:20}},{arms:{front:-20,swing:-22}},{arms:{...T,swing:90,out:3}},{arms:{...T,out:172}},{arms:T},{arms:{swing:-46,out:12}},{armL:{...T,out:168},armR:{swing:-30}},{armR:{...T,out:168},armL:{swing:-30}}])],
  elbows:['Elbows and forearms',steps([{arms:{...T}},{arms:{...T,bend:128}},{arms:{...T,twist:-88,bend:90}},{arms:{...T,twist:70,bend:90}},{arms:{swing:10,out:6,bend:140,twist:0}},{arms:{swing:84,out:4,bend:4,turn:80}},{arms:{swing:84,out:4,bend:4,turn:-70}}])],
  hands:['Wrists and fingers',steps([
    ...[{flex:55},{flex:-55},{side:20},{side:-24},{curl:open,spread:12},{curl:fist},{curl:point},{curl:[.9,0,0,1,1]},{curl:[0,1,1,1,1]},{curl:[.7,1,0,0,0]},{curl:[0,0,1,1,0]},
      {curl:[1,0,0,0,0]},{curl:[0,1,0,0,0]},{curl:[0,0,1,0,0]},{curl:[0,0,0,1,0]},{curl:[0,0,0,0,1]}]
      .map(v=>({arms:{swing:62,out:8,bend:62,turn:-10,curl:.05,...v.curl===undefined?{}:{swing:34,out:26,twist:-20,bend:118,palm:{fingers:[0,1,.08],face:[0,-.08,1]}},...v}}))],.35,.2)],
  spine:['Spine and waist',steps([{spine:[42,0,0]},{spine:[-26,0,0],hip:[0,-.02,.04]},{spine:[0,52,0]},{spine:[0,-52,0]},{spine:[0,0,34]},{spine:[0,0,-34]},{hips:[62,0,0],spine:[40,0,0],hip:[0,-.02,-.2],arms:{swing:88,out:6,bend:4}}].map(p=>({feet:wide,arms:{out:32,twist:0},...p})),.6)],
  hips:['Hips',steps([{hip:[.1,-.03,0]},{hip:[-.1,-.03,0]},{hip:[0,-.03,.1],hips:[-10,0,0]},{hip:[0,-.03,-.12],hips:[22,0,0]},{hips:[0,30,0],hip:[0,-.03,0]},{hips:[0,-30,0],hip:[0,-.03,0]},
    {hip:[-.09,-.02,0],footL:{at:[0,.5,.36],pitch:10},feet:{}},{hip:[.09,-.02,0],footR:{at:[0,.5,.36],pitch:10},feet:{}},{hip:[-.1,-.02,0],hips:[0,0,-8],footL:{at:[.62,.3,0],roll:20},feet:{}},{hip:[.1,-.02,0],hips:[0,0,8],footR:{at:[.62,.3,0],roll:20},feet:{}}].map(p=>({feet:{at:[.06,0,0],yaw:8},arms:{out:26},...p})),.55)],
  knees:['Knees and squat',steps([{hip:[0,-.2,0],hips:[12,0,0]},{hip:[0,-.62,-.12],hips:[36,0,0],spine:[22,0,0],head:[-34,0,0],feet:{at:[.12,0,0],yaw:26,knee:8},arms:{swing:140,out:10,bend:10}},
    {hip:[-.09,-.02,0],footL:{at:[0,.42,-.42],pitch:78}},{hip:[.09,-.02,0],footR:{at:[0,.42,-.42],pitch:78}},{hip:[0,-.38,.02],footL:{at:[0,0,.42]},footR:{at:[0,0,-.46],pitch:56}},{hip:[0,-.38,.02],footR:{at:[0,0,.42]},footL:{at:[0,0,-.46],pitch:56}}],.65)],
  feet:['Ankles and toes',steps([{feet:{pitch:46},hip:[0,.085,.06]},{feet:{pitch:-24},hip:[0,-.012,-.045]},{hip:[-.09,-.02,0],footL:{at:[0,.16,.2],pitch:38}},{hip:[-.09,-.02,0],footL:{at:[0,.16,.2],pitch:-30}},{hip:[.09,-.02,0],footR:{at:[0,.16,.2],pitch:38}},{hip:[.09,-.02,0],footR:{at:[0,.16,.2],pitch:-30}},
    {feet:{toe:-26}},{feet:{toes:34}},{feet:{toeSpread:7}},{feet:{yaw:36},hip:[0,-.012,0]}],.5)]
}
const jump=[[0,{}],[.5,{hip:[0,-.3,-.08],hips:[30,0,0],spine:[14,0,0],head:[-20,0,0],arms:{swing:-46,out:14}}],[.85,{hip:[0,.26,0],spine:[-6,0,0],feet:{at:[0,.2,0],pitch:42},arms:{swing:164,out:14,bend:10}}],
  [1.2,{hip:[0,-.26,-.06],hips:[26,0,0],spine:[12,0,0],head:[-16,0,0],arms:{swing:30,out:26}}],[1.8,{}],[2,{}]]
const lean=[[0,{}],[.7,{hip:[-.09,-.03,0],hips:[70,0,0],footL:{at:[0,.98,-1.12],pitch:88},head:[-34,0,0],arms:T}],[1.7,{hip:[-.09,-.03,0],hips:[70,0,0],footL:{at:[0,.98,-1.12],pitch:88},head:[-34,0,0],arms:T}],[2.5,{}],[2.7,{}]]
const last=keys=>keys.at(-1)[0]
const tests=[],partList=Object.entries(bodyParts)
const Body='Tests · Body',Head='Tests · Head and face',Whole='Tests · Everything'
for(const [id,[label,pose]] of partList)tests.push(moveClip({id:'Test-'+id,label,group:Body,length:last(pose),pose}))
tests.push(moveClip({id:'Test-jump',label:'Jump and land',group:Body,length:last(jump),pose:jump}),moveClip({id:'Test-balance',label:'One-leg balance',group:Body,length:last(lean),pose:lean}))
// Quick swings with sudden stops, for hair, cloth and soft tissue.
tests.push(moveClip({id:'Test-shake',label:'Hair and cloth shake',group:Body,length:4,pose:t=>{
  const a=plateau(t,0,1.35,.2),b=plateau(t,1.35,2.7,.2),c=plateau(t,2.7,4,.2),w=sin(tau*2*t)
  return {hip:[.05*b*w,-.03-.045*c*abs(w),0],hips:[0,34*a*w,0],spine:[8*c*w,30*a*w,12*b*w],head:[24*c*w,30*a*w,18*b*w],feet:{at:[.09,0,0],yaw:10},arms:{out:16+26*a,swing:14*c*w,bend:18}}
}}))

const F=(list,move=.28,hold=.22)=>steps(list,move,hold)
export const faceParts={
  brows:['Brows and forehead',F([{browRaise:1},{browInner:1},{browOuter:1},{browDown:1},{browSpread:1},{browOuterL:1},{browOuterR:1},{browDownL:1},{browDownR:1},{browOuterL:1,browDownR:1},{browOuterR:1,browDownL:1}])],
  eyes:['Eyes, lids and pupils',F([{lookX:-1},{lookX:1},{lookY:1},{lookY:-1},{lookX:-.8,lookY:.8},{lookX:.8,lookY:-.8},{blink:1},{blinkL:1},{blinkR:1},{widen:1},{squint:1},{lidRelax:1},{lidRaise:1},{cheekRaise:1},{eyePupilWide:1},{eyePupilNarrow:1},{eyelashesUpIN:1,eyelashesUpOUT:1},{eyelashesDownIN:1,eyelashesDownOUT:1}])],
  ears:['Ears',F([{earUp:1},{},{earUpL:1},{earUpR:1},{earUpL:1},{earUpR:1},{},{earUp:1},{},{earUp:1}],.22,.16)],
  nose:['Nose and nostrils',F([{wrinkle:1},{sneerL:1},{sneerR:1},{nostril:1},{noseNostrilCompress:1},{noseNostrilDepress:1},{noseNasolabialDeepen:1}])],
  cheeks:['Cheeks',F([{puff:1},{mouthCheekBlowL:1},{mouthCheekBlowR:1},{cheekSuck:1},{cheekRaise:1},{squint:1,cheekRaise:1}])],
  mouth:['Mouth and lips',F([{smile:1},{smileL:1},{smileR:1},{frown:1},{purse:1},{funnel:1},{stretch:1},{upperLip:1},{lowerLip:1},{upperLip:.8,lowerLip:.8},{lipPress:1},{lipBite:1},{mouthUpperLipBite:1},{mouthUpperLipRollIn:1,mouthLowerLipRollIn:1},{mouthShift:-1},{mouthShift:1},{chinRaise:1}])],
  jaw:['Jaw and teeth',F([{jawOpen:.5},{jawOpen:1},{jawOpen:.3,jawShift:-1},{jawOpen:.3,jawShift:1},{jawFwd:1},{jawBack:1},{jawClench:1},{smile:.6,upperLip:.7,lowerLip:.8},{smile:.6,upperLip:.7,lowerLip:.8,jawOpen:.35}],.35)],
  tongue:['Tongue',F([{jawOpen:.6},{jawOpen:.6,tongueOut:1},{jawOpen:.6,tongueOut:1,tongueSize:1},{jawOpen:.6,tongueOut:1,tongueSize:-1},{jawOpen:.6,tongueOut:1,tongueSide:-1},{jawOpen:.6,tongueOut:1,tongueSide:1},{jawOpen:.6,tongueOut:1,tongueLift:1},{jawOpen:.6,tongueOut:1,tongueLift:-1},{jawOpen:.6,tongueOut:.5,tongueCurl:1},{jawOpen:.5,tongueOut:.7,tongueRoll:1},{jawOpen:.6,tongueOut:-1},{jawOpen:.6,tongueLift:1}],.35)],
  throat:['Neck and throat',F([{neckStretch:1},{neckMastoidContract:1},{neckSwallowPh1:1},{neckSwallowPh2:1},{neckSwallowPh3:1},{neckSwallowPh4:1},{},{neckThroatUp:1},{neckThroatDown:1},{neckThroatInhale:1},{neckThroatExhale:1},{neckDigastricDown:1}],.24,.12)],
  speech:['Speech sounds',F([{jawOpen:.62},{jawOpen:.25,stretch:.5,smile:.25},{jawOpen:.12,smile:.55,stretch:.3},{jawOpen:.4,funnel:.75},{jawOpen:.12,purse:.85,funnel:.3},{lipPress:.75},{lipBite:.7,upperLip:.2},{jawOpen:.2,tongueLift:.8,tongueCurl:.7},{jawOpen:.16,tongueOut:.3},{jawOpen:.06,stretch:.35,lowerLip:.35,upperLip:.2},{jawOpen:.12,funnel:.55,lowerLip:.2}],.16,.12)]
}
// Every expression in the panel, in order.
const moods=Object.entries(allExpressionPresets).filter(([id])=>id!=='neutral').map(([,p])=>p.values)
const tour=steps(moods,.3,.4)
function talking(t){
  const a=sin(tau*2.4*t),b=sin(tau*1.6*t+1),c=sin(tau*.6*t),open=max(0,.16+.2*a+.12*b)
  return {jawOpen:open,funnel:max(0,.35*b*c),stretch:max(0,.25*a*-c),smile:.16+.12*c,upperLip:.1+.1*max(0,a),lowerLip:.16*max(0,b),browRaise:.25*max(0,sin(tau*.4*t)),blink:max(bump(fract(t/5),.12,.16),bump(fract(t/5),.58,.62))}
}
const headTests=Object.entries(faceParts).map(([id,[label,face]])=>moveClip({id:'Face-'+id,label,group:Head,length:last(face),face}))
headTests.push(moveClip({id:'Face-moods',label:'All expressions',group:Head,length:last(tour),face:tour}))
const pulse=(shape,n)=>t=>({...scaled(shows(shape),.72+.28*sin(tau*n*t)**2)})
headTests.push(moveClip({id:'Face-laugh',label:'Laughing',group:Head,length:2,face:t=>pulse('laughHard',2)(t),pose:t=>({spine:[4+3*sin(tau*4*t),0,0],head:[-8+5*sin(tau*4*t),0,4*sin(tau*.5*t)],arms:{shrug:5+4*sin(tau*4*t)}})}),
  moveClip({id:'Face-cry',label:'Crying',group:Head,length:2,face:pulse('sob',1.5),pose:t=>({spine:[12+3*sin(tau*3*t),0,0],head:[20+3*sin(tau*3*t),0,0],arms:{shrug:8+5*sin(tau*3*t),swing:6}})}),
  moveClip({id:'Face-talk',label:'Talking',group:Head,length:5,face:talking}))
const allFace=join(Object.values(faceParts).map(p=>p[1])),neckKeys=bodyParts.neck[1]
// The whole head: every face part, then the neck with the eyes leading it.
const headPose=[[0,{}],...neckKeys.map(([t,p])=>[last(allFace)+t,p])],headFace=[...allFace,[last(allFace)+last(neckKeys),{}]]
headTests.unshift(moveClip({id:'Test-head',label:'Whole head',group:Head,length:last(headPose),pose:headPose,face:headFace}))
const wholeBody=join([...partList.map(([,p])=>p[1]),jump,lean])
tests.unshift(moveClip({id:'Test-body',label:'Whole body',group:Body,length:last(wholeBody),pose:wholeBody}))
// Both at once: the face runs its parts and moods while the body runs its own.
const faceFill=join([allFace,tour]).filter(([t])=>t<=last(wholeBody)-.5)
const everything=moveClip({id:'Test-everything',label:'Whole character',group:Whole,length:last(wholeBody),pose:wholeBody,face:[...faceFill,[last(wholeBody),{}]]})

const all=[...loops,everything,...headTests,...tests]
export const studioClips=Object.fromEntries(all.map(clip=>[clip.id,clip]))
export const studioGroups=[...new Set(all.map(clip=>clip.group))].map(group=>[group,all.filter(clip=>clip.group===group).map(clip=>clip.id)])
