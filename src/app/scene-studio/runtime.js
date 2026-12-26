import {AnimationMixer,Box3,Group} from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
import {readLocalGLBAsset} from '../../wardrobe/import.js'
import {actor,anchor,simulate,step} from './simulation.js'
import {packScene,unpackScene} from './archive.js'

function release(source){
  const resources=new Set()
  source.scene.traverse(node=>{
    if(node.geometry)resources.add(node.geometry)
    if(node.skeleton)resources.add(node.skeleton)
    for(const m of [node.material].flat())if(m){
      resources.add(m)
      for(const t of Object.values(m))if(t?.isTexture)resources.add(t)
    }
  })
  for(const resource of resources)resource.dispose()
}

export function cast(){
  const root=new Group(),items=[],assets=[]
  let clock=0
  function pose(item){
    const {a,group,mixer}=item
    group.visible=a.visible
    group.position.set(a.x,a.y,a.z)
    group.rotation.y=a.yaw*Math.PI/180
    group.scale.setScalar(a.height/item.height)
    if(a.clip!==item.clip){
      mixer.stopAllAction()
      if(a.clip>=0)mixer.clipAction(assets[a.asset].source.animations[a.clip]).play()
      item.clip=a.clip
    }
    if(a.visible&&a.clip>=0)mixer.setTime(clock*a.speed)
  }
  function add(a){
    const asset=assets[a.asset]
    if(a.clip>=asset.source.animations.length)throw Error('Unknown animation.')
    const node=clone(asset.source.scene)
    const group=new Group(),offset=new Group()
    offset.add(node);group.add(offset)
    offset.position.copy(asset.origin)
    const materials=new Map()
    function own(m){if(!materials.has(m))materials.set(m,m.clone());return materials.get(m)}
    node.traverse(o=>{
      if(o.isCamera||o.isLight)o.visible=false
      if(o.material)o.material=Array.isArray(o.material)?o.material.map(own):own(o.material)
    })
    const item={a,group,node,mixer:new AnimationMixer(node),materials,height:asset.height}
    items.push(item);root.add(group);pose(item)
    return item
  }
  async function load(bytes){
    const source=await readLocalGLBAsset(bytes)
    const box=new Box3().setFromObject(source.scene),height=box.max.y-box.min.y
    if(!(height>0)||![...box.min,...box.max].every(Number.isFinite)){
      release(source);throw Error('The GLB needs a visible mesh with finite bounds.')
    }
    const origin=box.min.clone().add(box.max).multiplyScalar(-.5)
    origin.y=-box.min.y
    return assets.push({source,bytes,origin,height})-1
  }
  function remove(item){
    item.mixer.stopAllAction();item.mixer.uncacheRoot(item.node)
    item.node.traverse(o=>o.skeleton?.dispose())
    for(const material of item.materials.values())material.dispose()
    item.group.removeFromParent();items.splice(items.indexOf(item),1)
    const id=item.a.asset
    if(!items.some(i=>i.a.asset===id)){
      release(assets[id].source);assets.splice(id,1)
      for(const i of items)if(i.a.asset>id)i.a.asset--
    }
  }
  function dispose(){
    while(items.length)remove(items.at(-1))
    for(const asset of assets)release(asset.source)
    assets.length=0;root.removeFromParent()
  }
  return {root,items,assets,pose,remove,dispose,
    async import(bytes,name){
      const id=await load(bytes)
      const n=items.length+1
      return add(actor(name.slice(0,100),id,Math.ceil(n/2)*(n%2?1:-1)))
    },
    duplicate({a}){return add({...a,name:(a.name.slice(0,92)+' copy'),locked:false,x:a.x+.85})},
    get time(){return clock},
    seek(t){clock=t;items.forEach(pose)},
    tick(physics){
      if(physics)simulate([anchor,...items.map(i=>i.a)])
      clock+=step
    },
    save(){return packScene(items.map(i=>i.a),assets.map(a=>a.bytes),clock)},
    async restore(bytes){
      if(items.length||assets.length)throw Error('Load into an empty cast.')
      const data=unpackScene(bytes)
      try{
        for(const bytes of data.assets)await load(bytes)
        clock=data.time
        for(const a of data.actors)add(a)
      }catch(e){dispose();throw e}
    }}
}
