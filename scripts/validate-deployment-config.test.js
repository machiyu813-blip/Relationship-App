const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const { validateProject } = require('./validate-deployment-config')

const project = path.resolve(__dirname, '..')
const manifest = require('../deployment/v2.json')
const { functionSources } = require('./stage-v2-functions')
const collectionNames = manifest.collections
const cloudFunctionNames = manifest.cloudFunctions

function createFixture(overrides = {}) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rainbow-cats-config-'))
  fs.mkdirSync(path.join(rootDir, 'miniprogram'), { recursive: true })
  fs.mkdirSync(path.join(rootDir, 'cloudfunctions'), { recursive: true })

  fs.writeFileSync(
    path.join(rootDir, 'project.config.json'),
    JSON.stringify({ appid: 'touristappid', miniprogramRoot: 'miniprogram/', cloudfunctionRoot: 'cloudfunctions/' }),
  )
  fs.writeFileSync(
    path.join(rootDir, 'miniprogram', 'envList.js'),
    "const envList = []\nmodule.exports = { envList }\n",
  )
  fs.writeFileSync(
    path.join(rootDir, 'miniprogram', 'app.js'),
    `const collections = ${JSON.stringify(collectionNames)}\n`,
  )
  fs.writeFileSync(path.join(rootDir, 'miniprogram', 'notificationConfig.js'), "module.exports = { templateId: '' }\n")

  for (const functionName of cloudFunctionNames) {
    const functionDir = path.join(rootDir, 'cloudfunctions', functionSources[functionName])
    fs.mkdirSync(functionDir)
    fs.writeFileSync(path.join(functionDir, 'package.json'), JSON.stringify({ name: functionName }))
  }

  fs.cpSync(path.join(project, 'deployment'), path.join(rootDir, 'deployment'), { recursive: true })
  for (const name of Object.keys(manifest.timers)) {
    const config = path.join('cloudfunctions', name, 'config.json')
    fs.copyFileSync(path.join(project, config), path.join(rootDir, config))
  }

  for (const [relativePath, content] of Object.entries(overrides)) {
    fs.writeFileSync(path.join(rootDir, relativePath), content)
  }

  return rootDir
}

test('accepts an unbound project with all required collections and cloud functions', () => {
  const rootDir = createFixture()

  const result = validateProject(rootDir)

  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.collections, collectionNames)
  assert.deepEqual(result.cloudFunctions, cloudFunctionNames)
})

test('rejects repository-owner identifiers in deployment files', () => {
  const rootDir = createFixture({
    'miniprogram/envList.js': "module.exports = { envList: [{ envId: 'LEGACY_ENV_FIXTURE' }] }\n",
  })

  const result = validateProject(rootDir)

  assert.equal(result.errors.length, 1)
  assert.match(result.errors[0], /原作者环境 ID/)
})


test('validates current project', () => assert.deepEqual(validateProject(project).errors, []))

test('CLI staging uses published V2 names and preserves deployable source bytes', t => {
  const { stageFunctions } = require('./stage-v2-functions')
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'rainbow-stage-'))
  t.after(() => fs.rmSync(parent, { recursive:true, force:true }))
  const stage = stageFunctions(parent, project)
  assert.deepEqual(fs.readdirSync(stage).sort(), [...cloudFunctionNames].sort())
  for (const [alias, source] of Object.entries(functionSources)) {
    const sourceDir = path.join(project, 'cloudfunctions', source)
    const files = fs.readdirSync(sourceDir, {withFileTypes:true}).filter(e => e.isFile()).map(e => e.name).sort()
    assert.deepEqual(fs.readdirSync(path.join(stage, alias)).sort(), files)
    for (const file of files) assert.deepEqual(fs.readFileSync(path.join(stage, alias, file)),fs.readFileSync(path.join(sourceDir,file)))
  }
  for (const old of ['coupleApi','information']) assert.equal(fs.existsSync(path.join(stage,old)),false)
})

test('rejects public storage, missing collections and a missing timer', () => {
  const fixture = createFixture({
    'deployment/v2.json': JSON.stringify({ ...manifest, collections: [], storageRules: { read: true, write: false } }),
    'cloudfunctions/coupleWorld/config.json': '{}',
  })
  const errors = validateProject(fixture).errors.join(' ')
  for (const expected of ['storageRules', 'WorldActivities', 'coupleWorld']) assert.ok(errors.includes(expected))
})
