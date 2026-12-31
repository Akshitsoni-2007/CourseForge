import {forceSimulation,forceManyBody,forceLink,forceCollide,forceX,forceY,type SimulationNodeDatum} from 'd3-force'

export const kinds=['Subject','Skill','Concept'] as const
export const relations=['covers','requires','includes','related'] as const
export const levels=['Unrated','Beginner','Developing','Proficient','Advanced']
export type Kind=typeof kinds[number]
export type Topic={id:string;name:string;kind:Kind;level:number}
export type Course={id:string;name:string;kind:'Course';status:string}
export type Vertex=Topic|Course
export type Edge={source:string;target:string;relation:typeof relations[number]}
export type Graph={nodes:Topic[];courses:Course[];edges:Edge[];revision:number;positions:Record<string,[number,number]>}
export type Suggestions={topics:Record<string,string[]>;cached:boolean;usage?:{total_tokens?:number}}

export async function request<T>(path='',body?:object,provider=''):Promise<T>{
  const res=await fetch('/api/knowledge'+path,{
    method:path?'POST':body?'PUT':'GET',cache:'no-store',
    headers:{'Content-Type':'application/json','X-CourseForge':'1','X-AI-Provider':provider},
    body:JSON.stringify(body)
  })
  const data=await res.json().catch(()=>null)
  if(!res.ok||!data)throw Error(typeof data?.detail==='string'?data.detail:'Could not access the graph. Check the API and retry.')
  return data
}

export function create(name:string,kind:Kind):Topic{
  return {id:'n'+crypto.randomUUID(),name,kind,level:0}
}

export function connect(edges:Edge[],edge:Edge){
  if(edge.source!==edge.target&&!edges.some(e=>e.source===edge.source&&e.target===edge.target&&e.relation===edge.relation))
    edges.push(edge)
}

export function remove(g:Graph,id:string,into?:string){
  g.nodes=g.nodes.filter(n=>n.id!==id)
  delete g.positions[id]
  const edges=g.edges
  g.edges=[]
  for(const e of edges){
    if(!into && [e.source,e.target].includes(id))continue
    connect(g.edges,{...e,source:e.source===id?into!:e.source,target:e.target===id?into!:e.target})
  }
}

export function apply(g:Graph,source:string,result:Suggestions){
  for(const [group,names] of Object.entries(result.topics)){
    const kind=group==='subjects'?'Subject':group==='concepts'?'Concept':'Skill'
    for(const name of names){
      let node=g.nodes.find(n=>n.kind===kind&&n.name.toLowerCase()===name.toLowerCase())
      if(!node){node=create(name,kind);g.nodes.push(node)}
      connect(g.edges,{source,target:node.id,relation:group==='prerequisites'?'requires':'covers'})
    }
  }
}

// Reserve room for the 144px label, two lines of text, status and selection halo.
// Force collision is approximate, so check actual rectangles after simulation.
function separate(points:(SimulationNodeDatum & {id:string})[]){
  const placed:{x:number;y:number}[]=[]
  const result:Record<string,{x:number;y:number}>={}
  for(const p of points){
    let x=p.x!, y=p.y!
    for(let i=1;placed.some(q=>Math.abs(x-q.x)<164&&Math.abs(y-q.y)<120);i++){
      // Search outward from the force layout's preferred position.
      x=p.x!+Math.cos(i*2.4)*32*Math.sqrt(i)
      y=p.y!+Math.sin(i*2.4)*26*Math.sqrt(i)
    }
    result[p.id]={x,y}
    placed.push({x,y})
  }
  return result
}

export function layout(g:Graph,rebuild=false){
  const angle=rebuild?Math.random()*2*Math.PI:0
  const points:(SimulationNodeDatum & {id:string})[]=[...g.courses,...g.nodes].map(({id},i)=>{
    const saved=!rebuild&&g.positions[id]
    if(saved)return {id,x:saved[0],y:saved[1],fx:saved[0],fy:saved[1]}
    const r=12*Math.sqrt(i+.5), a=angle+i*2.4
    return {id,x:r*Math.cos(a),y:r*Math.sin(a)}
  })
  points.sort((a,b)=>Number(b.fx!=null)-Number(a.fx!=null))
  if(points.some(p=>p.fx==null)){
    forceSimulation(points)
      .force('links',forceLink(g.edges.map(e=>({...e}))).id(d=>(d as {id:string}).id).distance(220))
      .force('charge',forceManyBody().strength(-850))
      .force('x',forceX(0).strength(.07)).force('y',forceY(0).strength(.1))
      .force('space',forceCollide(102).iterations(3)).stop().tick(150)
  }
  return separate(points)
}

export function resetLayout(g:Graph){
  const fresh=layout(g,true)
  g.positions={}
  for(const [id,p] of Object.entries(fresh))g.positions[id]=[p.x,p.y]
}