import {betterAuth} from "better-auth"
import {APIError} from "better-auth/api"
import {trusted} from './email-policy'
import {jwt} from "better-auth/plugins"
import {Pool} from "pg"

const env=process.env
export const origin=env.BETTER_AUTH_URL || 'http://127.0.0.1:3000'
const local=['localhost','127.0.0.1'].includes(new URL(origin).hostname)
export const localOnly=local
if(!local&&!origin.startsWith('https://'))throw Error('Public authentication requires HTTPS')
export const google=!!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET)
if(env.VERCEL==='1'){
  for(const name of ['AUTH_DATABASE_URL','BETTER_AUTH_SECRET','BETTER_AUTH_URL','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','INTERNAL_API_URL','CF_PROXY_SECRET']){
    if(!env[name])throw Error('Missing frontend deployment variable: '+name)
  }
  if(local||!env.INTERNAL_API_URL!.startsWith('https://')||env.CF_PROXY_SECRET!.length<32||env.BETTER_AUTH_SECRET!.length<32)
    throw Error('Configure HTTPS origins and strong server-side secrets.')
}
export const pool=new Pool({connectionString:env.AUTH_DATABASE_URL,max:5})

export const auth=betterAuth({
  database:pool,baseURL:origin,secret:env.BETTER_AUTH_SECRET,
  advanced:{ipAddress:{ipAddressHeaders:env.CF_TRUSTED_IP_HEADER?[env.CF_TRUSTED_IP_HEADER]:[]}},
  databaseHooks:{
    user:{create:{before:async user=>{
      if(!trusted(user.email))throw new APIError('BAD_REQUEST',{message:'Use an email address from a supported provider.'})
      if(!user.emailVerified)throw new APIError('FORBIDDEN',{message:'Use a verified Google account.'})
    }}},
    session:{create:{before:async session=>{
      const {rows}=await pool.query('SELECT email FROM public."user" WHERE id=$1',[session.userId])
      if(!rows[0]||!trusted(rows[0].email))throw new APIError('FORBIDDEN',{message:'Unsupported email provider.'})
    }}}
  },
  disabledPaths:['/sign-up/email','/request-password-reset','/reset-password','/reset-password/:token','/forget-password','/send-verification-email','/verify-email','/change-email'],
  emailAndPassword:{enabled:true,disableSignUp:true,requireEmailVerification:true,minPasswordLength:10},
  socialProviders:google?{google:{clientId:env.GOOGLE_CLIENT_ID!,clientSecret:env.GOOGLE_CLIENT_SECRET!}}:{},
  session:{expiresIn:60*60*24*7,updateAge:86400},
  rateLimit:{enabled:true,window:60,max:100,storage:'database',customRules:{
    '/sign-in/email':{window:60,max:8}}},
  plugins:[jwt({jwt:{issuer:origin,audience:'courseforge-api',expirationTime:'2m',
    definePayload:({user,session})=>({sub:user.id,sid:session.id,verified:user.emailVerified})}})]
})