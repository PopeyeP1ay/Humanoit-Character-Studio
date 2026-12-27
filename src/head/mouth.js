// Jaw, lips and tongue for something between them, on top of an expression.
const rules=[[/^jawOpen$/,'open',1],[/^mouthFunnel[UD][LR]$/,'round',1],[/^mouthUpperLipRaise[LR]$/,'lift',1],
  [/^tongueDown$/,'tongue',1],[/^tongueIn$/,'tongue',.7],[/^mouthLipsThin[UD][LR]$/,'press',1]]
export function openMouth(names,raw,shape,out=new Float32Array(raw.length)){
  out.set(raw)
  names.forEach((n,i)=>{
    for(const [name,key,amount] of rules)if(name.test(n)){const v=amount*(shape[key]??0);if(v>out[i])out[i]=v}
    // A tongue that is pushed away cannot stick out.
    if(n==='tongueOut'&&shape.tongue>0)out[i]*=1-shape.tongue
  })
  return out
}
