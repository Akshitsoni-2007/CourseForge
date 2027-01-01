import {auth,origin} from '../../../lib/auth'
import {NextRequest} from 'next/server'

export const maxDuration=60

async function forward(request:NextRequest){
  const path=request.nextUrl.pathname
  const deleting=path==='/api/account'&&request.method==='DELETE'
  if(!deleting&&!/^\/api\/(courses|knowledge|ai)(\/[\w-]+)*$/.test(path))return new Response(null,{status:404})
  if(request.method!=='GET'&&(request.headers.get('origin')!==origin||request.headers.get('x-courseforge')!=='1'))
    return Response.json({detail:'Invalid request origin.'},{status:403})
  const session=await auth.api.getSession({headers:request.headers})
  if(!session?.user.emailVerified)return Response.json({detail:'Sign in again.'},{status:401})
  const {token}=await auth.api.getToken({headers:request.headers})
  const headers=new Headers({'Authorization':'Bearer '+token,'Content-Type':'application/json','X-CourseForge':'1'})
  headers.set('X-AI-Provider',request.headers.get('x-ai-provider')||'')
  if(deleting)headers.set('X-Delete-Proof',request.cookies.get('cf_delete_proof')?.value||'')
  if(process.env.CF_PROXY_SECRET)headers.set('X-CF-Proxy',process.env.CF_PROXY_SECRET)
  const cookie=request.cookies.get('cf_ai_session')?.value
  if(cookie&&/^[\w-]+$/.test(cookie))headers.set('cookie','cf_ai_session='+cookie)
  const api=process.env.INTERNAL_API_URL||'http://127.0.0.1:8000'
  let res:Response
  try{
    res=await fetch(api+path+request.nextUrl.search,{method:request.method,headers,
      redirect:'error',cache:'no-store',body:request.method==='GET'?undefined:await request.text(),
      signal:AbortSignal.timeout(55000)})
  }catch{
    return Response.json({detail:'CourseForge API is temporarily unavailable. Please retry.'},{status:503,headers:{'Cache-Control':'no-store'}})
  }
  const out=new Headers({'Content-Type':'application/json','Cache-Control':'private, no-store'})
  if(deleting&&res.ok){
    const {authCookies}=await auth.$context
    for(const [name,path] of [[authCookies.sessionToken.name,'/'],['cf_ai_session','/api'],['cf_delete_proof','/api/account']])
      out.append('Set-Cookie',name+'=; Max-Age=0; Path='+path+'; HttpOnly; SameSite=Lax'+(origin.startsWith('https:')?'; Secure':''))
  }
  for(const value of res.headers.getSetCookie())out.append('Set-Cookie',value+(origin.startsWith('https:')?'; Secure':''))
  return new Response(res.body,{status:res.status,headers:out})
}
export {forward as GET,forward as POST,forward as PUT,forward as PATCH,forward as DELETE}