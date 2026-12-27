// When things happen while a character smokes. The motion of the hand and the
// cigarette both read this, so they always agree. Times are fractions of a loop.
export const smokeId='Smoke',smokeLength=20
export const beats={reach:.02,hold:.09,drag:[.1,.18],take:.195,lowered:.275,exhale:[.25,.37],tap:.36,raise:.42,give:.49,put:.505,leave:.52,away:.6,left:[.62,.74],right:[.76,.88]}
const ease=(v,a,b)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t)}
// Up at once, down slowly.
const swell=(v,a,b)=>v<=a||v>=b?0:ease(v,a,a+.3*(b-a))*(1-ease(v,a+.6*(b-a),b))
// How far the hand is raised to the mouth.
export const handUp=u=>Math.max(ease(u,beats.reach,beats.hold)*(1-ease(u,beats.take+.012,beats.lowered)),ease(u,beats.raise,beats.give)*(1-ease(u,beats.leave,beats.away)))
export const tapping=u=>swell(u,beats.tap-.012,beats.tap+.012)
export const defaults={amount:1,glow:1,every:12,lasts:5}
export const ranges={amount:[0,2],glow:[0,2],every:[4,40],lasts:[1,30]}
export function validSmoke(s){
  return s===null||!!s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).every(k=>Object.hasOwn(ranges,k))&&
    Object.entries(ranges).every(([k,[a,b]])=>Number.isFinite(s[k])&&s[k]>=a&&s[k]<=b)
}
// What the cigarette does at one moment. `u` is the place in the smoking loop, or
// null when the character does something else and it stays between the lips.
// drag and puff are 0 to 1, hand is 0 between the lips and 1 between the fingers.
export function smokeAt(time,every,u=null){
  if(u===null){
    const t=(time%every+every)%every,s=Math.min(1,every/8)
    return {drag:swell(t,.4*s,2.2*s),puff:swell(t,2.7*s,4.9*s),hand:0,tap:t>5.6*s&&t<5.8*s}
  }
  const {take,put,drag,exhale,tap}=beats
  return {drag:swell(u,...drag),puff:swell(u,...exhale),hand:ease(u,take-.01,take+.012)*(1-ease(u,put-.012,put+.01)),tap:Math.abs(u-tap)<.008}
}
