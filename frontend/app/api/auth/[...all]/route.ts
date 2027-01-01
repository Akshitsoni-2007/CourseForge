import {auth} from '../../../../lib/auth'
import {toNextJsHandler} from 'better-auth/next-js'
const handlers=toNextJsHandler(auth)
import {NextRequest} from 'next/server'
import {finishCheck} from '../../../../lib/delete-check'
const allowed=/^\/api\/auth\/(sign-in\/social|callback\/google|get-session|sign-out|update-user|list-sessions|revoke-session|revoke-other-sessions|revoke-sessions|token|jwks|error)\/?$/
export function GET(request:NextRequest){
  if(request.nextUrl.pathname==='/api/auth/callback/google'&&request.nextUrl.searchParams.get('state')?.startsWith('delete.'))
    return finishCheck(request)
  return allowed.test(request.nextUrl.pathname)?handlers.GET(request):new Response(null,{status:404})
}
export function POST(request:NextRequest){
  return allowed.test(request.nextUrl.pathname)?handlers.POST(request):new Response(null,{status:404})
}