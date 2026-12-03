const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { coupleProfile } = require('../cloudfunctions/coupleApi/coupleProfile')
const { getMenuPhoto } = require('../miniprogram/services/menuPhotography')
const catalog = { ok:true, data:{ rewards:coupleProfile.rewards, categories:coupleProfile.rewardCategories, deliveryWindows:coupleProfile.deliveryWindows, preferences:{}, orders:[] } }
const identity = id => ({ ok:true, data:{ bound:true, openId:id, partner:{role:'ta',name:'鸭鸭'} } })
const flush = async () => { for(let i=0;i<10;i++) await Promise.resolve() }

function harness(id='person-a') {
  const app={globalData:{currentOpenId:id,isBoundPartner:!!id,currentPartner:id?{role:'ta'}:null}}
  const calls=[], pending=[]
  const api={}
  for(const name of ['listRewards','getTodayHub','listFavoriteOrders','getLastRewardOrder','getNotificationSettings']) {
    api[name]=()=>new Promise((resolve,reject)=>{calls.push(name);pending.push({name,resolve,reject})})
  }
  api.callCoupleApi=action=>new Promise((resolve,reject)=>{assert.equal(action,'getCurrentPartner');calls.push('identity');pending.push({name:'identity',resolve,reject})})
  api.createRewardOrder=async()=>{calls.push('createRewardOrder');return {ok:true}}
  const worldUi={exports:{}}
  vm.runInNewContext(fs.readFileSync('miniprogram/services/worldUi.js','utf8'), {module:worldUi,getApp:()=>app,require:()=>api})
  let page
  vm.runInNewContext(fs.readFileSync('miniprogram/pages/Rewards/index.js','utf8'), {
    Page:value=>{page=value},getApp:()=>app,clearInterval(){},
    wx:{showToast(){},pageScrollTo(){}},
    require(name){
      if(name.endsWith('/coupleApi'))return api
      if(name.endsWith('/worldUi'))return worldUi.exports
      if(name.endsWith('/menuPhotography'))return {getMenuPhoto}
      if(name.endsWith('/worldApi'))return {newRequestId:()=> 'test-order'}
      if(name.endsWith('/notifications'))return {getNotificationSettings:api.getNotificationSettings}
      if(name.endsWith('/coupleDataStore'))return {coupleDataStore:{invalidate(){}}}
      return {}
    },
  })
  page.setData=update=>Object.assign(page.data,update)
  return {page,app,calls,pending,
    async resolve(name,result){const i=pending.findIndex(x=>x.name===name);assert.notEqual(i,-1,'pending '+name);pending.splice(i,1)[0].resolve(result);await flush()},
    async reject(name,error=Error('offline')){const i=pending.findIndex(x=>x.name===name);assert.notEqual(i,-1,'pending '+name);pending.splice(i,1)[0].reject(error);await flush()},
  }
}

async function showCatalog(h,id='person-a') {
  h.page.onShow()
  await h.resolve('identity',identity(id))
  await h.resolve('listRewards',catalog)
}

test('the authenticated menu renders before slow favorites, last order, or reminder settings',async()=>{
  const h=harness()
  await showCatalog(h)
  assert.equal(h.page.data.loading,false)
  assert.equal(h.page.data.filteredRewards.length,9)
  assert.equal(h.calls.includes('getTodayHub'),false,'a full hub is unnecessary for menu identity')
  assert.ok(h.pending.some(x=>x.name==='listFavoriteOrders'))
  assert.ok(h.pending.some(x=>x.name==='getLastRewardOrder'))
  assert.ok(h.pending.some(x=>x.name==='getNotificationSettings'))
})

