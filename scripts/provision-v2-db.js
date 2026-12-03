// Run with node scripts/provision-v2-db.js preflight|apply ENV_ID /path/to/tcb-cli.js
// Official CloudBase CLI 3.9.5 uses its existing login and global --json output.
const { spawnSync } = require('node:child_process')
const assert = require('node:assert/strict')
const manifest = require('../deployment/v2.json')
const fs = require('node:fs')
const path = require('node:path')
const target = 'example-cloud-env'

function requiredIndexes(table) {
  return (manifest.indexes[table] || []).map(spec => {
    const keys = spec.split(',').map(field => ({
      Name: field.replace(/^-/, ''), Direction: field.startsWith('-') ? '-1' : '1'
    }))
    return { IndexName: keys.map(k => k.Name + '_' + k.Direction).join('_'),
      MgoKeySchema: { MgoIsUnique: false, MgoIndexKeys: keys } }
  })
}

function inspect(api) {
  const plans = []
  for (const table of manifest.collections) {
    const result = api('DescribeTables', { TableNames: [table], MgoLimit: 1 })
    assert.ok(Array.isArray(result.Tables) || result.Tables === null, 'Unexpected DescribeTables response')
    const tables = result.Tables || []
    assert.ok(tables.every(row => row.TableName === table), 'Unexpected collection name')
    const exists = tables.length > 0
    const permission = exists ? api('DescribeDatabaseACL', { CollectionName: table }) : null
    const acl = permission?.AclTag ?? null
    if (exists) assert.equal(typeof acl, 'string', 'Missing ACL')
    const indexes = exists ? api('DescribeTable', { TableName: table }).Indexes : []
    assert.ok(Array.isArray(indexes), 'Missing index list for ' + table)
    const missing = [], conflicts = []
    for (const desired of requiredIndexes(table)) {
      const keys = desired.MgoKeySchema.MgoIndexKeys
      const matches = index => !index.Unique && !index.Sparse && !index.PartialFilterExpression &&
        Array.isArray(index.Keys) && index.Keys.length === keys.length &&
        keys.every((key,i) => key.Name === index.Keys[i].Name && key.Direction === String(index.Keys[i].Direction))
      const named = indexes.find(index => index.Name === desired.IndexName)
      if (named && !matches(named)) conflicts.push(desired.IndexName)
      else if (!indexes.some(matches)) missing.push(desired)
    }
    console.log(JSON.stringify({table, exists, acl, missing: missing.map(i => i.IndexName), conflicts}))
    plans.push({ table, exists, acl, rule:permission?.Rule, indexes, missing, conflicts })
  }
  return plans
}

function provision(mode, api) {
  const plans = inspect(api)
  assert.ok(plans.every(p => !p.conflicts.length), 'Resolve index name conflicts before applying')
  if (mode === 'apply') {
    const dir=path.resolve(__dirname,'../output')
    fs.mkdirSync(dir,{recursive:true})
    const backup=path.join(dir,'v2-db-metadata-'+Date.now()+'.json')
    fs.writeFileSync(backup,JSON.stringify({target,plans},null,2),{flag:'wx'})
    console.log('Metadata backup: '+backup)
    for (const plan of plans) {
      if (!plan.exists) {
        api('CreateTable', { TableName: plan.table, PermissionInfo: { EnvId: target, AclTag: 'ADMINONLY' } })
      }
      if (!plan.exists || plan.acl !== 'ADMINONLY') {
        if (api('DescribeDatabaseACL', {CollectionName: plan.table}).AclTag !== 'ADMINONLY') {
          api('ModifyDatabaseACL',{CollectionName:plan.table,AclTag:'ADMINONLY'})
        }
        assert.equal(api('DescribeDatabaseACL', {CollectionName: plan.table}).AclTag, 'ADMINONLY')
      }
      if (plan.missing.length) api('UpdateTable', { TableName: plan.table, CreateIndexes: plan.missing })
    }
    const after = inspect(api)
    assert.ok(after.every(p => p.exists && !p.missing.length && !p.conflicts.length), 'Index build or verification pending. Rerun preflight.')
    assert.ok(after.every(p => p.acl === 'ADMINONLY'), 'Collection permission differs from ADMINONLY')
  }
}

if (require.main === module) {
  const [mode, envId, cli] = process.argv.slice(2)
  assert.ok(['preflight','apply'].includes(mode) && envId === target && cli && process.argv.length === 5,
    'Usage: node scripts/provision-v2-db.js preflight|apply ' + target + ' PATH_TO_CLOUDBASE_CLI_JS')
  provision(mode, (action, fields) => {
    const result = spawnSync(process.execPath, [cli, 'api', 'tcb', action, '--api-version', '2018-06-08',
      '-e', target, '--body', JSON.stringify({EnvId: target, ...fields}), '--json'],
      {encoding:'utf8', windowsHide:true, timeout:120000})
    assert.equal(result.status, 0, action + ' failed for ' + (fields.TableName || fields.CollectionName || fields.TableNames) + ': '+String(result.stderr || result.stdout).slice(-1200))
    const data = JSON.parse(result.stdout).data
    const response = data?.Response || data
    assert.ok(response?.RequestId && !response.Error, action + ' returned an unverified response')
    return response
  })
}
module.exports = { provision, requiredIndexes, target }

