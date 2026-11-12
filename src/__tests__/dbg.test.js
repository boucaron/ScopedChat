import { describe, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../App.vue'
const streamSpy = vi.hoisted(() => vi.fn(async (_ep,_msgs,onDelta)=>{onDelta('reply')}))
vi.mock('../llm.js', () => ({ streamChat: streamSpy }))
const _s={}
Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>_s[k]??null,setItem:(k,v)=>{_s[k]=String(v)},removeItem:k=>{delete _s[k]},clear:()=>{_s={}}},configurable:true})
const flush = async()=>{await Promise.resolve();await Promise.resolve()}
const click = async (w, label) => {
  const buttons = [...w.findAll('button')]
  const node = buttons.find((b) => b.element.getAttribute('aria-label') === label)
    || buttons.find((b) => b.element.textContent.trim() === label)
  await node.trigger('click'); await flush()
}
describe('dbg',()=>{
  it('modify FIRST turn', async()=>{
    try{localStorage.clear()}catch{}
    const w = mount(App)
    await w.find('textarea[placeholder*="Message"]').setValue('first')
    await click(w,'Send'); await flush()
    await w.find('textarea[placeholder*="Message"]').setValue('second')
    await click(w,'Send'); await flush()
    await click(w,'Modify'); await flush()
    await w.find('textarea').setValue('first-EDITED')
    await click(w,'Save'); await flush()
    // dump the real rendered item order
    const rows = [...w.findAll('[style*="border-radius: 6px"]')]
    console.log('RENDERED_ROWS=', rows.map(r => JSON.stringify(r.element.textContent.trim())))
  })
})
