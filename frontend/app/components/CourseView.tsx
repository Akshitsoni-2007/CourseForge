'use client'
import {memo,useState} from 'react'
import {useRouter} from 'next/navigation'
import Link from 'next/link'
import {ArrowLeft, ExternalLink, Lock, Trash2} from 'lucide-react'
import Roadmap from '../Roadmap'
import Checkpoint from '../Checkpoint'
import {useAI} from './Shell'
import {useCourse} from '../hooks/useCourses'
import {confirmRemoval,send,time,names} from '../services/api'
import type {Lesson,Detail} from '../types'
import Notice from './Notice'

type RowProps={
  id:number; lesson:Lesson; index:number; locked:boolean; pending:boolean
  toggle:(lesson:number,value:boolean)=>void
}
const LessonRow=memo(function LessonRow({id,lesson:l,index,locked,pending,toggle}:RowProps){
  if(locked) return <div className="lesson lockedLesson"><Lock size={15}/><span>{index+1}. {l.title}</span><small>Locked</small></div>
  return <div className="lesson" id={'lesson-'+l.id}>
    <input aria-label={'Complete '+l.title} aria-busy={pending} type="checkbox" disabled={pending} checked={l.complete}
      onChange={e=>toggle(l.id,e.target.checked)}/>
    <Link className={l.complete?'done':''} prefetch={false} href={'/courses/'+id+'/learn/'+l.id}>{index+1}. {l.title}</Link>
    <small>{time(l.duration)}</small>
    <a className="external" target="_blank" rel="noreferrer" aria-label={'Watch '+l.title+' on YouTube'} href={'https://www.youtube.com/watch?v='+l.video_id}><ExternalLink size={15}/></a>
  </div>
})

