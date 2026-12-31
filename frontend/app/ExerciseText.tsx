import Markdown from 'react-markdown'

type Label = 'Solution' | 'Explanation' | 'Question' | 'Example'

function normalize(text:string, label:Label) {
  // The surrounding card already supplies a heading.
  const heading = new RegExp('^\\s*(?:#{1,6}\\s+)?(?:\\*\\*|__)?'+label+'[:：]?(?:\\*\\*|__)?[:：]?(?:[ \\t]*\\n|[ \\t]+(?=1\\\\?[.)]\\s)|$)','i')
  const source = text.replace(/\r\n?/g,'\n').replace(heading,'')
  let fence = ''
  let next = 1
  return source.split('\n').map(line=>{
    const block = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if(fence){
      if(block && block[1].startsWith(fence) && line.trim()===block[1]) fence=''
      return line
    }
    if(block){ fence=block[1]; next=1; return line }
    if(/^(?: {4}|\t)/.test(line)) return line
    // Only split consecutive markers outside code spans. Leave decimals and
    // numbers embedded in the examples alone.
    const clean = line.replace(/\\`([^\n`]*?)\\`/g,'`$1`')
    const first = clean.match(/^\s*(\d{1,3})\\?[.)]\s+/)
    if(first) next=Number(first[1])
    else if(!line.trim()) next=1
    return clean.replace(/(`+).*?\1|(^|[ \t]+)(\d{1,3})\\?([.)])(?=[ \t]+\S)/g,
      (whole, code, prefix, number, punctuation, index)=>{
        if(code || !first || Number(number)!==next) return whole
        next++
        return (index===0 ? prefix : '\n')+number+punctuation
      })
  }).join('\n')
}

export default function ExerciseText({text,label}:{text:string;label:Label}) {
  const value = normalize(text,label)
  // Early exercises contain plain code without Markdown fences.
  const raw = !value.includes('`') && (label==='Example' ||
    (label==='Solution' && /^(?:from [\w.]+ import |import \w|def \w+\(|class \w+[:(]|(?:const|let|var) \w+ = |#include\s*<|function \w+\(|SELECT\s+.+\s+FROM\s+)/i.test(value.trimStart())))
  return <div className="exerciseText">{raw ? <pre><code>{value}</code></pre> :
    <Markdown skipHtml components={{
      img:({alt})=><span>{alt}</span>,
      a:({children})=><span>{children}</span>
    }}>{value}</Markdown>}
  </div>
}