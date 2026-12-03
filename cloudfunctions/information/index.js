const crypto = require('crypto')
const partners = require('./partners')
const { readConfig } = require('./config')
const { planNotification, classifySendResult, buildTemplateData } = require('./notificationPolicy')
const defaults = {orders:true, quietEnabled:false, quietStart:22, quietEnd:8}
const ok = data => ({ok:true,data})
const fail = (code,message) => ({ok:false,error:{code,message}})
const ref = (db,name,id) => db.collection(name).doc(id)
async function read(doc) {
  try { return (await doc.get()).data || null } catch (e) {
    if (/document(?: with _id[^\n]*)? (?:does not exist|not (?:exist|found))/i.test([e.message,e.errMsg].join(' '))) return null
    throw e
  }
}
function verified(secret,key) {
  if (typeof secret !== 'string' || secret.length < 32 || typeof key !== 'string') return false
  const a = Buffer.from(secret), b = Buffer.from(key)
  return a.length === b.length && crypto.timingSafeEqual(a,b)
}
const settingsRef = (db,role) => ref(db,'NotificationSettings',role)
async function processEvent(db,cloud,event,config,expectedId) {
  const claim = await db.runTransaction(async tx => {
    const now = Date.now()
    const order = event && await read(ref(tx,'RewardOrders',event.sourceId))
    // Recover abandoned claims even if the order has since closed or aged out.
    const eventOrder = order && {...order,status:event.action}
    const plan = planNotification(event,eventOrder,config,{},new Date(event?.createdAt).getTime())
    if (expectedId && expectedId !== plan.id) {
      const orphan=ref(tx,'NotificationJobs',expectedId)
      const old=await read(orphan)
      if (old && ['retry','pending'].includes(old.status)) {
        const {_id,...stored}=old
        await orphan.set({data:{...stored,status:'expired',updatedAt:now}})
      }
      return
    }
    if (!plan.id) return
    const job = ref(tx,'NotificationJobs',plan.id)
    const prior = await read(job)
    const write = changes => job.set({data:{eventId:event._id,sourceId:event.sourceId,recipientRole:plan.recipientRole,templateKind:plan.templateKind,attempt:prior?.attempt || 0,updatedAt:now,...changes}})
    if (prior?.status === 'sending') {
      if (now-prior.updatedAt >= 120000) await write({status:'unknown'})
      return
    }
    if (prior && !['retry','pending'].includes(prior.status)) return
    const settings = await read(settingsRef(tx,plan.recipientRole))
    const current = planNotification(event,order,config,settings || {},now)
    if (current.skip) { if (prior) await write({status:'expired'}); return }
    const lock = ref(tx,'NotificationLocks',plan.recipientRole)
    const last = await read(lock)
    const due = Math.max(current.nextAttemptAt, prior?.status === 'retry' ? prior.nextAttemptAt : 0, (last?.at || 0)+30000)
    if (due > now) { await write({status:due >= plan.expiresAt?'expired':prior?.status || 'pending',nextAttemptAt:due}); return }
    const recipient = partners.find(p=>p.role===plan.recipientRole)
    const requester = partners.find(p=>p.role===order.requesterRole)
    const template = config.templates[plan.templateKind]
    let data
    try { data = buildTemplateData(template,event,order,requester.name) } catch { await write({status:'failed'}); return }
    const attempt = (prior?.attempt || 0)+1
    await write({status:'sending',attempt})
    await lock.set({data:{at:now}})
    const page='pages/ActivityDetail/index?type=order&id='+encodeURIComponent(event.sourceId)
    return {id:plan.id,attempt,message:{touser:recipient.openId,templateId:template.templateId,data,miniprogramState:config.miniprogramState,page}}
  })
  if (!claim) return
  let result
  try { result = await cloud.openapi.subscribeMessage.send(claim.message) } catch (e) { result=e }
  const state = classifySendResult(result,claim.attempt)
  await db.runTransaction(async tx=>{
    const doc = ref(tx,'NotificationJobs',claim.id)
    const job = await read(doc)
    if (job?.status !== 'sending' || job.attempt !== claim.attempt) return
    const {_id,...fields} = job
    await doc.set({data:{...fields,status:state.status,updatedAt:Date.now(),nextAttemptAt:Date.now()+(state.delayMs||0)}})
  })
}
function createHandler(cloud,env=process.env) {
  return async function handle({action,payload={}}={}) {
    try {
      const config = readConfig(env)
      const templates = {}
      for (const kind of ['created','status']) {
        const t=config.templates?.[kind]
        templates[kind]={templateId:typeof t?.templateId==='string' && Object.keys(t.fields||{}).length ? t.templateId : ''}
      }
      config.enabled = config.enabled && Object.values(templates).some(t=>t.templateId)
      const db=cloud.database()
      if (action==='dispatch') {
        if (!verified(env.COUPLE_NOTIFICATION_DISPATCH_KEY,payload.key)) return fail('FORBIDDEN','禁止访问')
        let scanned=0
        if (config.enabled) {
          const cmd=db.command, now=Date.now()
          const floor=Math.max(config.enabledAt,now-config.maxAgeMs)
          let query={type:'order',createdAt:cmd.gte(floor)}
          const cursorRef=ref(db,'NotificationLocks','eventCursor')
          if (payload.orderId) query.sourceId=payload.orderId
          else {
            for (const status of ['sending','retry','pending']) {
              const field=status==='sending'?'updatedAt':'nextAttemptAt'
              const deadline=status==='sending'?now-120000:now
              const {data}=await db.collection('NotificationJobs').where({status,[field]:cmd.lte(deadline)}).orderBy(field,'asc').limit(10).get()
              for (const job of data) {
                if (status==='sending') {
                  await db.runTransaction(async tx=>{
                    const doc=ref(tx,'NotificationJobs',job._id)
                    const current=await read(doc)
                    if(current?.status!=='sending'||current.updatedAt>deadline) return
                    const {_id,...stored}=current
                    await doc.set({data:{...stored,status:'unknown',updatedAt:now}})
                  })
                } else {
                  const event=job.eventId && await read(ref(db,'ActivityEvents',job.eventId))
                  await processEvent(db,cloud,event,config,job._id)
                }
              }
            }
            const cursor=await read(cursorRef)
            if (cursor && cursor.at>=floor) query=cmd.or([{type:'order',createdAt:cmd.gt(cursor.at)},{type:'order',createdAt:cursor.at,_id:cmd.gt(cursor.id)}])
          }
          const {data}=await db.collection('ActivityEvents').where(query).orderBy('createdAt','asc').orderBy('_id','asc').limit(20).get()
          for (const event of data) await processEvent(db,cloud,event,config)
          scanned=data.length
          if (!payload.orderId && scanned) {
            const last=data[scanned-1]
            await cursorRef.set({data:{at:last.createdAt,id:last._id}})
          }
        }
        return ok({scanned})
      }
      const partner=partners.find(p=>p.openId===cloud.getWXContext().OPENID)
      if (!partner) return fail('FORBIDDEN','仅限已绑定成员')
      const doc=settingsRef(db,partner.role)
      if (action==='getSettings') {
        const stored=await read(doc)
        const settings=Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,stored?.[k]??v]))
        return ok({enabled:config.enabled,templates,settings})
      }
      if (action==='saveSettings') {
        const {orders,quietEnabled,quietStart,quietEnd}=payload
        if ([orders,quietEnabled].some(x=>typeof x!=='boolean') || [quietStart,quietEnd].some(x=>!Number.isInteger(x)||x<0||x>23)) return fail('INVALID','提醒设置无效')
        const settings={orders,quietEnabled,quietStart,quietEnd}
        await doc.set({data:settings})
        return ok({settings})
      }
      if (action==='recordConsent') {
        const {kind,result,requestId}=payload
        if (!['created','status'].includes(kind)||!['accept','reject','ban'].includes(result)||typeof requestId!=='string'||!requestId.length||requestId.length>128) return fail('INVALID','授权记录无效')
        const id=crypto.createHash('sha256').update(JSON.stringify([partner.role,kind,requestId])).digest('hex').slice(0,40)
        await ref(db,'NotificationConsents',id).set({data:{role:partner.role,kind,result,updatedAt:Date.now()}})
        return ok({recorded:true})
      }
      if (action==='getOrderNotificationStatus' && typeof payload.id==='string' && payload.id.length) {
        const {data}=await db.collection('NotificationJobs').where({sourceId:payload.id}).limit(100).get()
        return ok({jobs:data.map(({status,templateKind,updatedAt})=>({status,templateKind,updatedAt}))})
      }
      return fail('INVALID','未知操作')
    } catch {return fail('INTERNAL','提醒服务暂时不可用')}
  }
}
exports.createHandler=createHandler
exports.main=async event=>{
  const cloud=require('wx-server-sdk')
  cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
  return createHandler(cloud)(event)
}