test('an auxiliary failure stays local and retries only that section',async()=>{
  const h=harness();await showCatalog(h)
  await h.reject('listFavoriteOrders')
  await h.resolve('getLastRewardOrder',{ok:true,data:{order:{rewardKey:'drink-milk-tea',rewardName:'奶茶'}}})
  assert.equal(h.page.data.loading,false)
  assert.equal(h.page.data.loadError,false)
  assert.match(h.page.data.favoritesError,/重试/)
  assert.equal(h.page.data.lastOrder.rewardName,'奶茶')
  const before=h.calls.length
  h.page.retryMenuExtra({currentTarget:{dataset:{kind:'favorites'}}})
  assert.deepEqual(h.calls.slice(before),['listFavoriteOrders'])
  await h.resolve('listFavoriteOrders',{ok:true,data:{items:[]}})
  assert.equal(h.page.data.favoritesError,'')
})

test('same-identity return retains the catalog while private sections refresh behind authorization',async()=>{
  const h=harness();await showCatalog(h)
  await h.resolve('listFavoriteOrders',{ok:true,data:{items:[{rewardKey:'drink-milk-tea',rewardName:'奶茶',preferences:{store:'private'}}]}})
  h.page.onHide()
  assert.equal(h.page.data.favorites.length,0)
  h.page.onShow()
  assert.equal(h.page.data.loading,false)
  assert.equal(h.page.data.filteredRewards.length,9)
  assert.equal(h.page.data.favorites.length,0)
  await h.resolve('identity',identity('person-a'))
  await h.reject('listRewards')
  assert.equal(h.page.data.loadError,false)
  assert.equal(h.page.data.filteredRewards.length,9)
  assert.match(h.page.data.menuRefreshError,/重试/)
})

test('changed or unknown identity clears the catalog immediately and cannot reveal the former private sections',async()=>{
  const h=harness();await showCatalog(h)
  h.page.onHide()
  Object.assign(h.app.globalData,{currentOpenId:'person-b',currentPartner:{role:'me'},isBoundPartner:true})
  h.page.onShow()
  assert.equal(h.page.data.loading,true)
  assert.equal(h.page.data.rewards.length,0)
  await h.resolve('listRewards',catalog)
  assert.equal(h.page.data.filteredRewards.length,0,'catalog response alone cannot bypass identity')
  await h.resolve('identity',{ok:true,data:{bound:false,openId:'unknown'}})
  assert.equal(h.page.data.loadError,true)
  assert.equal(h.page.data.currentPartner,null)
  assert.equal(h.page.data.filteredRewards.length,0)
})

test('late auxiliary responses cannot repopulate a hidden or different-identity menu',async()=>{
  const h=harness();await showCatalog(h)
  h.page.onHide()
  await h.resolve('listFavoriteOrders',{ok:true,data:{items:[{rewardKey:'drink-milk-tea',preferences:{store:'old private'}}]}})
  await h.resolve('getLastRewardOrder',{ok:true,data:{order:{rewardKey:'drink-milk-tea'}}})
  await h.resolve('getNotificationSettings',{enabled:true})
  assert.equal(h.page.data.favorites.length,0)
  assert.equal(h.page.data.lastOrder,null)
  assert.equal(h.page.notificationConfig,null)
})

test('an identity change after authorization but before the catalog arrives rejects that catalog',async()=>{
  const h=harness();h.page.onShow()
  await h.resolve('identity',identity('person-a'))
  Object.assign(h.app.globalData,{currentOpenId:'person-b',currentPartner:{role:'me'},isBoundPartner:true})
  await h.resolve('listRewards',catalog)
  assert.equal(h.page.data.rewards.length,0)
  assert.equal(h.page.data.currentPartner,null)
  assert.equal(h.page.data.loadError,true)
  assert.equal(h.calls.includes('listFavoriteOrders'),false)
})

test('a refresh after an order mutation reads new pending orders without hiding the catalog',async()=>{
  const h=harness();await showCatalog(h)
  const refresh=h.page.loadRewards()
  assert.equal(h.page.data.loading,false)
  await h.resolve('identity',identity('person-a'))
  await h.resolve('listRewards',{...catalog,data:{...catalog.data,orders:[{_id:'new-order',status:'pending',orderKind:'care'}]}})
  await refresh
  assert.equal(h.page.data.pendingOrders[0]._id,'new-order')
  assert.equal(h.page.data.activePendingCount,1)
  assert.equal(h.page.data.loadError,false)
})

