'use client'
import Link from 'next/link'
import {useEffect,useRef,useState} from 'react'
import {Plus,Search,Sparkles,X,Network,ArrowUpRight} from 'lucide-react'
import {useAI} from '../components/Shell'
import {settle} from '../services/api'
import MapView from './MapView'
import {resetLayout,apply,connect,create,kinds,levels,relations,remove,request,type Edge,type Graph,type Kind,type Suggestions,type Vertex} from './graph'
import './knowledge.css'

export default function Knowledge(){
  const {config}=useAI()
  const [graph,setGraph]=useState<Graph>()
  const [selected,select]=useState('')
  const [local,focus]=useState(false)
  const [query,search]=useState('')
  const [filter,filterBy]=useState('All')
  const [error,warn]=useState('')
  const [busy,setBusy]=useState('')
  const [preview,show]=useState<Suggestions>()
  const [adding,add]=useState(false)
  const [profile,openProfile]=useState(false)
  const generation=useRef(0)

  useEffect(()=>{
    function refresh(){
      const token=++generation.current
      settle().then(()=>request<Graph>()).then(g=>{
        if(generation.current===token)setGraph(old=>old&&old.revision===g.revision&&
          JSON.stringify(old.courses)===JSON.stringify(g.courses)?old:g)
      }).catch(e=>{if(generation.current===token)warn(e.message)})
    }
    refresh()
    window.addEventListener('focus',refresh)
    return ()=>{generation.current++;window.removeEventListener('focus',refresh)}
  },[])

  function pick(id:string){
    select(id);show(undefined);search('');filterBy('All');add(false);openProfile(false)
  }

  async function save(edit:(g:Graph)=>void,next?:string){
    if(busy)return
    setBusy('Saving…');warn('')
    generation.current++
    try{
      const draft=structuredClone(graph)
      edit(draft)
      const {courses,...data}=draft
      const result=await request<{revision:number}>('',data)
      generation.current++
      setGraph({...data,courses,revision:result.revision})
      if(next!==undefined)pick(next)
    }catch(e){warn(e.message)}finally{setBusy('')}
  }

  async function analyze(id:string){
    setBusy('Analyzing…');warn('')
    try{show(await request<Suggestions>('/'+id.slice(1)+'/topics',{},config?.active))}
    catch(e){warn(e.message)}finally{setBusy('')}
  }

  const notice=error&&<div role="alert">{error} <button onClick={()=>location.reload()}>Reload</button></div>
  if(!graph)return notice||<p>Loading your knowledge graph…</p>
  const all:Vertex[]=[...graph.courses,...graph.nodes]
  const byId=new Map(all.map(n=>[n.id,n]))
  const current=byId.get(selected)||all[0]
  const active=current?.id
  const links=graph.edges.filter(e=>e.source===active||e.target===active)
  const neighbors=new Set(links.flatMap(e=>[e.source,e.target]))
  const skills=graph.nodes.filter(n=>n.kind==='Skill')
  const gaps=skills.filter(n=>n.level<2&&graph.edges.some(e=>e.target===n.id&&e.relation==='requires'))
  const matches=all.filter(n=>(filter==='All'||filter===n.kind||(n.kind==='Course'&&filter===n.status))&&
    (!local||active===n.id||neighbors.has(n.id))&&n.name.toLowerCase().includes(query.trim().toLowerCase()))

  function rate(id:string,level:number){
    void save(g=>{g.nodes.find(n=>n.id===id)!.level=level})
  }
  function rating(id:string,level:number){
    return <select aria-label={'Proficiency for '+byId.get(id)?.name} value={level} onChange={e=>rate(id,+e.target.value)}>
      {levels.map((name,i)=><option key={name} value={i}>{name}</option>)}
    </select>
  }

  return <div className="kg">
    <div className="kgRow kgHeading"><div><h1>Knowledge Center</h1>
      <p>{all.length} nodes · {graph.edges.length} connections · {skills.length} skills</p></div>
      <div className="kgRow"><small role="status">{busy}</small>
        <button aria-pressed={profile} disabled={!!busy} onClick={()=>{openProfile(!profile);add(false)}}>Skill profile</button>
        <button className="kgPrimary" disabled={!!busy} onClick={()=>{add(true);openProfile(false)}}><Plus size={16}/>Add node</button>
      </div>
    </div>
    {notice}
    <div className="kgFrame">
      <div className="kgCanvas">
        <div className="kgBar kgRow">
          <label><Search size={15}/><input type="search" placeholder="Find a node" value={query} onChange={e=>search(e.target.value)}/></label>
          <select aria-label="Filter graph" value={filter} onChange={e=>filterBy(e.target.value)}>
            {['All','Course',...kinds,'Planned','In progress','Paused','Completed'].map(k=><option key={k}>{k}</option>)}
          </select>
          <button aria-pressed={local} disabled={!active} onClick={()=>focus(!local)}><Network size={15}/>{local?'Local':'Global'}</button>
        </div>
        <div className="kgMap">
          <MapView graph={graph} visible={matches} active={active}
            pick={id=>{if(!busy)pick(id)}}/>
          {query&&<div className="kgResults">{matches.slice(0,8).map(n=><button disabled={!!busy} key={n.id} onClick={()=>pick(n.id)}>{n.name}</button>)}</div>}
        </div>
        <div className="kgLegend kgRow">{['Course',...kinds].map(k=><span key={k} className={k}><i/>{k}</span>)}
          <button disabled={!!busy||!all.length} onClick={()=>save(resetLayout)}>Reset layout</button>
        </div>
      </div>
      <fieldset className="kgPanel" disabled={!!busy} key={active+':'+adding+':'+profile}>
      {adding?<><div className="kgRow"><h2>New node</h2><button aria-label="Cancel" onClick={()=>add(false)}><X size={16}/></button></div>
        <form onSubmit={e=>{
          e.preventDefault()
          const data=new FormData(e.currentTarget)
          const node=create(String(data.get('name')).trim(),data.get('kind') as Kind)
          void save(g=>{
            g.nodes.push(node)
            if(data.has('attach'))connect(g.edges,{source:active,target:node.id,relation:'related'})
          },node.id)
        }}>
          <input required pattern=".*\S.*" name="name" placeholder="e.g. Linear regression" maxLength={100} autoFocus/>
          <select name="kind" aria-label="Node type">{kinds.map(k=><option key={k}>{k}</option>)}</select>
          {current&&<label><input type="checkbox" name="attach" defaultChecked/> Link to {current.name}</label>}
          <button>Create node</button>
        </form></>:profile?<><h2>Skill profile</h2><p>Rate what you can do independently. Finishing a course never changes your rating.</p>
          {!!gaps.length&&<><h3>Prerequisites to review</h3><p>Unrated or beginner skills marked as required.</p>
            {gaps.map(n=><button key={n.id} onClick={()=>pick(n.id)}>{n.name}</button>)}</>}
          <h3>All skills</h3>
          {!skills.length&&<p>Add a skill manually or analyze a course.</p>}
          {skills.map(n=><div className="kgRow kgRating" key={n.id}><button onClick={()=>pick(n.id)}>{n.name}</button>{rating(n.id,n.level)}</div>)}
        </>:current?<><small className={current.kind}><i/>{current.kind}</small><h2>{current.name}</h2>
          {current.kind==='Course'?<>
            <div className="kgRow"><b>{current.status}</b><Link href={'/courses/'+active.slice(1)}>Open course <ArrowUpRight size={14}/></Link></div>
            <h3>Discover topics</h3>
            <p>Analyze the course title and up to 24 module or lesson titles with {config?.active==='nvidia'?'NVIDIA':'Groq'}. Unchanged requests reuse saved results.</p>
            {!preview?<button className="kgPrimary" disabled={!config} onClick={()=>analyze(active)}><Sparkles size={15}/>Analyze course</button>:
            <><small>{preview.cached?'Cached suggestions':(preview.usage?.total_tokens??'–')+' tokens'}</small>
              {Object.entries(preview.topics).map(([k,v])=>v.length>0&&<p key={k}><strong>{k}</strong><br/>{v.join(' · ')}</p>)}
              <div className="kgRow"><button className="kgPrimary" onClick={()=>save(g=>apply(g,active,preview),active)}>Add to graph</button>
              <button onClick={()=>show(undefined)}>Dismiss</button></div></>}
          </>:<>
            {current.kind==='Skill'&&<label>Self-assessed proficiency {rating(active,current.level)}</label>}
            <details><summary>Edit node</summary>
              <form onSubmit={e=>{
                e.preventDefault()
                const name=String(new FormData(e.currentTarget).get('name')).trim()
                void save(g=>{g.nodes.find(n=>n.id===active)!.name=name})
              }}><input required maxLength={100} defaultValue={current.name} name="name"/><button>Rename</button></form>
              {graph.nodes.some(n=>n.kind===current.kind&&n.id!==active)&&<form onSubmit={e=>{
                e.preventDefault()
                const id=String(new FormData(e.currentTarget).get('target'))
                if(confirm('Move links to '+byId.get(id)?.name+' and keep its rating? The current node will be removed.'))void save(g=>remove(g,active,id),id)
              }}><select name="target" aria-label="Merge destination">{graph.nodes.filter(n=>n.kind===current.kind&&n.id!==active).map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select><button>Merge into selected</button></form>}
              <button className="kgDanger" onClick={()=>{if(confirm('Delete '+current.name+' and its connections?'))void save(g=>remove(g,active),'')}}>Delete node</button>
            </details>
          </>}
          <h3>Connections · {links.length}</h3>
          {links.map(e=>{
            const other=e.source===active?e.target:e.source
            const index=graph.edges.indexOf(e)
            return <div className="kgLink" key={index}>
              <button onClick={()=>pick(other)}>{e.source===active?'→':'←'} {byId.get(other)?.name}</button>
              <select aria-label="Relationship" value={e.relation} onChange={event=>{
                const value=event.target.value as Edge['relation']
                void save(g=>{g.edges[index].relation=value})
              }}>{relations.map(r=><option key={r}>{r}</option>)}</select>
              <button aria-label="Remove connection" onClick={()=>save(g=>{g.edges.splice(index,1)})}><X size={15}/></button>
            </div>
          })}
          {all.length>1?<form onSubmit={e=>{
            e.preventDefault()
            const data=new FormData(e.currentTarget)
            void save(g=>connect(g.edges,{source:active,target:String(data.get('target')),relation:data.get('relation') as Edge['relation']}))
          }}><select name="relation" aria-label="New relationship">{relations.map(r=><option key={r}>{r}</option>)}</select>
            <select name="target" aria-label="Connect to" required defaultValue=""><option value="" disabled>Choose a node</option>{all.filter(n=>n.id!==active).map(n=><option key={n.id} value={n.id}>{n.name} · {n.kind}</option>)}</select>
            <button>Connect</button></form>:<p>Add another node to connect it here.</p>}
        </>:<p>Choose a node to inspect its connections.</p>}
      </fieldset>
    </div>
  </div>
}