import { useState } from 'react'
import { ArrowRight, CheckCircle2, Lightbulb, PencilLine } from 'lucide-react'
import ExerciseText from './ExerciseText'
import './checkpoint.css'

import type {Exercise} from './types'

type Props = {
  item?:Exercise; end:number; ready:boolean; disabled:boolean; available:boolean; provider:string
  action:(complete:boolean)=>Promise<number|null>
}

export default function Checkpoint({item,end,ready,disabled,available,provider,action}:Props) {
  const [show,reveal] = useState(false)
  const [loading,setLoading] = useState(false)
  const [error,warn] = useState('')
  const [tokens,report] = useState<number|null>(null)
  const content = item?.content
  async function submit(complete:boolean) {
    if(!complete && !confirm('Send this module, course title and selected lesson metadata to '+provider+'? One exercise will be saved using your API quota.')) return
    setLoading(true)
    warn('')
    try {
      const used = await action(complete)
      if(used!=null) report(used)
    } catch(e) { warn(e instanceof Error?e.message:'Please try again.') }
    finally { setLoading(false) }
  }
  return <div className="checkpoint" id={'exercise-'+end}>
    <div className="actions">
      {item?.complete?<CheckCircle2 size={19}/>:<PencilLine size={19}/>}
      <strong>{item?.complete?'Exercise completed':'Required exercise'}</strong>
      {content && <b>{content.difficulty}</b>}
    </div>
    {!content ? <>
      <p>Solve a problem based on this module to continue. You can work in your own editor or on paper.</p>
      <button disabled={!available||disabled||loading} className="primary" onClick={()=>submit(false)}>
        {loading?'Creating exercise…':'Generate exercise'}
      </button>
      {!available && <small>Connect a provider in AI settings to generate an exercise.</small>}
    </> : <>
      <small>{content.concepts.join(' · ')}</small>
      <ExerciseText label="Question" text={content.question}/>
      {content.example && <><strong>Example or expected output</strong><ExerciseText label="Example" text={content.example}/></>}
      <button aria-expanded={show} onClick={()=>reveal(!show)}><Lightbulb size={17}/>{show?'Hide Solution':'Show Solution'}</button>
      {show && <div className="answer"><strong>Solution</strong><ExerciseText label="Solution" text={content.solution}/>
        <strong>Explanation</strong><ExerciseText label="Explanation" text={content.explanation}/></div>}
      {!item.complete && <button className="primary" disabled={!ready||disabled||loading} onClick={()=>submit(true)}>
        Mark Complete &amp; Continue <ArrowRight size={17}/>
      </button>}
      <small>{!ready && !item.complete?'Finish the lessons above to continue. ':''}Completion is self-reported. Answers are not graded.</small>
    </>}
    {tokens!=null && <small>{tokens.toLocaleString()} tokens used to generate this exercise</small>}
    {error && <div role="alert">{error}</div>}
  </div>
}