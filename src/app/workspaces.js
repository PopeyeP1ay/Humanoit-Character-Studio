// The one map from workspaces to tool pages. A page is an existing tab with the
// subpages that belong in that workspace. Every subpage appears exactly once.
const page=(label,icon,tab=label,subs=null)=>({id:label,label,icon,tab,subs})
export const workspaces=[
  {id:'Character',icon:'UserRound',pages:[
    {id:'Presets',label:'Presets',icon:'Library',tab:'Presets',subs:null},
    page('Body','PersonStanding','Body',['Params','Advanced','Sculpt','Blend','Measure']),
    page('Face','ScanFace'),page('Eyes','Eye'),page('Hair','Scissors'),page('Hands','Hand'),page('Feet','Footprints'),
    page('Skin','Palette','Style',['Skin','Makeup','Materials','Textures']),
    page('Clothing','Shirt'),page('Rig','Bone','Pose',['Rigging'])]},
  {id:'Scene',icon:'Layers',pages:[page('Objects','Box','Scene'),page('Environment','Sun','Style',['Scene'])]},
  {id:'Animation',icon:'Video',pages:[
    page('Library','Library','Animation',['Library']),page('Pose','PersonStanding','Pose',['Preview','Posture','Motion','Skeleton']),
    page('MoCap','Video','Animation',['MoCap','Live Motion']),page('Bake','Download','Animation',['Bake'])]},
  {id:'Simulation',icon:'Activity',pages:[
    page('Body physics','Activity','Body',['Physics']),page('Dynamics','Waypoints'),page('Contacts','Footprints','Animation',['Contacts'])]},
  {id:'Play',icon:'Play',pages:[page('Sandbox','Play','Animation',['Play']),page('Voice','Smile','Animation',['Voice'])]},
  {id:'Export',icon:'Download',pages:[page('Export','Download')]}
]
const basic=['Presets','Body','Style','Clothing','Pose','Export']
export function pagesFor(workspace,engine){
  return workspace.pages.filter(p=>engine==='epic'||basic.includes(p.tab)&&p.label!=='Rig')
}
// Unlisted combinations fall back to the first page of that tab.
export function locate(tab,sub){
  let fallback
  for(const workspace of workspaces)for(const page of workspace.pages)if(page.tab===tab){
    if(!page.subs||page.subs.includes(sub))return {workspace,page}
    fallback??={workspace,page}
  }
  return fallback??{workspace:workspaces[0],page:workspaces[0].pages[1]}
}
// A plain link to a tab opens its main page, never a page moved elsewhere.
export function defaultSub(tab,remembered,list){
  const home=locate(tab)
  const own=home.page.subs?list.filter(s=>home.page.subs.includes(s)):list
  return own.includes(remembered)?remembered:own[0]??list[0]
}
