const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')

const { validateProject } = require('./validate-deployment-config')

const collectionNames = ['MarketList', 'MissionList', 'StorageList', 'UserList']
const cloudFunctionNames = [
  'addElement',
  'deleteElement',
  'editAvailable',
  'editCredit',
  'editStar',
  'getElementById',
  'getElementByOpenId',
  'getList',
  'getOpenId',
  'information',
]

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
    const functionDir = path.join(rootDir, 'cloudfunctions', functionName)
    fs.mkdirSync(functionDir)
    fs.writeFileSync(path.join(functionDir, 'package.json'), JSON.stringify({ name: functionName }))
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
    'miniprogram/envList.js': "module.exports = { envList: [{ envId: 'database-9gvijjqq01b68032' }] }\n",
  })

  const result = validateProject(rootDir)

  assert.equal(result.errors.length, 1)
  assert.match(result.errors[0], /原作者环境 ID/)
})

