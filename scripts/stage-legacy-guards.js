const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { coupleProfile } = require('../cloudfunctions/coupleApi/coupleProfile')
const catalog = ['MarketList','MissionList']
const items = [...catalog,'StorageList']
const policies = {
  getList: [catalog, '25bc09b4f55141a521812afdb9b92247e3e7fb3edabbdf14d57d1cfc8d55496f'],
  getElementById: [items, 'bfbc8728cc8946ce3bddf0cb3ded59a7a4c225c41b7eccd366920a4e2662b9c4'],
  getElementByOpenId: [['UserList','StorageList'], 'f279923697b946f24723eb622835c69530f089a24f01710ba8e5a5d5a6c2cbe8'],
  editStar: [items, 'a757324105066ca6fe55bfe1ec5e4ed619c31ebeb81e1b6f23b07b5885570515'],
  deleteElement: [items, 'a60fa1b4fcb1764d78e32227f2b12b836a20758cc47aa99acf0a4daa6c28f865'],
  addElement: [items, '13c14d026430bb7e83b66db855caec0330d092b8d48c4422d83a4b4e0f0736d3'],
  editAvailable: [items, '4a9499299aa3c4c9be596237bc57ca5ae1373dc944362d697f28f451628559b2'],
  editCredit: [['UserList'], '71a122601cbcff7ff705acfb87949347bea7991fe10154ad362cdd67eb7258d1'],
}

function guardedSource(name, bytes) {
  if (name === 'coupleApi') {
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== '1edc4b27148ab979ad5039d37fc888478fc48860c478fe1e7535fc00e012f371') throw Error('Backup differs: coupleApi')
    const original = bytes.toString('utf8')
    const marker = '  const openId = getOpenId(context)\n  const currentPartner = getPartnerByOpenId(openId)'
    if (original.split(marker).length !== 2) throw Error('Unexpected coupleApi entry point')
    return original.replace(marker, [
      "  const openId = (cloud && cloud.getWXContext().OPENID) || ''",
      "  const currentPartner = coupleProfile.partners.find(partner => openId && partner.openId === openId) || null",
      "  if (!currentPartner && action !== 'getCurrentPartner') return fail('UNBOUND_PARTNER', 'Unbound account')",
      "  if (['createRewardOrder','acceptRewardOrder','completeRewardOrder','cancelRewardOrder','confirmTask','cancelTask','createBonusEntry'].includes(action)) {",
      "    const command = { ...payload }",
      "    if (['createRewardOrder','createBonusEntry'].includes(action) && !command.requestId) command.requestId = require('crypto').randomBytes(16).toString('hex')",
      "    return require('./v2Handlers').main({ action, payload: command })",
      "  }",
    ].join('\n'))
  }
  const [allowed, expected] = policies[name]
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('Backup differs: ' + name)
  const marker = 'exports.main = async (context) => {'
  const original = bytes.toString('utf8')
  if (original.split(marker).length !== 2) throw Error('Unexpected signature: ' + name)
  const partners = coupleProfile.partners.map(item => item.openId)
  const checks = [
    `!${JSON.stringify(partners)}.includes(cloud.getWXContext().OPENID)`,
    `!context || !${JSON.stringify(allowed)}.includes(context.list)`,
  ]
  if (original.includes('_id: context._id')) checks.push("typeof context._id !== 'string' || !context._id || /[\\\\/]/.test(context._id)")
  if (original.includes('_openid: context._openid')) checks.push(`!${JSON.stringify(partners)}.includes(context._openid)`)
  return original.replace(marker, marker + '\n  if (' + checks.join(' || ') + ") return { ok: false, error: { code: 'LEGACY_FORBIDDEN' } }\n")
}

function stage(root, names = Object.keys(policies)) {
  const output = path.join(root,'output')
  const sources = path.join(output,'v2-cloud-backup')
  const destination = fs.mkdtempSync(path.join(output,'legacy-guards-'))
  for (const name of names) {
    const source = path.join(sources,name)
    const guarded = guardedSource(name,fs.readFileSync(path.join(source,'index.js')))
    const target = path.join(destination,name)
    fs.cpSync(source,target,{recursive:true})
    fs.writeFileSync(path.join(target,'index.js'),guarded)
    if (name === 'coupleApi') {
      const verified = path.join(output,'legacy-bridge-source-coupleApiV2')
      for (const file of ['index.js','coupleProfile.js','notificationHook.js']) {
        const bytes = fs.readFileSync(path.join(verified,file))
        if (!bytes.equals(fs.readFileSync(path.join(root,'cloudfunctions','coupleApi',file)))) throw Error('V2 source differs from deployed copy: ' + file)
        // Keep the original profile available to the rest of the old API.
        const targetName = { 'index.js':'v2Handlers.js', 'coupleProfile.js':'v2Profile.js' }[file] || file
        fs.writeFileSync(path.join(target,targetName),file === 'index.js' ? bytes.toString().replace("require('./coupleProfile')","require('./v2Profile')") : bytes)
      }
    }
  }
  return destination
}
if (require.main === module) console.log(stage(path.resolve(__dirname,'..'), process.argv[2] === 'coupleApi' ? ['coupleApi'] : undefined))
module.exports = { guardedSource, policies }
