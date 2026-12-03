const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const { policies, guardedSource } = require('./stage-legacy-guards')
const manifest = require('../deployment/v2.json')
const { coupleProfile } = require('../cloudfunctions/coupleApi/coupleProfile')
const [first, second] = coupleProfile.partners.map(p => p.openId)

async function invoke(source, id, event) {
  const calls = []
  const query = new Proxy({}, { get: (_,op) => (...args) => {
    calls.push([op,JSON.parse(JSON.stringify(args))])
    return ['get','add','update','remove'].includes(op) ? {result:1} : query
  } })
  const db = { serverDate:() => 1, command:{inc:n => n}, collection(name) { calls.push(['collection',name]);return query } }
  const ctx = { exports:{}, require:() => ({init(){},database:() => db,getWXContext:() => ({OPENID:id})}) }
  vm.runInNewContext(source,ctx)
  const result = await ctx.exports.main(event)
  return JSON.parse(JSON.stringify({calls,result}))
}
async function check() {
  for (const [name,[allowed]] of Object.entries(policies)) {
    const bytes = fs.readFileSync(path.resolve('output/v2-cloud-backup',name,'index.js'))
    const safe = guardedSource(name,bytes)
    const payload = { _id:'existing-row',_openid:second,value:2,credit:3,title:'title',desc:'description' }
    for (const list of allowed) for (const id of [first,second]) {
      const e = {...payload,list}
      assert.deepEqual(await invoke(safe,id,e),await invoke(bytes.toString(),id,e),name)
      assert.deepEqual((await invoke(safe,'outside',e)).calls,[])
    }
    for (const list of [...manifest.collections,{},'MarketList/RewardOrders']) {
      assert.deepEqual((await invoke(safe,first,{...payload,list})).calls,[])
    }
    console.log(name + ' passed')
  }
  const directory = path.resolve('output/v2-cloud-backup/coupleApi')
  const source = guardedSource('coupleApi',fs.readFileSync(path.join(directory,'index.js')))
  for (const trusted of [first,second,'','spoof-'+first.slice(-8)]) {
    const sdk = { init(){},getWXContext:() => ({OPENID:trusted}), database() { throw Error('unexpected I/O') } }
    const forwarded = []
    const bridge = { main:async (...args) => {
      assert.equal(args.length,1)
      forwarded.push(args[0])
      return args[0].action === 'cancelRewardOrder' ? {ok:false,error:{code:'ORDER_CLOSED'}} : {ok:true,data:{orderId:'o'}}
    } }
    const ctx = { exports:{}, require:id => id === 'wx-server-sdk' ? sdk : id === 'crypto' ? require('crypto') : id === './v2Handlers' ? bridge : require(path.join(directory,id)) }
    vm.runInNewContext(source,ctx)
    const call = action => ctx.exports.main({action,OPENID:first,payload:{openId:first,role:'me'}},{OPENID:first})
    const binding = await call('getCurrentPartner')
    assert.equal(binding.data.bound,[first,second].includes(trusted))
    assert.equal(binding.data.openId,trusted)
    if (!binding.data.bound) {
      assert.equal(binding.data.partner,null)
      for (const action of ['getTodayHub','listRewards','getPointHistory','cancelTask','completeRewardOrder','getCoupleProfile']) {
        assert.equal((await call(action)).error.code,'UNBOUND_PARTNER')
      }
    } else {
      assert.equal((await call('getCoupleProfile')).ok,true)
      for (const action of ['createRewardOrder','createRewardOrder','acceptRewardOrder','completeRewardOrder','cancelRewardOrder']) {
        const result = await ctx.exports.main({action,payload:{orderId:'o'}})
        assert.equal(result.ok, action !== 'cancelRewardOrder')
        if (!result.ok) assert.equal(result.error.code,'ORDER_CLOSED')
        assert.equal(forwarded.at(-1).payload.orderId,'o')
      }
      assert.match(forwarded[0].payload.requestId,/^[0-9a-f]{32}$/)
      assert.notEqual(forwarded[0].payload.requestId,forwarded[1].payload.requestId)
    }
  }
  console.log('coupleApi passed')
}
check().catch(e => { console.error(e);process.exitCode = 1 })
