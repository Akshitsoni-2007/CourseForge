export type Course = { id:number; title:string; thumbnail:string; channel:string; status:string; skipped:number }
export type Summary = Course & { total:number; done:number; seconds:number; passed:number; checkpoints:number }
export type Detail = Course & { roadmap:Plan|null; exercises:Exercise[]; pending:number|null; ai_ready:boolean; lessons:{id:number; title:string; duration:number|null; complete:boolean; video_id:string}[] }

export type Module = { title:string; description:string; objectives:string; milestone:string; end:number }
export type Plan = {revision:number; modules:Module[]}

export type Exercise = {
  end:number; complete:boolean
  content:{question:string;difficulty:string;concepts:string[];example:string;solution:string;explanation:string}
}


export type Provider = 'groq'|'nvidia'
export type Config = {
  active: Provider
  configured: Provider[]
  verified: Provider[]
  models: Record<Provider,string>
  usage?: {total_tokens?:number}
}

export type Lesson = Detail["lessons"][number]