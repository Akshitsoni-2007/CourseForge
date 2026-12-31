import {useMemo} from 'react'
import {BookOpen,Layers,Code2,Lightbulb} from 'lucide-react'
import {Background,Controls,Handle,Position,ReactFlow,MarkerType,type NodeProps} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {layout,type Graph,type Vertex} from './graph'

function Dot({data,selected}:NodeProps){
  const item=data.item as Vertex
  const Icon=icons[item.kind]
  return <div className={'kgDot '+item.kind+(selected?' chosen':'')} title={item.name}>
    <Handle type="target" position={Position.Left}/>
    <i><Icon size={item.kind==='Course'?19:15} aria-hidden="true"/></i><span>{item.name}</span>
    {item.kind==='Course'&&<small>{item.status}</small>}
    <Handle type="source" position={Position.Right}/>
  </div>
}
const types={dot:Dot}
const icons={Course:BookOpen,Subject:Layers,Skill:Code2,Concept:Lightbulb}

export default function MapView({graph,visible,active,pick}:{
  graph:Graph;visible:Vertex[];active:string;pick:(id:string)=>void
}){
  // Ratings, names and status changes do not affect the simulation.
  const geometry=JSON.stringify([graph.courses.map(n=>n.id),graph.nodes.map(n=>n.id),
    graph.edges.map(e=>[e.source,e.target]),graph.positions])
  const positions=useMemo(()=>layout(graph),[geometry])
  const base=useMemo(()=>new Map([...graph.courses,...graph.nodes].map(item=>
    [item.id,{id:item.id,data:{item},type:'dot',position:positions[item.id]}])),[graph,positions])
  // Reuse both styles so selecting a node only changes its incident edges.
  const variants=useMemo(()=>graph.edges.map(e=>{
    function style(focused:boolean){
    const color=focused?'var(--accent)':'var(--sub)'
    return {...e,id:[e.source,e.relation,e.target].join(':'),type:'straight',
      style:{stroke:color,opacity:focused?.74:.28,strokeWidth:focused?2:1.4,strokeDasharray:e.relation==='requires'?'5 4':undefined},
      markerEnd:{type:MarkerType.ArrowClosed,color}}
    }
    return {normal:style(false),highlight:style(true)}
  }),[graph.edges])
  const ids=new Set(visible.map(n=>n.id))
  const edges=variants.filter(({normal:e})=>ids.has(e.source)&&ids.has(e.target))
    .map(({normal,highlight})=>normal.source===active||normal.target===active?highlight:normal)
  const nodes=visible.map(({id})=>id===active?{...base.get(id)!,selected:true}:base.get(id)!)
  if(!nodes.length)return <div className="kgEmpty">{graph.nodes.length+graph.courses.length?'No matching nodes':'Import a course or add your first topic.'}</div>
  const viewKey=nodes.map(n=>n.id+'@'+n.position.x+','+n.position.y).join('/')
  return <ReactFlow key={viewKey} nodes={nodes} edges={edges} nodeTypes={types}
    fitView fitViewOptions={{padding:.3,maxZoom:1.2}} minZoom={.03} nodesConnectable={false}
    nodesDraggable={false} deleteKeyCode={null} onNodeClick={(_,n)=>pick(n.id)}>
    <Background gap={22} color="var(--border)"/><Controls showInteractive={false}/>
  </ReactFlow>
}