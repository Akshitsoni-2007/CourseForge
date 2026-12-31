import type {Summary} from '../types'
import type {Edge,Topic} from '../knowledge/graph'

export type Row=Summary & {step:string;position:number|null;checkpoint:number|null;milestone:string|null}
type Event={at:number;course_id:number;kind:'lesson'|'exercise'|'course';seconds:number}
export type Report={events:Event[];courses:Row[];seconds:number;goal:number|null;nodes:Topic[];edges:Edge[]}
export const hours=(s:number)=>s>0&&s<360?'<0.1 h':(s/3600).toFixed(1)+' h'
const day=86400000
// Local calendar dates encoded as consecutive integers, even across clock changes.
function serial(d:Date){return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/day}
export function label(n:number,month=false){
  return new Date(n*day).toLocaleDateString('en-GB',{timeZone:'UTC',month:'short',day:month?undefined:'numeric'})
}
function streak(set:Set<number>,end:number){
  let n=set.has(end)?end:end-1
  const start=n
  while(set.has(n))n--
  return start-n
}
export function summarize(events:Event[],now=new Date()){
  const today=serial(now)
  const monday=today-(now.getDay()+6)%7
  const days=new Set<number>(),weeks=new Set<number>()
  const heat=new Map<number,number>()
  const rows=events.map(e=>({...e,date:serial(new Date(e.at*1000))}))
  for(const e of rows){
    if(e.kind==='course')continue
    days.add(e.date)
    weeks.add(Math.floor((e.date-monday)/7))
    heat.set(e.date,(heat.get(e.date)||0)+1)
  }
  function totals(start:number,end:number){
    const count={lesson:0,exercise:0,course:0,seconds:0}
    for(const e of rows)if(e.date>=start&&e.date<end){
      count[e.kind]++
      count.seconds+=e.seconds
    }
    return count
  }
  function periods(range:number){
    const month=(offset:number)=>serial(new Date(now.getFullYear(),now.getMonth()+offset,1))
    const boundaries=range===365?Array.from({length:13},(_,i)=>month(i-11)):
      Array.from({length:range+1},(_,i)=>today+1-range+i)
    return boundaries.slice(0,-1).map((start,i)=>({start,...totals(start,boundaries[i+1])}))
  }
  const week=totals(monday,today+1)
  return {today,monday,heat,periods,totals,weekly:week.lesson+week.exercise,
    days:streak(days,today),weeks:streak(weeks,0)}
}

export function recommendations(data:Report){
  const skills=data.nodes.filter(n=>n.kind==='Skill')
  const sources=(id:string,relation:string)=>data.edges.filter(e=>e.target===id&&e.relation===relation).map(e=>e.source)
  const gaps=skills.filter(n=>n.level<2&&sources(n.id,'requires').length)
  const suggested=data.courses.filter(c=>['Paused','Planned'].includes(c.status)).map(c=>{
    const covers=gaps.filter(n=>sources(n.id,'covers').includes('c'+c.id))
    const needs=gaps.filter(n=>sources(n.id,'requires').includes('c'+c.id))
    return {c,covers,needs}
  }).filter(x=>x.covers.length&&!x.needs.length).sort((a,b)=>b.covers.length-a.covers.length)
  return {skills,gaps,suggested}
}