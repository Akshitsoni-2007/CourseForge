import type { Config, Course } from '../types'

export async function send<T>(provider:string, path='', method='GET', data?:object,signal?:AbortSignal):Promise<T> {
  const response = await fetch('/api/courses'+path, {
    method, signal, keepalive:method==='PATCH', cache:'no-store', headers:{'Content-Type':'application/json','X-CourseForge':'1','X-AI-Provider':provider}, body:JSON.stringify(data)
  })
  const value = await response.json().catch(()=>null)
  if (!response.ok || (value===null && response.status!==204)) throw Error(typeof value?.detail === 'string' ? value.detail : 'CourseForge could not complete the request. Check the backend and retry.')
  return value
}

export function time(seconds:number|null) {
  if (!seconds) return '—'
  const minutes = Math.ceil(seconds/60)
  return minutes < 60 ? minutes+' min' : Math.floor(minutes/60)+'h '+minutes%60+'m'
}


export const names = {groq:'Groq', nvidia:'NVIDIA NIM'}
export const links = {groq:'https://console.groq.com/keys', nvidia:'https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b'}

export async function settings(path='',method='GET',key?:string):Promise<Config> {
  const response = await fetch('/api/ai'+path,{
    method, cache:'no-store', headers:{'Content-Type':'application/json','X-CourseForge':'1'},
    body:method==='PUT'?JSON.stringify({key}):undefined
  })
  const value=await response.json().catch(()=>null)
  if(!response.ok||!value?.models) throw Error(typeof value?.detail==='string'?value.detail:'Could not reach AI settings.')
  return value
}


export function confirmRemoval(c:Course) {
  return confirm('Delete “'+c.title+'” from CourseForge? All lessons, exercises, progress and the roadmap will be permanently removed. The YouTube playlist stays untouched.')
}

// A navigation to another course screen must see the writes already in flight.
const writes = new Map<number, Promise<void>>()
export function writeProgress(id:number, save:()=>Promise<void>){
  const previous = writes.get(id)
  const task = previous ? previous.then(save) : save()
  writes.set(id,task)
  void task.then(()=>{if(writes.get(id)===task) writes.delete(id)})
}
export async function settle(){
  while(writes.size) await Promise.all(writes.values())
}