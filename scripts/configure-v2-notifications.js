// Usage: node scripts/configure-v2-notifications.js preflight
// After deploying the named event functions, use prepare, timers, verify, enable or disable followed by ENV_ID.
// Set CLOUDBASE_CLI_ENTRY to the installed @cloudbase/cli/bin/tcb file if not in the local npm cache.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const templates = require('../deployment/notification-templates.json')
const {buildTemplateData} = require('../cloudfunctions/information/notificationPolicy')
const names = ['coupleNoticeV2', 'coupleApiV2', 'notificationSweep']
const timers = Object.fromEntries(['coupleWorld','notificationSweep'].map(name =>
  [name, require('../cloudfunctions/'+name+'/config.json').triggers[0]]))
const enabled = 'COUPLE_NOTIFICATIONS_ENABLED'
const key = 'COUPLE_NOTIFICATION_DISPATCH_KEY'
const mapping = 'COUPLE_NOTIFICATION_TEMPLATES'
const since = 'COUPLE_NOTIFICATIONS_ENABLED_AT'

function check(condition, message) { if (!condition) throw Error(message) }
function entryPoint() {
  const parent = path.join(process.env.LOCALAPPDATA || os.homedir(),'npm-cache','_npx')
  const candidates = process.env.CLOUDBASE_CLI_ENTRY ? [process.env.CLOUDBASE_CLI_ENTRY] :
    fs.readdirSync(parent).map(dir=>path.join(parent,dir,'node_modules','@cloudbase','cli','bin','tcb'))
  const cli = candidates.find(file=>fs.existsSync(file) && require(path.resolve(file,'../../package.json')).version==='3.9.5')
  check(cli,'Set CLOUDBASE_CLI_ENTRY to CloudBase CLI 3.9.5.')
  return cli
}
function run(action,envId) {
  check(['preflight','prepare','timers','verify','enable','disable'].includes(action),'Unknown operation.')
  const cli = entryPoint()
  for (const [kind,template] of Object.entries(templates)) {
    check(template.templateId && template.fields,'Missing template configuration.')
    buildTemplateData(template,{createdAt:Date.now(),action:kind==='created'?'created':'completed'},{rewardName:'测试'},'测试')
  }
  if (action==='preflight') return
  check(envId === 'example-cloud-env','Provide the configured mini-program environment ID.')
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'couple-v2-config-'))
  const file=path.join(dir,'cloudbaserc.json')
  function call(args) {
    const r=spawnSync(process.execPath,[cli,'--env-id',envId,'--cwd',dir,...args],{cwd:dir,stdio:['ignore','pipe','pipe'],timeout:120000,windowsHide:true})
    check(r.status===0,'CloudBase command failed: '+args.slice(0,3).join(' ')+'. Check CLI login and function permissions.')
  }
  let count=0
  function pull(name) {
    const output=path.join(dir,'read-'+(++count)+'.json')
    call(['config','pull','fn',name,'-o',output,'--json'])
    const fn=JSON.parse(fs.readFileSync(output,'utf8').replace(/^\uFEFF/,'')).functions.find(f=>f.name===name)
    check(fn,'Missing cloud configuration for '+name)
    return fn
  }
  function merge(name,changes) {
    const previous=pull(name).envVariables || {}
    const envVariables={...previous,...changes}
    // Supply CLI arguments containing secrets through a private pipe, never the OS command line.
    const body={Namespace:envId,FunctionName:name,Environment:{Variables:Object.entries(envVariables).map(([Key,Value])=>({Key,Value}))}}
    const args=[cli,'api','scf','UpdateFunctionConfiguration','-e',envId,'-r','ap-shanghai','--body',JSON.stringify(body),'--json']
    const bootstrap="const args=JSON.parse(require('fs').readFileSync(0,'utf8'));process.argv=[process.execPath,...args];require(args[0])"
    const update=spawnSync(process.execPath,['-e',bootstrap],{cwd:dir,input:JSON.stringify(args),encoding:'utf8',timeout:120000,windowsHide:true})
    check(update.status===0,'SCF environment update failed for '+name)
    try { assert.deepEqual(pull(name).envVariables,envVariables) } catch {throw Error('Configuration readback failed for '+name)}
  }
  function bindTimers(create) {
    for (const [name,target] of Object.entries(timers)) {
      const read=()=>pull(name).triggers?.find(t=>t.name===target.name)
      let current=read()
      if (!current && create) {
        call(['fn','trigger','create',name,'--trigger-name',target.name,'--cron',target.config,'--json'])
        current=read()
      }
      let cron=current?.config
      if (typeof cron==='string' && cron.startsWith('{')) cron=JSON.parse(cron).cron
      check(current?.type==='timer' && cron===target.config,'Timer mismatch for '+name)
    }
  }
  try {
    if(action==='disable') {for(const name of names) merge(name,{[enabled]:'false'});return}
    if(action==='timers') {bindTimers(true);return}
    const values=names.map(name=>pull(name).envVariables || {})
    if(action==='prepare') {
      const secret=values[0][key]?.length>=32 ? values[0][key] : crypto.randomBytes(32).toString('hex')
      const clientState=process.env.COUPLE_NOTIFICATION_STATE || 'developer'
      check(['developer','trial','formal'].includes(clientState),'Invalid mini-program version for notification links.')
      for (const name of names) merge(name,{[key]:secret,[enabled]:'false',...(name===names[0]?{[mapping]:JSON.stringify(templates),COUPLE_NOTIFICATION_STATE:clientState}:{})})
      return
    }
    check(values[0][key]?.length>=32 && values.every(v=>v[key]===values[0][key]),'Dispatch key mismatch.')
    check(values[0][mapping]===JSON.stringify(templates),'Template mapping mismatch.')
    bindTimers(false)
    if(action==='enable') {
      if(values.every(v=>v[enabled]==='true') && Number.isFinite(Date.parse(values[0][since]))) return
      check(values[0][enabled]==='false','Disable inconsistent configuration before enabling.')
      for(const name of names.slice(1)) merge(name,{[enabled]:'true'})
      merge(names[0],{[enabled]:'true',[since]:new Date().toISOString()})
    }
  } finally {
    // Only unlink files created in this unique temporary directory.
    for(const name of fs.readdirSync(dir)) fs.unlinkSync(path.join(dir,name))
    fs.rmdirSync(dir)
  }
}
try {
  run(process.argv[2] || 'preflight',process.argv[3])
  console.log('Notification configuration operation completed.')
} catch(error) {
  // CLI replies and JSON parsing diagnostics can contain environment values.
  console.error(error.constructor===Error ? error.message : 'Notification configuration validation failed.')
  process.exitCode=1
}
