'use client'
import { useState, useRef } from 'react'
import { ExternalLink, CheckCircle2, KeyRound } from 'lucide-react'
import { names, settings, links } from './services/api'
import type { Provider } from './types'
import { useAI } from './components/Shell'
import {Button} from './components/ui/button'
import {Input} from './components/ui/input'
import './settings.css'

export default function AISettings(){
  const {config,changed,settingsError,refreshSettings}=useAI()
  const input=useRef<HTMLInputElement>(null)
  const [selection,choose]=useState<Provider|null>(null)
  const choice=selection??config?.active??'groq'
  const [busy,setBusy]=useState(false)
  const [error,warn]=useState('')
  const [note,notify]=useState('')
  const [typed,setTyped]=useState(false)
  const saved=config?.configured.includes(choice)
  const verified=config?.verified.includes(choice)
  const active=saved && config?.active===choice
  function clear(){
    if(input.current) input.current.value=''
    setTyped(false)
    warn('')
    notify('')
  }
  async function run(action:'save'|'remove'|'test'){
    if(action==='remove' && !confirm('Remove the '+names[choice]+' key from this browser session?')) return
    const key=input.current?.value.trim()||''
    clear()
    setBusy(true)
    try {
      const path='/'+choice
      if(action==='save'){
        const next=await settings(path,'PUT',key)
        changed(next)
        notify(names[choice]+' is active for this session.')
      } else if(action==='remove'){
        const next=await settings(path,'DELETE')
        changed(next)
        notify('Key removed.'+(next.configured.length?' Active provider is '+names[next.active]+'.':''))
      } else {
        const next=await settings(path+'/test','POST')
        changed(next)
        notify('Connection verified'+(next.usage?.total_tokens?' · '+next.usage.total_tokens+' tokens':''))
      }
    } catch(e) {
      warn(e instanceof Error?e.message:'Please try again.')
      try { changed(await settings()) } catch {}
    } finally {setBusy(false)}
  }
  return <div className="settingsBox">
      <h1>AI settings</h1>
      {settingsError && <div role="alert">{settingsError}<button onClick={refreshSettings}>Retry</button></div>}
      <p>Choose a provider for roadmaps, exercises and topic suggestions. Only the active provider receives generation requests.</p>
      <div className="providers">
        {(['groq','nvidia'] as const).map(p=><button key={p} aria-pressed={p===choice} disabled={busy}
          onClick={()=>{clear();choose(p)}}>
          <strong>{names[p]} {config?.active===p&&config.configured.includes(p)?'· Active':''}</strong>
          <small>{p==='groq'?'GPT-OSS 120B':'Nemotron 3.5 Lightning 30B'}</small>
        </button>)}
      </div>
      <div className="line"><label htmlFor="providerKey">{saved?'Replace key':'API key'}</label>
        <a href={links[choice]} target="_blank" rel="noreferrer">Get a key <ExternalLink size={13}/></a></div>
      <Input ref={input} id="providerKey" type="password" autoComplete="off" spellCheck={false} maxLength={512}
        placeholder={saved?'Key saved for this session':'Paste your '+names[choice]+' key'} disabled={busy}
        onChange={e=>{setTyped(!!e.target.value.trim());warn('');notify('')}}/>
      <div className="line">
        <span>{verified?'Verified':saved?'Saved · unverified':'No key saved'}</span>
        {saved && <button className="danger" disabled={busy} onClick={()=>run('remove')}>Remove key</button>}
      </div>
      <div className="actions">
        <Button disabled={busy||(!typed&&(!saved||active))} onClick={()=>run('save')}>
          <KeyRound size={15}/>{typed||!saved?'Save & use':'Use '+names[choice]}</Button>
        <Button variant="outline" disabled={busy||!saved||typed} onClick={()=>run('test')}>Test connection</Button>
      </div>
      {busy&&<p role="status">Working…</p>}
      {note&&<p role="status"><CheckCircle2 size={15}/> {note}</p>}
      {error&&<div role="alert">{error}</div>}
      <small>Keys stay in server memory for up to 8 hours or until the backend restarts. Connection tests make a small API request using your quota.</small>
    </div>
}