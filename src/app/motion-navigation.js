export function stopMotionOnTabChange(ctx,id,sub,lab,leaving){
  // Dynamics preserves some playback, but Play must release its camera.
  if(ctx.tab==='Animation'&&['Play','Live Motion','Voice','MoCap'].includes(ctx.sub)&&
    (id!=='Animation'||(sub&&sub!==ctx.sub)))return ctx.motion.stop()
  if(ctx.motion.performing)return ctx.motion.stop()
  if(ctx.motion.dynamic){
    if(id!==(ctx.motion.clothing?'Clothing':'Body'))ctx.motion.stop()
  }else if(!lab&&!(ctx.motion.feet&&id==='Feet'&&sub!=='Measure')&&(id!=='Pose'||ctx.tab==='Body'&&ctx.motion.active||leaving))ctx.motion.stop()
}
