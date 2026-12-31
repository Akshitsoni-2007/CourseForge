'use client'
import {client,PasswordField} from '../Access'
import {useState,useEffect} from 'react'
import {Button} from '../components/ui/button'
import {Input} from '../components/ui/input'

export default function Account(){
  const {data}: {data:{user:{email:string;name:string};session:{id:string}}|null}=client.useSession()
  const [sessions,list]=useState<{id:string;token:string;createdAt:Date;userAgent?:string|null}[]>([])
  const [busy,setBusy]=useState(false)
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
    <h2>Password</h2>
    <form className="changeSecret" onSubmit={async e=>{
      e.preventDefault()
      const form=e.currentTarget, fields=new FormData(form)
      const currentPassword=String(fields.get('current')),newPassword=String(fields.get('next'))
      if(currentPassword===newPassword){note('Choose a different password.');return}
      setBusy(true)
      try{
        const r=await client.changePassword({currentPassword,newPassword,revokeOtherSessions:true})
        if(r.error){note(r.error.message||'Could not change password.');return}
        form.reset()
        note('Password changed. Other sessions were signed out.')
        await refresh()
      }finally{setBusy(false)}
    }}>
      <PasswordField login name="current" label="Current password"/>
      <PasswordField login={false} name="next" label="New password"/>
      <small>Use at least 10 characters. Changing your password signs out other sessions.</small>
      <Button disabled={busy}>Change password</Button>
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
  </div>
}