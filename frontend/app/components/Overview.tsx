'use client'
import Link from 'next/link'
import {useState} from 'react'
import {ArrowUpRight,BookOpen,GraduationCap,Network,Target,Clock3} from 'lucide-react'
import {useResource} from '../hooks/useCourses'
import {send} from '../services/api'
import {levels} from '../knowledge/graph'
import {hours,recommendations,summarize,type Report,type Row} from './stats'
import History from './History'
import {Button} from './ui/button'
import {Progress} from './ui/progress'
import {Separator} from './ui/separator'
import CountUp from './ui/CountUp'
import Notice from './Notice'
import './insights.css'

function Goal({value,count,onSave}:{value:number|null;count:number;onSave:(n:number)=>void}){
  const [editing,edit]=useState(false)
  const [busy,wait]=useState(false)
  const [error,warn]=useState('')
  return <div className="insCard insGoal">
    <div className="insRow"><h2><Target size={18}/> Weekly goal</h2>
      <Button variant="ghost" onClick={()=>edit(!editing)} disabled={busy}>{editing?'Cancel':value?'Edit':'Set goal'}</Button></div>
    <strong><CountUp to={count} duration={0.48} mode="count"/>{value?' / '+value:''}</strong>
    <p>Lessons and exercises since Monday</p>
    {value&&<><Progress aria-label="Weekly goal progress" value={Math.min(100,100*count/value)}/><small>{count>=value?'Goal reached':(value-count)+' more to reach your goal'}</small></>}
    {editing&&<form onSubmit={async e=>{
      e.preventDefault()
      const target=Number(new FormData(e.currentTarget).get('target'))
      wait(true);warn('')
      try{await send('','/insights/goal','PUT',{target});onSave(target);edit(false)}
      catch(e){warn(e.message)}finally{wait(false)}
    }}><input name="target" aria-label="Weekly target" type="number" required min={1} max={999} defaultValue={value??''} autoFocus/><button disabled={busy}>Save</button></form>}
    {error&&<p role="alert">{error}</p>}
  </div>
}

function Courses({rows,resume=false}:{rows:Row[];resume?:boolean}){
  return <div className={'insCard'+(resume?' resumePanel':'')}><div className="insRow"><h2>{resume?'Continue learning':'Course progress'}</h2>
    <Link href="/courses">All courses <ArrowUpRight size={15}/></Link></div>
    {rows.map((c,index)=>{
      const done=c.done+c.passed,total=c.total+c.checkpoints
      const next=c.step.startsWith('exercise')?'Exercise '+c.checkpoint:c.position?'Lesson '+c.position:'Open'
      return <div key={c.id} className={'insCourse'+(resume&&index===0?' leadCourse':'')}>
        {resume&&index===0&&c.thumbnail&&<Link className="featureCover" href={'/courses/'+c.id}><img src={c.thumbnail} alt={c.title}/></Link>}
        <small>{c.channel} · {c.status}</small>
        <div className="insRow"><Link href={'/courses/'+c.id}>{c.title}</Link>
          {resume&&<Link className="insResume" href={'/courses/'+c.id+'/'+c.step}>{next} →</Link>}</div>
        <Progress aria-label="Course completion" value={done*100/(total||1)}/>
        <div className="insRow"><small>{c.done}/{c.total} lessons · {c.passed}/{c.checkpoints} exercises</small>
          <strong>{Math.round(done*100/(total||1))}%</strong></div>
      </div>
    })}
    {!rows.length&&<div className="leadCourse"><h2>Choose your next course</h2><p>Open your library to start a playlist or resume a paused course.</p><Link className="insResume" href="/courses">Open library →</Link></div>}
  </div>
}

export default function Overview({analytics=false}:{analytics?:boolean}){
  const {data,set,error,retry}=useResource<Report>('/insights')
  if(!data)return <Notice error={error} retry={retry}/>
  const {courses,events}=data
  const stats=summarize(events)
  const {skills,gaps,suggested}=recommendations(data)
  const recent=[...new Set(events.map(e=>e.course_id))]
  const active=courses.filter(c=>c.status==='In progress').sort((a,b)=>
    (recent.indexOf(a.id)+1||Infinity)-(recent.indexOf(b.id)+1||Infinity))
  const checkpoints=active.filter(c=>c.checkpoint)
  const completed=courses.filter(c=>c.status==='Completed')
  const sum=(key:'done'|'passed'|'total'|'checkpoints')=>courses.reduce((n,c)=>n+c[key],0)
  const metrics=[
    {label:'Lessons',value:sum('done')+' / '+sum('total'),icon:BookOpen},
    {label:'Exercises',value:sum('passed')+' / '+sum('checkpoints'),icon:Target},
    {label:'Courses finished',value:completed.length+' / '+courses.length,icon:GraduationCap},
    {label:'Completed video length',value:hours(data.seconds),icon:Clock3}
  ]
  return <div className="ins">
    <div className="insRow"><h1>{analytics?'Learning analytics':'Dashboard'}</h1>
      <Link href={analytics?'/dashboard':'/analytics'}>{analytics?'Dashboard':'View analytics'} <ArrowUpRight size={16}/></Link></div>
    <div className="insMetrics">{metrics.map(m=><div key={m.label}><small><m.icon size={16}/>{m.label}</small><strong>{m.value}</strong></div>)}</div>
    {analytics&&<><small>Lifetime totals include earlier work. Charts and goals count completions recorded since tracking began. Undoing work removes its entry.</small>
      <History stats={stats}/></>}
    <Separator className="rule"/><div className="insGrid">
      <div>
        <Courses rows={analytics?courses:active} resume={!analytics}/>
        {!analytics&&checkpoints.length>0&&<div className="insCard"><h2>Upcoming checkpoints</h2>
          {checkpoints.map(c=><div className="insCourse" key={c.id}>
            <Link href={'/courses/'+c.id+(c.step.startsWith('exercise')?'/'+c.step:'')}>{c.title}</Link>
            <p>{c.milestone}</p><small>{c.step.startsWith('exercise')?'Exercise ready':'Exercise after lesson '+c.checkpoint}</small>
          </div>)}
        </div>}
        {!analytics&&!!completed.length&&<div className="insCard"><h2>Completed courses</h2>
          {completed.map(c=><Link className="insItem" key={c.id} href={'/courses/'+c.id}>{c.title}</Link>)}</div>}
      </div>
      <div>
        <Goal count={stats.weekly} value={data.goal} onSave={goal=>set({...data,goal})}/>
        <div className="insCard"><div className="insRow"><h2><Network size={18}/> Skills · {skills.length}</h2>
          <Link href="/knowledge">Knowledge Center ↗</Link></div>
          <p>Self-assessed proficiency</p>
          {levels.map((level,i)=>{
            const n=skills.filter(s=>s.level===i).length
            return <div className="insLevel" key={level}><span>{level}</span><progress max={skills.length||1} value={n}/>{n}</div>
          })}
          <h3>Prerequisites to review</h3>
          <p>{gaps.length?gaps.map(g=>g.name).join(' · '):'No required skills marked beginner or unrated.'}</p>
          <h3>Suggested next courses</h3>
          {suggested.slice(0,4).map(({c,covers})=><div key={c.id}><Link href={'/courses/'+c.id}>{c.title}</Link><p>Covers {covers.map(n=>n.name).join(', ')}</p></div>)}
          {!suggested.length&&<p>Link skills to planned courses in the Knowledge Center to see matches.</p>}
        </div>
      </div>
    </div>
  </div>
}