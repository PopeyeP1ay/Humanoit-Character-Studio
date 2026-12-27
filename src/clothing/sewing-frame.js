import {createPoser} from '../posing/index.js'
import {bodyColliders} from './cloth-contact.js'
import {bind} from './tailored-bind.js'
import {readDrape} from './drape.js'
import {hangSkirt} from './hang.js'
import {samePose} from './rest-fit.js'
import {sewingInput} from './sew.js'

// The stance clothes are cut and sewn in: arms clear of the body, and legs
// apart for trousers. A skirt hangs around legs that stand together.
const stance=legs=>({lowerarm_l:[0,-3,30],lowerarm_r:[0,-3,30],upperarm_l:[0,-5,0],upperarm_r:[0,-5,0],
  ...(legs&&{thigh_l:[0,-7,0],thigh_r:[0,-7,0]})})
export function sewingFrame(body,model,cut){
  const angles=stance(cut!=='skirt'&&cut!=='dress')
  const ref=createPoser({...body,...model.skin,poseSkin:null})(model.rest,'a',{angles})
  return {...model,positions:ref.positions.slice(),joints:ref.joints.slice(),rotations:ref.rotations.slice(),refinement:null,seated:false}
}

const clearance=(item,layer)=>.001*(1+(item.regions.whole.fit.offset??3)+2.5*layer)

// A sewn garment is solved once in the sewing stance, follows the skin in
// every pose, and hangs again when a pose is held. The first result can be
// saved with the project. The second belongs to one pose and is never saved.
export function sewnFit(body,layout,ref,still,cut){
  let follow,hang=null,record=null,held=null,failed=null,want=false,failure=null,version=0
  const posed=layout.positions.slice()
  return {
    ref,
    // Returns true when the garment changed shape in the sewing stance.
    choose(next){
      if(follow&&next===record)return false
      record=next;held=failed=null;version++
      const fitted=layout.positions.slice()
      if(record){
        const delta=readDrape(record)
        for(let i=0;i<fitted.length;i++)fitted[i]+=delta[i]
      }
      this.fitted=fitted
      follow=bind(body,ref,fitted,bodyColliders({triangles:body.triangles},ref)[0].tree)
      hang=cut==='skirt'||cut==='dress'?hangSkirt(body,ref,fitted):null
      return true
    },
    pose(frame,out,settle,below='',tree){
      follow(frame,out)
      hang?.(frame,out,tree,.004)
      posed.set(out)
      const ready=!!record&&!still.needed
      if(held&&!samePose(held.rotations,frame.rotations))held=null
      if(failed&&!samePose(failed.rotations,frame.rotations))failed=failure=null
      if(held)for(let i=0;i<out.length;i++)out[i]+=held.delta[i]
      if(failed&&failed.below!==below)failed=failure=null
      want=settle&&ready&&!failed&&(held?held.below!==below:!!below||!samePose(ref.rotations,frame.rotations))
    },
    get needed(){return want},
    get failure(){return failure},
    // Changes whenever an outer garment has to settle on this one again.
    get version(){return version},
    apply(result,below){held={rotations:result.rotations,delta:readDrape(result),below};want=false;version++},
    skip(frame,error,below){failed={rotations:frame.rotations.slice(),below};failure=error;want=false},
    // First sew the flat pieces, later settle the finished garment in a pose.
    input(item,pattern,layer){
      return {base:layout.positions.slice(),rotations:ref.rotations.slice(),stage:'cut',
        sew:sewingInput(body,ref,layout,pattern,item,clearance(item,layer))}
    },
    settling(item,pattern,layer,frame,under){
      return {base:posed.slice(),rotations:frame.rotations.slice(),stage:'pose',
        sew:sewingInput(body,frame,layout,pattern,item,clearance(item,under.length?0:layer),posed,under)}
    }
  }
}

// Solve off the main thread. Cancelling a fit stops its worker at once.
export function sewGarment(input,signal,progress){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./sew-worker.js',import.meta.url),{type:'module',name:'Garment sewing'}),start=performance.now()
    const stop=()=>{worker.terminate();signal?.removeEventListener('abort',abort)}
    const abort=()=>{stop();reject(new DOMException('Cancelled','AbortError'))}
    if(signal?.aborted)return abort()
    signal?.addEventListener('abort',abort,{once:true})
    worker.onerror=e=>{stop();reject(Error(e.message||'The garment could not be sewn.'))}
    worker.onmessage=({data})=>{
      if(data.progress!=null)return progress?.(data.progress)
      stop()
      if(data.error)return reject(Error(data.error))
      resolve({positions:Array.from(data.positions),stats:{...data.stats,seconds:((performance.now()-start)/1000).toFixed(1)}})
    }
    worker.postMessage(input)
  })
}