test('a catalog failure arriving before identity denial cannot preserve the old menu',async()=>{
  const h=harness();await showCatalog(h);h.page.onHide();h.page.onShow()
  await h.reject('listRewards')
  await h.resolve('identity',{ok:true,data:{bound:false,openId:'unknown'}})
  assert.equal(h.page.data.loadError,true)
  assert.equal(h.page.data.filteredRewards.length,0)
  assert.equal(h.page.data.currentPartner,null)
})

test('an identity response from a hidden menu cannot overwrite the current app identity',async()=>{
  const h=harness();h.page.onShow();h.page.onHide()
  Object.assign(h.app.globalData,{currentOpenId:'person-b',currentPartner:{role:'me'},isBoundPartner:true})
  await h.resolve('identity',identity('person-a'))
  await h.resolve('listRewards',catalog)
  assert.equal(h.app.globalData.currentOpenId,'person-b')
  assert.equal(h.page.data.rewards.length,0)
})

test('a pending or failed reminder configuration cannot silently discard an opted-in order reminder',async()=>{
  const h=harness();await showCatalog(h)
  assert.equal(h.page.data.notificationReady,false)
  h.page.toggleOrderNotification({detail:{value:['status']}})
  assert.equal(h.page.data.notifyOrder,false)
  await h.reject('getNotificationSettings')
  assert.equal(h.page.data.notificationReady,false)
  h.page.data.orderingReward={key:'drink-milk-tea'}
  h.page.data.notifyOrder=true
  await h.page.submitOrder()
  assert.equal(h.calls.includes('createRewardOrder'),false)
  h.page.toggleOrderNotification({detail:{value:[]}})
  assert.equal(h.page.data.notifyOrder,false,'a prior opt-in can still be withdrawn while configuration is unavailable')
  h.page.retryMenuExtra({currentTarget:{dataset:{kind:'notifications'}}})
  await h.resolve('getNotificationSettings',{enabled:true,templates:{status:{templateId:'configured'}}})
  assert.equal(h.page.data.notificationReady,true)
  const wxml=fs.readFileSync('miniprogram/pages/Rewards/index.wxml','utf8')
  assert.ok(wxml.includes('disabled="{{!notificationReady && !notifyOrder}}"'))
})

test('an auxiliary authorization denial clears shared identity as well as private menu data',async()=>{
  const h=harness();await showCatalog(h)
  await h.resolve('listFavoriteOrders',{ok:false,error:{code:'UNBOUND_PARTNER'}})
  assert.equal(h.app.globalData.currentOpenId,'')
  assert.equal(h.app.globalData.currentPartner,null)
  assert.equal(h.app.globalData.isBoundPartner,false)
  assert.equal(h.page.data.rewards.length,0)
})

test('an old auxiliary denial cannot clear a newer account identity',async()=>{
  const h=harness();await showCatalog(h)
  Object.assign(h.app.globalData,{currentOpenId:'person-b',currentPartner:{role:'me'},isBoundPartner:true})
  await h.resolve('listFavoriteOrders',{ok:false,error:{code:'UNBOUND_PARTNER'}})
  assert.equal(h.app.globalData.currentOpenId,'person-b')
  assert.equal(h.app.globalData.isBoundPartner,true)
})

test('an order without a reminder remains usable while reminder settings are pending',async()=>{
  const h=harness();await showCatalog(h)
  h.page.openOrderForm({currentTarget:{dataset:{key:'drink-milk-tea'}}})
  const saving=h.page.submitOrder()
  await flush()
  assert.ok(h.calls.includes('createRewardOrder'))
  assert.ok(h.pending.some(x=>x.name==='getNotificationSettings'))
  await h.resolve('identity',identity('person-a'))
  await h.resolve('listRewards',catalog)
  await saving
  assert.equal(h.page.data.submittingOrder,false)
})
