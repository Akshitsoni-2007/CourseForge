import {useState,useEffect,useRef} from 'react'
import {hours,label,summarize} from './stats'

type Stats=ReturnType<typeof summarize>
export default function History({stats:s}:{stats:Stats}){
  const [range,change]=useState(30)
  const [selected,select]=useState<number>()
  const [metric,choose]=useState<'lesson'|'exercise'|'course'>('lesson')
  const scroll=useRef<HTMLDivElement>(null)
  useEffect(()=>{const el=scroll.current;if(el)el.scrollLeft=el.scrollWidth},[])
  const bins=s.periods(range)
  const detail=bins.find(b=>b.start===selected)??bins[bins.length-1]
  const total=s.totals(bins[0].start,s.today+1)
  const peak=Math.max(1,...bins.map(b=>b[metric]))
  const start=s.monday-52*7
  return <>
    <div className="insCard">
      <div className="insRow"><h2>Completion trends</h2>
        <div className="insTabs">{[7,30,365].map((n,i)=><button key={n} aria-pressed={range===n} onClick={()=>change(n)}>{['7 days','30 days','12 months'][i]}</button>)}</div>
      </div>
      <div className="insTotals">{(['lesson','exercise','course'] as const).map(k=>
        <button key={k} aria-pressed={metric===k} onClick={()=>choose(k)}><strong>{total[k]}</strong>{k}s</button>)}
        <div><strong>{hours(total.seconds)}</strong>Video length</div>
      </div>
      <small aria-live="polite">{label(detail.start,range===365)} · {detail.lesson} lessons · {detail.exercise} exercises · {detail.course} courses · {hours(detail.seconds)}</small>
      <div className="insPlot">{bins.map((b,i)=>{
        const date=label(b.start,range===365)
        const info=date+' · '+b[metric]+' '+metric+' completions'
        return <div key={b.start} title={info} aria-label={info} role="button" tabIndex={0}
          onMouseEnter={()=>select(b.start)} onFocus={()=>select(b.start)} onClick={()=>select(b.start)}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(b.start)}}}>
          <span style={{height:b[metric]?Math.max(3,b[metric]/peak*100)+'%':'2px'}} className={b[metric]?'filled':''}>{b[metric]||''}</span>
          <small>{range===30&&i%7?'':date}</small>
        </div>
      })}</div>
      <small>Based on dated completions. Video length estimates study time using available lesson durations.</small>
    </div>
    <div className="insCard">
      <div className="insRow"><h2>Learning activity</h2><strong>{s.days} day streak · {s.weeks} week streak</strong></div>
      <div className="insScroll" ref={scroll}><div className="insHeat">
        {Array.from({length:53},(_,w)=>{
          const date=start+w*7
          return <div key={date}><small>{w<52&&label(date,true)!==label(date-7,true)?label(date,true):''}</small>
            {Array.from({length:7},(_,i)=>{
              const d=date+i,n=s.heat.get(d)||0
              const text=new Date(d*86400000).toISOString().slice(0,10)+' · '+n+' lessons and exercises'
              return d>s.today?null:<i key={i} title={text} aria-label={text} data-v={Math.min(4,n)}/>
            })}
          </div>
        })}
      </div></div>
      <div className="insRow"><small>Monday to Sunday · One lesson or exercise keeps a streak going.</small>
        <small className="insKey">0 {[0,1,2,3,4].map(v=><i key={v} data-v={v}/>)} 4+</small></div>
    </div>
  </>
}