type Props={id:number;lessonId?:number;exerciseId?:number}
export default function CourseView({id,lessonId,exerciseId}:Props){
  const router=useRouter()
  const {config}=useAI()
  const provider=config?.active??'groq'
  const ready=!!config?.configured.includes(provider)
  const {course,set:open,error,retry,pending,failure,dismiss,toggle}=useCourse(id)
  const [editing,setEditing]=useState(false)
  const [message,warn]=useState('')
  const [busy,loading]=useState(false)
  function api<T>(path:string,method='GET',data?:object){return send<T>(provider,path,method,data)}
  async function run(work:()=>Promise<void>){
    warn('')
    loading(true)
    try {await work()} catch(e){warn(e instanceof Error?e.message:'Please try again.')}
    finally {loading(false)}
  }
  const base='/courses/'+id
  const blocked=busy||pending.size>0
  async function reload(){ open(await api<Detail>('/'+id)) }
  async function exercise(end:number,complete:boolean) {
    if(!course?.roadmap) throw Error('Save your roadmap first.')
    loading(true)
    try {
      const result=await api<{usage?:{total_tokens?:number}}>('/'+id+'/exercises/'+end,
        complete?'PATCH':'POST',{revision:course.roadmap.revision})
      await reload()
      if(complete){
        if(exerciseId) router.push(course.lessons[end]?base+'/learn/'+course.lessons[end].id:base)
        else requestAnimationFrame(()=>{
          const next=document.getElementById('module-'+end)
          if(next instanceof HTMLDetailsElement) next.open=true
          ;(next??document.getElementById('course-title'))?.scrollIntoView({behavior:'smooth',block:'start'})
        })
      }
      return result.usage?.total_tokens??null
    }finally{loading(false)}
  }
  if(!course) return <Notice error={error} retry={retry}/>
  const done=course.lessons.filter(l=>l.complete).length
  const passed=course.exercises.filter(e=>e.complete).length
  const modules=course.roadmap?.modules??[]
  const checkpoints=modules.length
  const locked=(i:number)=>course.pending!==null && i>=course.pending
  const lesson=(l:Lesson,i:number)=><LessonRow key={l.id} id={id} lesson={l} index={i} locked={locked(i)}
    pending={pending.has(l.id)||busy} toggle={toggle}/>
  const checkpoint=(end:number,finished:boolean)=><div key={course.roadmap?.revision+'-'+end}>
    <Checkpoint end={end} ready={finished} available={ready} provider={names[provider]} disabled={blocked}
      item={course.exercises.find(e=>e.end===end)} action={complete=>exercise(end,complete)}/>
    {!exerciseId&&<Link prefetch={false} className="backLink" href={base+'/exercise/'+end}>Open exercise →</Link>}
  </div>
  const notice=(failure||message)&&<div role="alert" className="toast">
    {failure?'Progress was not saved. '+failure.message:message}
    {failure&&<button disabled={blocked} onClick={()=>toggle(failure.id,failure.value)}>Retry</button>}
    <button onClick={()=>{dismiss();warn('')}}>Dismiss</button>
  </div>
  const back=<Link className="backLink" href={base}><ArrowLeft size={16}/>{course.title}</Link>
  if(lessonId!==undefined){
    const i=course.lessons.findIndex(l=>l.id===lessonId)
    if(i<0) return <Notice error="Lesson not found."/>
    if(locked(i)) return <>{back}<aside>Complete the previous exercise to unlock this lesson.</aside></>
    const l=course.lessons[i],next=course.lessons[i+1],prev=course.lessons[i-1]
    const exerciseNext=modules.some(m=>m.end===i+1)
    return <>{back}{notice}
      <h1>{l.title}</h1><p>Lesson {i+1} of {course.lessons.length} · {time(l.duration)}</p>
      <div className="report">
        <a className="primary" target="_blank" rel="noreferrer" href={'https://www.youtube.com/watch?v='+l.video_id}>Watch on YouTube <ExternalLink size={16}/></a>
        <label className="lesson"><input type="checkbox" checked={l.complete} disabled={pending.has(l.id)} onChange={e=>toggle(l.id,e.target.checked)}/>Lesson complete</label>
        <div className="line">
          {prev&&<Link href={base+'/learn/'+prev.id}>← Previous lesson</Link>}
          {exerciseNext?<Link href={base+'/exercise/'+(i+1)}>Exercise →</Link>:next?<Link href={base+'/learn/'+next.id}>Next lesson →</Link>:<Link href={base}>Back to course</Link>}
        </div>
      </div>
    </>
  }
  if(exerciseId!==undefined){
    const i=modules.findIndex(m=>m.end===exerciseId)
    if(i<0) return <Notice error="This exercise is no longer on the roadmap."/>
    const start=modules[i-1]?.end??0
    if(locked(start)) return <>{back}<aside>Complete the previous exercise to continue.</aside></>
    return <>{back}<h1>{modules[i].title}</h1>
      {checkpoint(exerciseId,course.lessons.slice(start,exerciseId).every(l=>l.complete))}
    </>
  }
  return <>
    {notice}
    <div className="line"><Link className="backLink" href="/courses"><ArrowLeft size={17}/> My courses</Link>
      <button className="danger" disabled={blocked||editing} onClick={()=>{
        if(confirmRemoval(course)) void run(async()=>{await api('/'+id,'DELETE');router.replace('/courses')})
      }}><Trash2 size={16}/>Delete course</button>
    </div>
    <h1 id="course-title">{course.title}</h1>
    <div className="line">{course.channel} · {done} of {course.lessons.length} lessons {checkpoints>0 && <>· {passed} / {checkpoints} exercises</>}
      {course.status==='Completed'?<b>Completed</b>:<select aria-label="Course status" disabled={blocked||editing} value={course.status} onChange={e=>{
        const status=e.target.value
        void run(async()=>{await api('/'+id,'PATCH',{status});open({...course,status})})
      }}>
        {!done && <option>Planned</option>}<option>In progress</option><option>Paused</option>
      </select>}
    </div>
    <div className="courseMeter flex items-center gap-4">
      <progress aria-label="Total progress" value={done+passed} max={course.lessons.length+checkpoints}/>
      <strong>{Math.round(100*(done+passed)/Math.max(course.lessons.length+checkpoints,1))}%</strong>
    </div>
    {!!course.skipped && <p>{course.skipped} unavailable video(s) skipped during import.</p>}
    <Roadmap id={id} saved={course.roadmap} ai_ready={ready} provider={names[provider]} lessons={course.lessons}
      disabled={blocked} editing={setEditing} request={api} onSave={reload}
      pending={course.pending} hasExercises={course.exercises.length>0} checkpoint={checkpoint}>
      {course.lessons.map(lesson)}
    </Roadmap>
  </>
}