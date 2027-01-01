import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {google as provider,verifyGoogleIdToken} from 'better-auth/social-providers'
import {NextRequest,NextResponse} from 'next/server'
import {auth,google,origin,pool} from './auth'

const redirectURI=origin+'/api/auth/callback/google'
const secure=origin.startsWith('https:')
const challenge='cf_delete_challenge'
const cookie={httpOnly:true,secure,sameSite:'lax' as const,path:'/api/auth/callback/google',maxAge:300}
const random=()=>randomBytes(32).toString('base64url')
const hash=(value:string)=>createHash('sha256').update(value).digest('hex')
const googleClient=()=>provider({clientId:process.env.GOOGLE_CLIENT_ID!,clientSecret:process.env.GOOGLE_CLIENT_SECRET!,
  prompt:'select_account',includeGrantedScopes:false,disableDefaultScope:true,scope:['openid','email']})

// This flow never creates a user or changes the logged-in account.
export async function beginCheck(request:NextRequest){
  if(request.headers.get('origin')!==origin||request.headers.get('x-courseforge')!=='1')
    return new Response(null,{status:403})
  const current=await auth.api.getSession({headers:request.headers})
  if(!current?.user.emailVerified||!google)return new Response(null,{status:403})
  const codeVerifier=random()
  const nonce=random()
  const state='delete.'+hash([current.session.id,codeVerifier,nonce].join(':'))
  const url=await googleClient().createAuthorizationURL({state,codeVerifier,redirectURI,
    additionalParams:{max_age:'0'}})
  // The Google adapter filters reserved parameters out of additionalParams.
  url.searchParams.set('nonce',nonce)
  const response=NextResponse.json({url:url.href},{headers:{'Cache-Control':'no-store'}})
  response.cookies.set(challenge,codeVerifier+'.'+nonce,cookie)
  response.cookies.set('cf_delete_proof','',{...cookie,path:'/api/account',maxAge:0})
  return response
}

export async function finishCheck(request:NextRequest){
  const back=(result:string)=>{
    const response=NextResponse.redirect(origin+'/account?deletion='+result,303)
    response.headers.set('Cache-Control','no-store')
    response.headers.set('Referrer-Policy','no-referrer')
    response.cookies.set(challenge,'',{...cookie,maxAge:0})
    return response
  }
  try{
    const current=await auth.api.getSession({headers:request.headers})
    const [codeVerifier,nonce]=(request.cookies.get(challenge)?.value||'').split('.')
    const params=request.nextUrl.searchParams
    const code=params.get('code')
    if(!google||!current?.user.emailVerified||!code||!codeVerifier||!nonce||
       params.get('state')!=='delete.'+hash([current.session.id,codeVerifier,nonce].join(':')))return back('failed')
    const tokens=await googleClient().validateAuthorizationCode({code,codeVerifier,redirectURI})
    if(!tokens.idToken)return back('failed')
    const claims=await verifyGoogleIdToken({token:tokens.idToken,audience:process.env.GOOGLE_CLIENT_ID!,nonce})
    if(!claims?.sub||claims.email_verified!==true)return back('failed')
    const proof=random()
    const result=await pool.query(`INSERT INTO public.verification
      (id,identifier,value,"expiresAt","createdAt","updatedAt")
      SELECT $1,$2,$3,timezone('UTC',now())+interval '5 minutes',timezone('UTC',now()),timezone('UTC',now())
      FROM public.account WHERE "userId"=$4 AND "providerId"='google' AND "accountId"=$5 LIMIT 1`,
      [randomUUID(),'cf-delete:'+current.user.id,hash(current.session.id+':'+proof),current.user.id,claims.sub])
    if(result.rowCount!==1)return back('mismatch')
    const response=back('verified')
    response.cookies.set('cf_delete_proof',proof,{...cookie,sameSite:'strict',path:'/api/account'})
    return response
  }catch{return back('failed')}
}