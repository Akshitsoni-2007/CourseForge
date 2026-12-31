import { useState, type ReactNode } from 'react'
import { Map, Sparkles, Pencil, Check, ChevronDown } from 'lucide-react'

import type {Module,Plan} from './types'

function readView(key:string){
  try{return sessionStorage.getItem(key)}catch{return null}
}
function writeView(key:string,value:string){
  try{sessionStorage.setItem(key,value)}catch{}
}
type Batch = {
  modules:Module[]
  cached:boolean
  usage:{prompt_tokens:number|null; completion_tokens:number|null; total_tokens:number|null}|null
}
type Props = {
  id:number; saved:Plan|null; ai_ready:boolean; provider:string; disabled:boolean
  lessons:{title:string;complete:boolean}[]
  children:ReactNode[]
  request:<T>(path:string, method:string, data:object)=>Promise<T>
  onSave:()=>Promise<void>
  pending:number|null
  hasExercises:boolean
  checkpoint:(end:number,ready:boolean)=>ReactNode
  editing:(value:boolean)=>void
}

const fields = {title:180,description:900,objectives:1200,milestone:600}
const keys = Object.keys(fields) as (keyof typeof fields)[]

export default function Roadmap({id,saved,ai_ready,provider,disabled,lessons,children,request,onSave,editing,pending,checkpoint,hasExercises}:Props) {
  const [draft,setDraft] = useState<Module[]|null>(null)
  const [message,setMessage] = useState('')
  const [usage,setUsage] = useState('')
  const [work,setWork] = useState('')
  const viewKey='courseforge:'+id+':'+(saved?.revision??0)
  const [flat,setFlat] = useState(()=>readView(viewKey)==='flat')
  function showList(value:boolean){
    setFlat(value)
    writeView(viewKey,value?'flat':'modules')
  }
  const path = '/'+id+'/roadmap'
  const modules = draft ?? saved?.modules
  const blocked = disabled || !!work

  function edit(value:Module[]|null) {
    setDraft(value)
    editing(!!value)
    setMessage('')
    showList(false)
  }

  async function generate(regenerate=false) {
    const consent = () => confirm((regenerate ? 'Regenerate all modules, ignoring cached drafts?' :
      'Some lessons need a new AI draft.') +
      ' Send the course title, lesson titles and selected excerpts to '+provider+'? This uses your API quota.')
    if(regenerate && !consent()) return
    let approved = regenerate
    setMessage('')
    setUsage('')
    editing(true)
    const result:Module[] = []
    let cached = 0, requests = 0, total = 0, missing = 0
    try {
      let offset = 0
      while(offset < lessons.length) {
        setWork('Grouping lessons · '+offset+' / '+lessons.length)
        let batch = await request<Batch>(path+'/draft','POST',{offset,cache_only:!approved,regenerate})
        if(!approved && !batch.cached) {
          if(!ai_ready) throw Error('No matching draft for these lessons. Open AI settings to connect a provider.')
          if(!consent()) { editing(false); return }
          approved = true
          batch = await request<Batch>(path+'/draft','POST',{offset})
        }
        const next = batch.modules.at(-1)?.end
        if(!next || next<=offset || next>lessons.length) throw Error('Invalid lesson range.')
        if(batch.cached) cached++
        else {
          requests++
          if(typeof batch.usage?.total_tokens==='number') total += batch.usage.total_tokens
          else missing++
        }
        setUsage('Successful batches · '+cached+' cached · '+requests+' from '+provider+' · '+
          total.toLocaleString()+' reported tokens'+(missing?' (incomplete usage data)':''))
        result.push(...batch.modules)
        offset = next
      }
      edit(result)
    } catch(e) {
      editing(false)
      setMessage(e instanceof Error ? e.message : 'Generation failed.')
    } finally { setWork('') }
  }

  async function save() {
    if(hasExercises && !confirm('Saving resets exercises and their completion for modules whose text or lesson range changed. Lesson progress stays. Continue?')) return
    setWork('Saving roadmap…')
    try {
      await request<Plan>(path,'PUT',{revision:saved?.revision??0, modules:draft})
      await onSave()
      edit(null)
    } catch(e) { setMessage(e instanceof Error ? e.message : 'Save failed.') }
    finally { setWork('') }
  }

  function change(i:number, patch:Partial<Module>) {
    if(draft) setDraft(draft.map((m,j)=>i===j?{...m,...patch}:m))
  }

  return <>
    <div className="planner">
      <div className="actions">
        <h2><Map size={21}/> {draft?'Review draft':'Course roadmap'}</h2>
        {draft ? <>
          <button disabled={blocked} onClick={()=>{if(confirm('Discard unsaved roadmap changes?')) edit(null)}}>Discard</button>
          <button className="primary" disabled={blocked||draft.some(m=>keys.some(k=>!m[k].trim()))} onClick={save}><Check size={16}/>Save roadmap</button>
        </>:<>
          {saved && <button disabled={blocked} onClick={()=>showList(!flat)}>{flat?'Modules':'All lessons'}</button>}
          {saved && <button disabled={blocked} onClick={()=>edit(saved.modules)}><Pencil size={15}/>Edit</button>}
          <button className="primary" disabled={blocked} onClick={()=>generate()}><Sparkles size={16}/>AI draft</button>
          {ai_ready && <button disabled={blocked} onClick={()=>generate(true)}>Regenerate</button>}
        </>}
      </div>
      {work && <p role="status">{work}</p>}
      {usage && <small className="hint" role="status">{usage}</small>}
      {message && <p role="alert">{message}</p>}
      <small>{draft?'Check the suggested topics and fill every field. Every module ends with a required exercise. Saving replaces the previous roadmap.':
        'AI draft reuses matching results. Regenerate requests a fresh draft from '+provider+'. Your saved roadmap changes only when you save.'}</small>
      {!ai_ready && !draft && <small className="hint">To generate new drafts, connect a key in AI settings.</small>}
    </div>
    {!modules ? <><h2>Lessons</h2>{children}</> : modules.map((m,i)=>{
      const start = i ? modules[i-1].end : 0
      const count = lessons.slice(start,m.end).filter(l=>l.complete).length
      const next = modules[i+1]
      const range = 'Lessons '+(start+1)+'–'+m.end
      if(draft) return <fieldset key={i} disabled={blocked}>
        <legend>Module {i+1} · {range}</legend>
        <div className="actions">
          {next && <label>End lesson <select value={m.end} onChange={e=>change(i,{end:Number(e.target.value)})}>
            {lessons.slice(start,next.end-1).map((l,j)=><option key={j} value={start+j+1}>{start+j+1}. {l.title}</option>)}
          </select></label>}
          {m.end-start>1 && <button onClick={()=>{
            const end = Math.floor((start+m.end)/2)
            setDraft([...draft.slice(0,i),{...m,end},{...m,title:lessons[end].title.slice(0,180),description:'',objectives:'',milestone:''},...draft.slice(i+1)])
          }}>Split</button>}
          {next && <button onClick={()=>{
            if(confirm('Keep this module’s text and move the next module’s lessons into it?'))
              setDraft([...draft.slice(0,i),{...m,end:next.end},...draft.slice(i+2)])
          }}>Merge next</button>}
        </div>
        <details><summary>Review lesson titles</summary><ol start={start+1}>{lessons.slice(start,m.end).map((l,j)=><li key={j}>{l.title}</li>)}</ol></details>
        {keys.map(k=><label key={k}>{k}<textarea rows={k==='title'?1:2} required maxLength={fields[k]} value={m[k]} onChange={e=>change(i,{[k]:e.target.value})}/></label>)}
      </fieldset>
      const locked = pending!==null && start>=pending
      const block = <>{children.slice(start,m.end)}{!locked && checkpoint(m.end, count===m.end-start)}</>
      if(flat) return <div id={'module-'+start} key={i}><h2>{m.title}</h2>{block}</div>
      const key=viewKey+':'+start
      return <details open={readView(key)==='open'} onToggle={e=>writeView(key,e.currentTarget.open?'open':'closed')} id={'module-'+start} className={'module'+(locked?' lockedModule':'')} key={i}>
        <summary><b>{String(i+1).padStart(2,'0')}</b><span>{m.title}<small>{range} · {count} / {m.end-start} lessons · {locked?'Locked':pending===m.end?'Checkpoint pending':'Checkpoint complete'}</small></span><ChevronDown size={18}/></summary>
        <p>{m.description}</p><strong>Learning objectives</strong>
        <p className="objectives">{m.objectives}</p>
        <div className="milestone"><strong>Milestone</strong> · {m.milestone}</div>
        {block}
      </details>
    })}
  </>
}