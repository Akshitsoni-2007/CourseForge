'use client'
import {useState} from 'react'
import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {ArrowRight,Library,Link2,Trash2} from 'lucide-react'
import {useResource} from '../hooks/useCourses'
import {send,time,confirmRemoval} from '../services/api'
import type {Course,Summary} from '../types'
import Notice from './Notice'

const tabs = ['All','In progress','Planned','Paused','Completed']

export default function LibraryView({filterName}:{filterName:string}){
  const router=useRouter()
  const tab=tabs.includes(filterName)?filterName:'All'
  const {data:courses,set:list,error,retry}=useResource<Summary[]>('')
  const [url,input]=useState('')
  const [busy,loading]=useState(false)
  const [failure,warn]=useState('')
  function filter(t:string){
    router.push(t==='All'?'/courses':'/courses?status='+encodeURIComponent(t),{scroll:false})
  }
  async function run(task:()=>Promise<void>){
    loading(true)
    warn('')
    try {await task()}catch(e){warn(e instanceof Error?e.message:'Please try again.')}
    finally {loading(false)}
  }
  function remove(c:Course){
    if(confirmRemoval(c)) void run(async()=>{
      await send('groq','/'+c.id,'DELETE')
      list(old=>old?.filter(item=>item.id!==c.id)??null)
    })
  }
  if(!courses) return <Notice error={error} retry={retry}/>
  const visible=courses.filter(c=>tab==='All'||c.status===tab)
  return <>
    {failure&&<div role="alert">{failure}<button onClick={()=>warn('')}>Dismiss</button></div>}
        <h1>My courses</h1>
        <p>Turn a YouTube playlist into a course and track each lesson.</p>
        <form onSubmit={e=>{
          e.preventDefault()
          void run(async()=>{
            const created = await send<Course>('groq','','POST',{url})
            input('')
            router.push('/courses/'+created.id)
          })
        }}>
          <Link2/><input required maxLength={2048} aria-label="YouTube playlist URL" placeholder="Paste a YouTube playlist link" value={url} onChange={e=>input(e.target.value)}/>
          <button disabled={busy||!url.trim()}>{busy&&url?'Importing…':'Import playlist'} <ArrowRight size={18}/></button>
        </form>
        <div className="tabs">{tabs.map(t=><button key={t} aria-pressed={t===tab} onClick={()=>filter(t)}>{t} <small>{courses.filter(c=>t==='All'||c.status===t).length}</small></button>)}</div>
        <section>{visible.map(c=><div className="tile" key={c.id}><Link className="card" href={'/courses/'+c.id}>
          {c.thumbnail && <img src={c.thumbnail} alt=""/>}
          <article><div className="line"><b>{c.status}</b>{time(c.seconds)}</div>
          <h2>{c.title}</h2><p>{c.channel}</p>
          <progress value={c.done+c.passed} max={c.total+c.checkpoints}/>
          <div className="line">{c.done} / {c.total} lessons <strong>{Math.round(100*(c.done+c.passed)/(c.total+c.checkpoints))}%</strong></div>{c.checkpoints>0 && <small>{c.passed} / {c.checkpoints} exercises</small>}</article>
        </Link>
        <button className="danger trash" aria-label={'Delete '+c.title} title="Delete course" disabled={busy} onClick={()=>remove(c)}><Trash2 size={17}/></button>
        </div>)}</section>
        {!visible.length && !error && <aside><Library size={34}/><h2>{busy?'Loading courses…':courses.length?'No courses in this view':'Your library is empty'}</h2>
        {!busy && (courses.length?<button onClick={()=>filter('All')}>Show all courses</button>:<p>Import your first playlist above. New courses start in Planned.</p>)}</aside>}
  </>
}