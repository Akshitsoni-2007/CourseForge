'use client'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { send, settle, writeProgress } from '../services/api'
import type { Detail } from '../types'

export function useResource<T>(path:string) {
  const [data,set]=useState<T|null>(null)
  const [error,warn]=useState('')
  const [version,retry]=useState(0)
  useEffect(()=>{
    const controller=new AbortController()
    warn('')
    void settle().then(()=>send<T>('groq',path,'GET',undefined,controller.signal))
      .then(value=>{if(!controller.signal.aborted)set(value)})
      .catch(e=>{if(!controller.signal.aborted)warn(e.message || 'Could not load this page.')})
    return ()=>controller.abort()
  },[path,version])
  return {data,set,error,retry:()=>retry(v=>v+1)}
}

function changed(course:Detail,updates:Map<number,boolean>):Detail {
  if(!updates.size) return course
  const lessons=course.lessons.map(l=>updates.has(l.id)?{...l,complete:updates.get(l.id)!}:l)
  const finished=course.pending===null && lessons.every(l=>l.complete)
  return {...course,lessons,status:finished?'Completed':'In progress'}
}

export function useCourse(id:number) {
  const resource=useResource<Detail>('/'+id)
  const {set,data}=resource
  const [pending,queue]=useState<Map<number,boolean>>(new Map())
  const [failure,fail]=useState<{id:number;value:boolean;message:string}|null>(null)
  const toggle=useCallback((lesson:number,value:boolean)=>{
    fail(null)
    queue(old=>new Map(old).set(lesson,value))
    writeProgress(id,async()=>{
      try {
        await send('groq','/'+id+'/lessons/'+lesson,'PATCH',{complete:value})
        set(old=>old&&changed(old,new Map([[lesson,value]])))
      } catch(e) {
        fail({id:lesson,value,message:e instanceof Error?e.message:'Connection lost.'})
      } finally {
        queue(old=>{
          const next=new Map(old)
          next.delete(lesson)
          return next
        })
      }
    })
  },[id,set])
  const course=useMemo(()=>data&&changed(data,pending),[data,pending])
  return {...resource,course,toggle,pending,failure,dismiss:()=>fail(null)}
}