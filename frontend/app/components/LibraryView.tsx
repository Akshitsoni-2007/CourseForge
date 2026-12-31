'use client'
import {useState} from 'react'
import Link from 'next/link'
import {useRouter} from 'next/navigation'
import {Plus,Library,Trash2,Search,BookOpen,LayoutGrid,Rows3} from 'lucide-react'
import {Button} from './ui/button'
import {Dialog,DialogTrigger,DialogContent,DialogTitle,DialogHeader,DialogDescription} from './ui/dialog'
import {Input} from './ui/input'
import {Progress} from './ui/progress'
import {useResource} from '../hooks/useCourses'
import {send,time,confirmRemoval} from '../services/api'
import type {Course,Summary} from '../types'
import Notice from './Notice'

const tabs = ['All','In progress','Planned','Paused','Completed']

export default function LibraryView({filterName}:{filterName:string}){
  const router=useRouter()
  const tab=tabs.includes(filterName)?filterName:'All'
  const {data:courses,set:list,error,retry}=useResource<Summary[]>('')
  const [grid,showGrid]=useState(false)
  const [open,setOpen]=useState(false)
  const [url,input]=useState('')
  const [query,search]=useState('')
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
  const visible=courses.filter(c=>(tab==='All'||c.status===tab)&&(c.title+' '+c.channel).toLowerCase().includes(query.trim().toLowerCase()))
  return <div className="catalog">
    <div className="libraryTitle flex flex-wrap items-center justify-between gap-4">
      <h1>My courses</h1>
      <Dialog open={open} onOpenChange={v=>{if(!busy){warn('');setOpen(v)}}}>
        <DialogTrigger asChild><Button><Plus size={17}/>Import playlist</Button></DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import a playlist</DialogTitle>
            <DialogDescription>Paste a public YouTube playlist link to add its lessons in order.</DialogDescription>
          </DialogHeader>
          <form onSubmit={e=>{
            e.preventDefault()
            void run(async()=>{
              const created=await send<Course>('groq','','POST',{url})
              setOpen(false);input('');router.push('/courses/'+created.id)
            })
          }}>
            <Input required autoFocus maxLength={2048} aria-label="YouTube playlist URL" placeholder="https://www.youtube.com/playlist?list=…" value={url} onChange={e=>input(e.target.value)}/>
            {failure&&<p role="alert">{failure}</p>}
            <Button type="submit" disabled={busy||!url.trim()}>{busy?'Importing…':'Import course'}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
    {!open&&failure&&<div role="alert">{failure}<button onClick={()=>warn('')}>Dismiss</button></div>}
    <div className="catalogTools flex items-center justify-between gap-4">
      <div className="tabs">{tabs.map(t=><button key={t} aria-pressed={t===tab} onClick={()=>filter(t)}>
        {t} <small>{courses.filter(c=>t==='All'||c.status===t).length}</small>
      </button>)}</div>
      <div className="flex items-center gap-1">
        <label className="courseSearch"><Search size={15}/><Input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Search library" aria-label="Search courses"/></label>
        <Button variant="ghost" size="icon" aria-label="List view" aria-pressed={!grid} onClick={()=>showGrid(false)}><Rows3/></Button>
        <Button variant="ghost" size="icon" aria-label="Grid view" aria-pressed={grid} onClick={()=>showGrid(true)}><LayoutGrid/></Button>
      </div>
    </div>
    <section className={grid?'shelves':'catalogList'} aria-label="Courses">
      {visible.map(c=>{
        const percent=Math.round(100*(c.done+c.passed)/Math.max(1,c.total+c.checkpoints))
        return <div className="tile" key={c.id}>
          <Link className="card" href={'/courses/'+c.id}>
            <div className="cover">{c.thumbnail?<img src={c.thumbnail} alt=""/>:<BookOpen size={32}/>}</div>
            <div className="catalogInfo">
              <small>{c.channel}</small>
              <h2>{c.title}</h2>
              <span>{c.total} lessons · {time(c.seconds)}{c.checkpoints>0?' · '+c.checkpoints+' exercises':''}</span>
            </div>
            <div className="completion">
              <div className="flex items-center justify-between gap-2"><span>{c.status}</span><strong>{percent}%</strong></div>
              <Progress aria-label="Course progress" value={percent}/>
              <small>{c.done} of {c.total} lessons{c.checkpoints?' · '+c.passed+'/'+c.checkpoints+' exercises':''}</small>
            </div>
          </Link>
          <Button variant="ghost" size="icon" className="danger trash" aria-label={'Delete '+c.title} title="Delete course" disabled={busy} onClick={()=>remove(c)}><Trash2 size={16}/></Button>
        </div>
      })}
    </section>
    {!visible.length&&<aside><Library size={30}/><h2>{courses.length?'No matching courses':'Your library is empty'}</h2>
      {courses.length?<Button variant="outline" onClick={()=>{search('');filter('All')}}>Clear filters</Button>:<Button onClick={()=>setOpen(true)}>Add your first course</Button>}
    </aside>}
  </div>
}