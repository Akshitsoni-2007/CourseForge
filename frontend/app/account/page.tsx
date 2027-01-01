'use client'
import {client} from '../Access'
import {useState,useEffect,useRef} from 'react'
import {Button} from '../components/ui/button'
import {Input} from '../components/ui/input'

export default function Account(){
  const {data}: {data:{user:{email:string;name:string};session:{id:string}}|null}=client.useSession()
  const [sessions,list]=useState<{id:string;token:string;createdAt:Date;userAgent?:string|null}[]>([])
  async function refresh(){
    const result=await client.listSessions()
    if(result.error)note('Could not load active sessions.')
    else list(result.data||[])
  }
  useEffect(()=>{void refresh()},[])
  const [message,note]=useState('')
  if(!data)return <p>Loading account…</p>
  return <div className="settingsBox">
    <h1>Account</h1>
    <p>{data.user.email}</p>
    <form onSubmit={async e=>{
      e.preventDefault()
      const name=String(new FormData(e.currentTarget).get('name')).trim()
      if(!name)return
      const result=await client.updateUser({name})
      note(result.error?'Could not update name.':'Name saved.')
    }}>
      <Input aria-label="Display name" name="name" defaultValue={data.user.name} maxLength={80} required/>
      <Button>Save</Button>
    </form>
    <p role="status">{message}</p>
    <h2>Active sessions</h2>
    {sessions.map(s=><div key={s.id} className="sessionRow">
      <div><strong>{s.id===data.session.id?'This session':'Other session'}</strong>
        <small>{new Date(s.createdAt).toLocaleString()} · {s.userAgent?.match(/Edg|Firefox|Chrome|Safari/)?.[0]||'Browser'}</small>
      </div>
      {s.id!==data.session.id&&<button onClick={async()=>{
        const r=await client.revokeSession({token:s.token})
        if(r.error)note('Unable to revoke session.')
        await refresh()
      }}>Revoke</button>}
    </div>)}
    {sessions.length>1&&<button onClick={async()=>{
      const r=await client.revokeOtherSessions()
      if(r.error)note('Unable to revoke sessions.')
      await refresh()
    }}>Sign out other sessions</button>}
    <Button onClick={async()=>{
      const r=await client.signOut()
      if(r.error)note('Sign out failed. Try again.')
      else location.replace('/')
    }}>Sign out</Button>
    <DeleteAccount email={data.user.email}/>
  </div>
}

function DeleteAccount({email}:{email:string}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [verified,verify]=useState(false)
  const [word,type]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,warn]=useState('')
  useEffect(()=>{
    const state=new URLSearchParams(location.search).get('deletion')
    if(!state)return
    history.replaceState(null,'','/account')
    verify(state==='verified')
    if(state!=='verified')warn(state==='mismatch'?'Choose the Google account linked to '+email+'.':'Google verification was cancelled or failed. Please try again.')
    dialog.current?.showModal()
  },[])
  async function proceed(){
    if(busy||(verified&&word!=='DELETE'))return
    setBusy(true)
    warn('')
    try{
      const response=await fetch(verified?'/api/account':'/api/account/verify',{
        method:verified?'DELETE':'POST',headers:{'Content-Type':'application/json','X-CourseForge':'1'},
        body:JSON.stringify(verified?{confirmation:word}:{})
      })
      if(!response.ok){
        if(response.status===403){verify(false);type('');warn('Please verify with Google again.');return}
        if(response.status===409){warn('This older library must be moved to a private workspace before deletion. Nothing was removed.');return}
        warn('Could not complete the request. Refresh your account and try again.')
        return
      }
      const result=await response.json()
      if(!verified){location.assign(result.url);return}
      if(result.deleted){
        try{sessionStorage.clear()}catch{}
        location.replace('/')
      }
    }catch{warn('Connection interrupted. Refresh to check your account status.')}
    finally{setBusy(false)}
  }
  return <section className="dangerArea">
    <h2>Danger zone</h2>
    <p>Permanently delete your CourseForge account and all your learning data.</p>
    <Button variant="destructive" onClick={()=>dialog.current?.showModal()}>Delete account</Button>
    <dialog className="deleteDialog" ref={dialog} aria-labelledby="erase-title"
      onCancel={e=>{if(busy)e.preventDefault()}}
      onClose={()=>{verify(false);type('');warn('')}}>
      <h2 id="erase-title">Delete your CourseForge account?</h2>
      <p><strong>{email}</strong></p>
      <p>This permanently removes your courses, roadmaps, exercises, notes, progress and saved AI keys. You’ll be signed out on every device. Your Google account stays intact.</p>
      {verified?<label>Type <strong>DELETE</strong> to confirm. This cannot be undone.
        <Input autoComplete="off" value={word} onChange={e=>type(e.target.value)}/>
      </label>:<p>Verify with the same Google account first. You’ll confirm deletion when you return.</p>}
      {error&&<p role="alert">{error}</p>}
      <div>
        <Button variant="outline" disabled={busy} onClick={()=>dialog.current?.close()}>Cancel</Button>
        <Button variant={verified?'destructive':'default'} disabled={busy||(verified&&word!=='DELETE')} onClick={proceed}>
          {busy?'Please wait…':verified?'Permanently delete account':'Verify with Google'}
        </Button>
      </div>
    </dialog>
  </section>
}
