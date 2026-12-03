const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')

test('prepare, bind, verify, enable, disable with isolated CLI fixture', t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'couple-config-test-'))
  const bin=path.join(dir,'bin')
  fs.mkdirSync(bin)
  const cli=path.join(bin,'tcb')
  const state=path.join(dir,'state.json')
  const read=()=>JSON.parse(fs.readFileSync(state))
  const names=['coupleApiV2','coupleNoticeV2','notificationSweep','coupleWorld']
  fs.writeFileSync(state,JSON.stringify(Object.fromEntries(names.map(name=>[name,{name,envVariables:{OTHER:'sensitive-value'}}]))))
  fs.writeFileSync(path.join(dir,'package.json'),'{"version":"3.9.5"}')
  fs.writeFileSync(cli,`
    const fs=require('node:fs'), db=JSON.parse(fs.readFileSync(process.env.FIXTURE_STATE))
    const [cmd,verb,kind,name,...args]=process.argv.slice(6)
    if(process.argv[2]==='api') {
      const body=JSON.parse(process.argv[process.argv.indexOf('--body')+1])
      db[body.FunctionName].envVariables=Object.fromEntries(body.Environment.Variables.map(x=>[x.Key,x.Value]))
    }
    else if(verb==='pull') fs.writeFileSync(args[1],JSON.stringify({functions:[db[name]]}))
    else if(verb==='update') { if (args.includes('--yes')) db[name].envVariables=JSON.parse(fs.readFileSync('cloudbaserc.json')).functions[0].envVariables }
    else if(verb==='trigger') db[name].triggers=[{name:args[1],type:'timer',config:JSON.stringify({cron:args[3]})}]
    else process.exit(2)
    fs.writeFileSync(process.env.FIXTURE_STATE,JSON.stringify(db))
    console.log('sensitive-value')
  `)
  t.after(()=>{for(const file of [cli,state,path.join(dir,'package.json')]) fs.unlinkSync(file);fs.rmdirSync(bin);fs.rmdirSync(dir)})
  function run(action,code=0){
    const r=spawnSync(process.execPath,[path.join(__dirname,'configure-v2-notifications.js'),action,'example-cloud-env'],{
      env:{...process.env,FIXTURE_STATE:state,CLOUDBASE_CLI_ENTRY:cli},encoding:'utf8'})
    assert.equal(r.status,code,r.stderr)
    assert.doesNotMatch(r.stdout+r.stderr,/sensitive-value/)
  }
  run('prepare')
  run('enable',1)
  assert.equal(read().coupleNoticeV2.envVariables.COUPLE_NOTIFICATIONS_ENABLED,'false')
  run('timers')
  run('verify')
  run('enable')
  assert.equal(read().coupleNoticeV2.envVariables.COUPLE_NOTIFICATIONS_ENABLED,'true')
  run('disable')
  for(const name of names.slice(0,3)) {
    assert.equal(read()[name].envVariables.OTHER,'sensitive-value')
    assert.equal(read()[name].envVariables.COUPLE_NOTIFICATIONS_ENABLED,'false')
  }
})
