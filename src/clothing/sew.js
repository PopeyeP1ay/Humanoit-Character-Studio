import {bodyColliders} from './cloth-contact.js'
import {weld} from './pattern-weld.js'

// Sew and drape a made-to-measure garment without a native solver. Position
// based dynamics on the welded panels: exact cut lengths, weak bending,
// gravity, friction and contact with the still body and with itself.
const {max,min,sqrt}=Math

// Collect everything the solver needs in plain arrays for a worker.
export function sewingInput(body,frame,mesh,pattern,item,gap,posed,under=[]){
  const {map,groups}=weld(mesh),n=groups.length,p=posed??mesh.positions
  const start=new Float32Array(3*n),mass=new Float32Array(n)
  groups.forEach((g,i)=>{for(const j of g)for(let k=0;k<3;k++)start[3*i+k]+=p[3*j+k]/g.length})
  const flat=mesh.rest2d,length=(a,b)=>Math.hypot(flat[2*a]-flat[2*b],flat[2*a+1]-flat[2*b+1])
  const edges=new Map(),opposite=new Map(),faces=[],t=mesh.indices
  for(let i=0;i<t.length;i+=3){
    const ids=[t[i],t[i+1],t[i+2]],w=ids.map(j=>map[j])
    if(w[0]===w[1]||w[1]===w[2]||w[0]===w[2])continue
    faces.push(...w)
    const area=Math.abs((flat[2*ids[1]]-flat[2*ids[0]])*(flat[2*ids[2]+1]-flat[2*ids[0]+1])-(flat[2*ids[2]]-flat[2*ids[0]])*(flat[2*ids[1]+1]-flat[2*ids[0]+1]))/2
    for(const j of w)mass[j]+=area/3
    for(let e=0;e<3;e++){
      const a=e,b=(e+1)%3,c=(e+2)%3,key=min(w[a],w[b])*65536+max(w[a],w[b]),l=length(ids[a],ids[b])
      const row=edges.get(key)??[w[a],w[b],0,0]
      row[2]+=l;row[3]++;edges.set(key,row)
      // Height of the opposite corner over this edge gives the flat width.
      const h=l?2*area/l:0,ax=length(ids[a],ids[c]),along=sqrt(max(0,ax*ax-h*h))*(length(ids[b],ids[c])**2>ax*ax+l*l?-1:1)
      const other=opposite.get(key),mine={id:w[c],h,along:w[a]<w[b]?along:l-along}
      if(other)other.push(mine);else opposite.set(key,[mine])
    }
  }
  const links=[],bends=[],crisp=[]
  // Turned hems and seam allowances are several layers thick.
  const rim=new Uint8Array(n)
  for(const [key,pair] of opposite)if(pair.length===1){rim[key>>>16]=1;rim[key&65535]=1}
  for(const [a,b,sum,count] of edges.values())links.push(a,b,sum/count)
  for(const [key,pair] of opposite)if(pair.length===2&&pair[0].id!==pair[1].id){
    const sewn=groups[key>>>16].length>1&&groups[key&65535].length>1
    const row=sewn||rim[pair[0].id]||rim[pair[1].id]||rim[key>>>16]||rim[key&65535]?crisp:bends
    row.push(pair[0].id,pair[1].id,Math.hypot(pair[0].h+pair[1].h,pair[0].along-pair[1].along))
  }
  for(let i=0;i<n;i++)if(rim[i])mass[i]*=2
  const hold=new Set(mesh.pins.map(i=>map[i])),bands=new Map()
  for(const [a,b,band] of mesh.elastic)if(band.enabled)bands.set(min(map[a],map[b])*65536+max(map[a],map[b]),band.ratio)
  let k=0
  for(const key of edges.keys()){if(bands.has(key))links[3*k+2]*=bands.get(key);k++}
  // Keep only the part of the skin that the cloth can reach.
  let low=Infinity,high=-Infinity
  for(let i=1;i<start.length;i+=3){low=min(low,start[i]);high=max(high,start[i])}
  const near=new Int32Array(frame.positions.length/3).fill(-1),skin=[],tris=[],limbs=[],r=body.regions??{}
  const arm=i=>Number(['bicep','elbow','forearm','wrist','hand'].some(k=>r[k]?.[i]>.35))
  for(let i=0;i<body.triangles.length;i+=3){
    const ids=[0,1,2].map(e=>body.triangles[i+e])
    if(ids.every(j=>frame.positions[3*j+1]<low-.3||frame.positions[3*j+1]>high+.12))continue
    for(const j of ids){
      if(near[j]<0){near[j]=skin.length/3;for(let h=0;h<3;h++)skin.push(frame.positions[3*j+h])}
      tris.push(near[j])
    }
    limbs.push(arm(ids[0]))
  }
  // In a held pose the garment also rests on the clothes underneath.
  const cloth=[],sheets=[]
  for(const layer of under){
    const offset=cloth.length/3
    for(const v of layer.positions)cloth.push(v)
    for(const i of layer.indices)sheets.push(i+offset)
  }
  // While fitting, a bodice only feels the trunk and a sleeve only its arm.
  const part=new Uint8Array(n)
  if(pattern.panels.some(p=>p.wrap==='torso'))groups.forEach((g,i)=>{
    part[i]=g.every(j=>pattern.panels[mesh.panelIds[j]].wrap?.startsWith('arm'))?2:1
  })
  const {weight,bend,warp,weft,shear}=item.regions.whole.physical
  return {map:Uint32Array.from(map),start,mass,faces:Uint32Array.from(faces),links:Float32Array.from(links),bends:Float32Array.from(bends),crisp:Float32Array.from(crisp),
    hold:Uint32Array.from(hold),skin:Float32Array.from(skin),triangles:Uint32Array.from(tris),limbs:Uint8Array.from(limbs),part,gap,
    cloth:Float32Array.from(cloth),sheets:Uint32Array.from(sheets),settled:!!posed,
    fabric:{weight,bend,stretch:(warp+weft+shear)/3}}
}

