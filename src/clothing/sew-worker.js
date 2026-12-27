import {sew} from './sew.js'

self.onmessage=({data})=>{
  try{
    const result=sew(data,progress=>self.postMessage({progress}))
    self.postMessage(result,[result.positions.buffer])
  }catch(e){self.postMessage({error:e.message||String(e)})}
}
