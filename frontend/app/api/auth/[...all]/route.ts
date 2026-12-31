import {auth} from '../../../../lib/auth'
import {toNextJsHandler} from 'better-auth/next-js'
const handlers=toNextJsHandler(auth)
const removed=/^\/api\/auth\/(sign-up\/email|request-password-reset|reset-password|forget-password|send-verification-email|verify-email|change-email)(\/|$)/
export function GET(request:Request){return removed.test(new URL(request.url).pathname)?new Response(null,{status:404}):handlers.GET(request)}
export function POST(request:Request){return removed.test(new URL(request.url).pathname)?new Response(null,{status:404}):handlers.POST(request)}