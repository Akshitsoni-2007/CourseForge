import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import ExerciseText from '../app/ExerciseText'

const solution = (text:string)=>renderToStaticMarkup(<ExerciseText label="Solution" text={text}/>)

test('LangChain solution becomes six ordered steps with seven code spans',()=>{
  const text='**Solution**\n1. `from langchain_openai import ChatOpenAI` (or `langchain_community.llms.OpenAI`) initializes the language model. 2. `from langchain_core.prompts import ChatPromptTemplate` creates a prompt template. 3. `template = ChatPromptTemplate.from_template("Answer the question: {{question}}")` defines the prompt structure. 4. `model = ChatOpenAI(model_name="gpt-4")` instantiates the model. 5. `chain = template | model` binds the prompt and model together. 6. `result = chain.invoke({"question": open("manual.pdf").read()})` runs the chain on the file contents.'
  for(const input of [text,text.replace('1.', '1\\.').replaceAll('`','\\`')]){
    const html = solution(input)
    assert.equal(html.match(/<li>/g)?.length,6)
    assert.equal(html.match(/<code>/g)?.length,7)
    assert.doesNotMatch(html,/Solution|`/)
    assert.ok(html.includes('chain = template | model'))
  }
})

test('preserves code, decimals and indentation',()=>{
  const html=solution('1. `val = " 2. ok"` costs 1.25. 2. **Next**\n\n```python\nif True:\n    print("1. a 2. b")\n```')
  assert.equal(html.match(/<li>/g)?.length,2)
  assert.ok(html.includes('    print(') && html.includes('1. a 2. b') && html.includes('1.25'))
  assert.match(html,/<strong>Next<\/strong>/)
  assert.ok(solution('def hello():\n    return 1').includes('    return 1'))
})
test('does not render untrusted images or executable HTML',()=>{
  assert.doesNotMatch(solution('![pic](https://example.org/img)\n<script>alert(1)</script>'),/<img|<script/)
})