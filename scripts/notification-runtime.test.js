const test = require('node:test')
const assert = require('node:assert/strict')
const { createHandler } = require('../cloudfunctions/information')
const partners = require('../cloudfunctions/information/partners')
const key = 'a'.repeat(40)
const now = Date.now()
function fixture(configured = true) {
  const rows = new Map()
  const events = [{ _id:'evt', sourceId:'order1', action:'created', type:'order', actorRole:'ta', createdAt:now }]
  rows.set('RewardOrders/order1', {status:'created', requesterRole:'ta'})
  let sends = 0, chain = Promise.resolve()
  const db = {
    command:{gte:v=>v,lte:v=>v,gt:v=>v,or:v=>v},
    collection(name) { return {
      where(q){this.q=q;return this}, orderBy(){return this}, skip(n){this.offset=n;return this}, limit(){return this},
      async get(){return {data:name==='ActivityEvents' ? events : [...rows].filter(([k,v])=>k.startsWith(name+'/')&&v.status===this.q.status&&(v.nextAttemptAt??v.updatedAt)<=Date.now()).map(([k,v])=>({...v,_id:k.split('/')[1]}))}},
      doc(id){const k=name+'/'+id;return {
        async get(){
          if (!rows.has(k)) throw Object.assign(new Error(),{errMsg:'document.get:fail document with _id '+id+' does not exist'})
          return {data:rows.get(k)}
        },
        async set({data}){rows.set(k,data)}
      }}
    }},
    runTransaction(fn){const result=chain.then(()=>fn(db));chain=result.catch(()=>{});return result}
  }
  let openId = ''
  const cloud={database:()=>db,getWXContext:()=>({OPENID:openId}), openapi:{subscribeMessage:{send:async()=>{sends++;throw Error('timeout')}}}}
  const env={COUPLE_NOTIFICATION_DISPATCH_KEY:key,COUPLE_NOTIFICATIONS_ENABLED:'true',COUPLE_NOTIFICATIONS_ENABLED_AT:new Date(now-1000).toISOString(),COUPLE_NOTIFICATION_TEMPLATES:configured?JSON.stringify({created:{templateId:'abc',fields:{thing1:'product'}}}):'{}'}
  rows.set('ActivityEvents/evt',events[0])
  return {cloud,events,env,call:createHandler(cloud,env), sends:()=>sends,login:()=>{openId=partners[0].openId},rows}
}
test('bound identity and internal dispatch are independent', async()=>{
 const f=fixture(false)
 assert.equal((await f.call({action:'getSettings',payload:{role:'me'}})).ok,false)
 f.login()
 assert.equal((await f.call({action:'getSettings'})).data.enabled,false)
 assert.equal((await f.call({action:'dispatch',payload:{system:true}})).ok,false)
})
test('timer drains quiet and retry jobs without further order mutations',async t=>{
 const f=fixture()
 const hour=new Date(now+8*3600000).getUTCHours()
 f.rows.set('NotificationSettings/me',{quietEnabled:true,quietStart:hour,quietEnd:(hour+1)%24})
 const sweep=require('../cloudfunctions/notificationSweep').sweep
 f.cloud.callFunction=async({data})=>({result:await f.call(data)})
 let attempts=0
 f.cloud.openapi.subscribeMessage.send=async()=>({errCode:++attempts===1?43108:0})
 const tick=()=>sweep(f.cloud,f.env)
 assert.equal((await tick()).ok,true)
 f.events.length=0
 t.mock.method(Date,'now',()=>now+3600000)
 await tick()
 assert.equal(attempts,1)
 Date.now.mock.mockImplementation(()=>now+3700000)
 await tick()
 assert.equal(attempts,2)
 f.login()
 assert.equal((await tick()).ok,false)
})
test('concurrent dispatch and replay send once after ambiguous response',async()=>{
 const f=fixture()
 const invoke=()=>f.call({action:'dispatch',payload:{key}})
 for(const res of await Promise.all([invoke(),invoke()])) assert.equal(res.ok,true)
 await invoke()
 assert.equal(f.sends(),1)
 assert.equal([...f.rows].find(([k])=>k.startsWith('NotificationJobs/'))[1].status,'unknown')
})