export function sew(input,progress=()=>{}){
  const {map,start,mass,faces,links,bends,crisp,hold,skin,triangles,limbs,part,gap,settled,fabric,cloth=[],sheets=[]}=input
  const n=mass.length,x=Float64Array.from(start),v=new Float64Array(3*n),old=new Float64Array(3*n)
  const collider=triangles=>bodyColliders({triangles},{positions:skin})[0]?.tree
  const tree=collider(triangles),only=v=>collider(triangles.filter((_,i)=>limbs[i/3|0]===v))
  const lower=sheets.length?bodyColliders({triangles:sheets},{positions:cloth})[0].tree:null
  const near=part.some(Boolean)?[tree,only(0)??tree,only(1)??tree]:[tree,tree,tree]
  const plane=new Float64Array(4*n),touch=new Uint8Array(n),inverse=new Float64Array(n)
  const mean=mass.reduce((a,b)=>a+b,0)/n
  for(let i=0;i<n;i++)inverse[i]=min(4,mean/max(mass[i],mean*.05))
  const level=Array.from(hold,i=>start[3*i+1])
  function contacts(reach,fitting){
    for(let i=0;i<n;i++){
      const k=3*i
      touch[i]=0
      // Clothes underneath are open sheets. Past their edge, or deep in one of
      // their creases, only the skin counts.
      if(lower?.closest(x[k],x[k+1],x[k+2],.02,null)&&above(lower)){press(lower,i,k);continue}
      const tree=near[fitting?part[i]:0]
      if(tree.closest(x[k],x[k+1],x[k+2],reach,null))press(tree,i,k)
    }
  }
  function above(t){
    const d=t.dx*t.nx+t.dy*t.ny+t.dz*t.nz
    return d>-.012&&Math.abs(d)>=.8*sqrt(t.dx**2+t.dy**2+t.dz**2)-1e-5
  }
  function press(tree,i,k){
    let nx=tree.nx,ny=tree.ny,nz=tree.nz
    const d=tree.dx*nx+tree.dy*ny+tree.dz*nz,l=sqrt(tree.dx**2+tree.dy**2+tree.dz**2)
    // Outside, push along the true separation for round limbs and edges.
    if(d>0&&l>1e-5){nx=tree.dx/l;ny=tree.dy/l;nz=tree.dz/l}
    const px=x[k]-tree.dx,py=x[k+1]-tree.dy,pz=x[k+2]-tree.dz
    plane[4*i]=nx;plane[4*i+1]=ny;plane[4*i+2]=nz;plane[4*i+3]=nx*px+ny*py+nz*pz+gap
    touch[i]=1
  }
  function distances(list,stiff){
    for(let k=0;k<list.length;k+=3){
      const a=3*list[k],b=3*list[k+1],rest=list[k+2],dx=x[b]-x[a],dy=x[b+1]-x[a+1],dz=x[b+2]-x[a+2]
      const l=sqrt(dx*dx+dy*dy+dz*dz)||1e-9,wa=inverse[list[k]],wb=inverse[list[k+1]]
      const s=(l-rest)/l*stiff/(wa+wb)
      x[a]+=dx*s*wa;x[a+1]+=dy*s*wa;x[a+2]+=dz*s*wa
      x[b]-=dx*s*wb;x[b+1]-=dy*s*wb;x[b+2]-=dz*s*wb
    }
  }
  // Friction acts against the motion since the start of the substep.
  function collide(friction){
    for(let i=0;i<n;i++){
      if(!touch[i])continue
      const k=3*i,p=4*i,nx=plane[p],ny=plane[p+1],nz=plane[p+2]
      const depth=plane[p+3]-x[k]*nx-x[k+1]*ny-x[k+2]*nz
      if(depth<=0)continue
      x[k]+=depth*nx;x[k+1]+=depth*ny;x[k+2]+=depth*nz
      const dx=x[k]-old[k],dy=x[k+1]-old[k+1],dz=x[k+2]-old[k+2],d=dx*nx+dy*ny+dz*nz
      const tx=dx-d*nx,ty=dy-d*ny,tz=dz-d*nz,l=sqrt(tx*tx+ty*ty+tz*tz)
      const s=l>1e-9?min(1,friction*(depth+1e-5)/l):0
      x[k]-=s*tx;x[k+1]-=s*ty;x[k+2]-=s*tz
    }
  }
  // Keep folds apart. Neighbours on the cloth are always farther than this.
  const pad=min(.007,.45*links.reduce((s,l,i)=>i%3===2?s+l:s,0)/(links.length/3)),grid=new Map()
  function separate(){
    grid.clear()
    const cell=(a,b,c)=>((a+512)*1024+b+512)*1024+c+512
    for(let i=0;i<n;i++){
      const key=cell(Math.floor(x[3*i]/pad),Math.floor(x[3*i+1]/pad),Math.floor(x[3*i+2]/pad)),row=grid.get(key)
      if(row)row.push(i);else grid.set(key,[i])
    }
    for(let i=0;i<n;i++){
      const k=3*i,a=Math.floor(x[k]/pad),b=Math.floor(x[k+1]/pad),c=Math.floor(x[k+2]/pad)
      for(let h=0;h<27;h++){
        const row=grid.get(cell(a+h%3-1,b+(h/3|0)%3-1,c+(h/9|0)-1))
        if(row)for(const j of row){
          if(j<=i)continue
          const q=3*j,dx=x[q]-x[k],dy=x[q+1]-x[k+1],dz=x[q+2]-x[k+2],l=sqrt(dx*dx+dy*dy+dz*dz)
          if(l>=pad||l<1e-7)continue
          const s=.25*(pad-l)/l
          x[k]-=s*dx;x[k+1]-=s*dy;x[k+2]-=s*dz;x[q]+=s*dx;x[q+1]+=s*dy;x[q+2]+=s*dz
        }
      }
    }
  }

  // Lift the rough placement out of the skin first.
  for(let i=0;i<6;i++){contacts(settled?.03:.09,!settled);old.set(x);collide(0)}
  const settle=settled?0:60,frames=settled?130:260,substeps=10,dt=1/60/substeps,stiff=.35+.0065*fabric.stretch
  const fold=.0025*2**((fabric.bend-30)/12)
  for(let f=0;f<frames;f++){
    const fitting=f<settle,calm=fitting?.86:f>frames-50?.96:.9985,g=fitting?0:-9.81*min(1,(f-settle)/20)
    contacts(.05,f<settle-15)
    for(let s=0;s<substeps;s++){
      for(let i=0;i<3*n;i++){old[i]=x[i];if(i%3===1)v[i]+=g*dt;x[i]+=v[i]*dt}
      distances(links,fitting?.6:stiff)
      distances(bends,fitting?.05:min(.4,fold))
      distances(crisp,fitting?.1:min(.5,.03+5*fold))
      hold.forEach((i,k)=>{
        x[3*i+1]+=(level[k]-x[3*i+1])*.3
        // A leaning waist carries its band along.
        if(settled)for(const h of [0,2])x[3*i+h]+=(start[3*i+h]-x[3*i+h])*.3
      })
      collide(fitting?.05:.45)
      for(let i=0;i<3*n;i++)v[i]=max(-3,min(3,(x[i]-old[i])/dt))*calm
    }
    if(!fitting&&f%2===0)separate()
    if(f%10===0)progress(f/frames)
  }
  // Finish outside the skin without pulling on the seams again.
  for(let i=0;i<4;i++){distances(links,.5);contacts(.05);old.set(x);collide(0)}
  let moved=0,strain=0,deep=0
  for(let i=0;i<3*n;i++)moved+=Math.abs(v[i])/(3*n)
  for(let k=0;k<links.length;k+=3){
    const a=3*links[k],b=3*links[k+1]
    strain+=Math.abs(Math.hypot(x[a]-x[b],x[a+1]-x[b+1],x[a+2]-x[b+2])/links[k+2]-1)/(links.length/3)
  }
  for(let i=0;i<n;i++)if(tree.closest(x[3*i],x[3*i+1],x[3*i+2],.05,null)&&tree.dx*tree.nx+tree.dy*tree.ny+tree.dz*tree.nz<0)deep++
  if(!x.every(Number.isFinite))throw Error('The garment could not be sewn on this body.')
  const positions=new Float32Array(3*map.length)
  for(let i=0;i<map.length;i++)for(let k=0;k<3;k++)positions[3*i+k]=x[3*map[i]+k]
  return {positions,stats:{speed:moved,strain,inside:deep,vertices:n,faces:faces.length/3}}
}
