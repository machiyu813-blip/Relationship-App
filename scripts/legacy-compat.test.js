const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { coupleProfile: { partners } } = require('../cloudfunctions/coupleApi/coupleProfile')
const [first, second] = partners.map(partner => partner.openId)
const functions = ['getList','getElementById','getElementByOpenId','editAvailable','editCredit','editStar','addElement','deleteElement']

function harness(name, caller) {
  const calls = []
  const query = {}
  for (const op of ['where','field','get','add','update','remove']) {
    query[op] = arg => { calls.push([op, arg]); return query }
  }
  const db = { command: { in: values => ({ in: values }) }, serverDate: () => 123,
    collection: name => { calls.push(['collection',name]); return query } }
  const cloud = { init() {}, getWXContext: () => ({ OPENID: caller }), database: () => db }
  const ctx = { exports: {}, require: id => { assert.equal(id,'wx-server-sdk'); return cloud } }
  vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/' + name + '/index.js'),'utf8'),ctx)
  return { call: ctx.exports.main, calls }
}

test('legacy endpoints reject outsiders, spoofed roles and non-legacy collections before I/O', async () => {
  for (const name of functions) {
    for (const [caller,list] of [['unknown','MissionList'],[first,'ReadReceipts'],[first,'RewardOrders'],[first,'__proto__']]) {
      const h = harness(name, caller)
      assert.equal((await h.call({ list, _id:'a', _openid:first, role:'me' })).ok,false)
      assert.equal(h.calls.length,0)
    }
  }
})

test('storage reads and modifications enforce the authenticated owner', async () => {
  for (const name of ['editAvailable','editStar','deleteElement','getElementById']) {
    const h = harness(name,first)
    await h.call({ list:'StorageList', _id:'row', _openid:second, value:false })
    assert.equal(h.calls.find(([op]) => op === 'where')[1]._openid,first)
  }
  const lookup = harness('getElementByOpenId',first)
  assert.equal((await lookup.call({list:'StorageList',_openid:second})).ok,false)
  await lookup.call({list:'UserList',_openid:second})
  assert.deepEqual(Object.keys(lookup.calls.find(([op]) => op === 'field')[1]).sort(),['_id','_openid','credit'].sort())
})

test('legacy create keeps catalog fields and cannot mint credit, inventory or purchase transitions', async () => {
  const create = harness('addElement',first)
  const payload = { list:'MarketList', _openid:second, credit:'20', title:'tea', desc:'warm', available:false, star:true, secret:true }
  await create.call(payload)
  const data = create.calls.find(([op]) => op === 'add')[1].data
  assert.equal(data._openid,first)
  assert.equal(data.credit,20)
  assert.equal(data.available,true)
  assert.equal(data.star,false)
  assert.equal(data.secret,undefined)
  for (const [name,list] of [['addElement','StorageList'],['editCredit','UserList']]) {
    assert.equal((await harness(name,first).call({ ...payload,list })).ok,false)
  }
})

test('legacy settlement trusts catalog price, replays once and rolls back inventory failure', async () => {
  for (const [list, fail] of [['MissionList',false],['MarketList',false],['MarketList',true]]) {
    const purchase = list === 'MarketList'
    const accountOwner = purchase ? first : second
    let state = { item:{ _openid:second, available:true, credit:8, title:'tea' }, account:{ _openid:accountOwner, credit:20 }, inventory:[] }
    const db = {
      command:{ inc:n => n }, serverDate:() => 123,
      collection(name) {
        assert.equal(name,'UserList')
        return { where(q) { assert.equal(q._openid,accountOwner); return this }, limit() { return this }, get:async () => ({data:[{_id:'account'}]}) }
      },
      async startTransaction() {
        const copy = structuredClone(state)
        return {
          collection(name) {
            if (name === 'StorageList') return { add({data}) { if (fail) throw Error('storage failure'); copy.inventory.push(data) } }
            assert.ok([list,'UserList'].includes(name))
            return { doc(key) { return { get:async () => ({data:copy[key]}), update({data}) {
              if (key === 'account') copy.account.credit += data.credit
              else Object.assign(copy.item,data)
            } } } }
          },
          async commit() { state = copy }, async rollback() {},
        }
      },
    }
    const ctx = { exports:{}, require:() => ({ init() {}, database:() => db, getWXContext:() => ({OPENID:first}) }) }
    vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/editAvailable/index.js'),'utf8'),ctx)
    const call = () => ctx.exports.main({list,_id:'item',value:false,credit:1000})
    if (fail) await assert.rejects(call,/storage failure/)
    else { await call(); await call() }
    assert.equal(state.item.available,fail)
    assert.equal(state.account.credit, fail ? 20 : purchase ? 12 : 28)
    assert.equal(state.inventory.length,purchase && !fail ? 1 : 0)
  }
})
