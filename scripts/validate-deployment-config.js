const fs = require('node:fs')
const path = require('node:path')

const requiredCollections = ['MarketList', 'MissionList', 'StorageList', 'UserList']
const requiredCloudFunctions = [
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

const ownerIdentifiers = [
  { pattern: 'wx461db390b6650bea', label: '原作者 AppID' },
  { pattern: 'database-9gvijjqq01b68032', label: '原作者环境 ID' },
  { pattern: 'onsgK5', label: '原作者 OpenID' },
  { pattern: 'R5sHALA7', label: '原作者订阅模板 ID' },
]

const deploymentFiles = [
  'project.config.json',
  'miniprogram/envList.js',
  'miniprogram/app.js',
  'miniprogram/deploymentConfig.js',
  'miniprogram/notificationConfig.js',
  'miniprogram/pages/MainPage/index.js',
  'miniprogram/pages/MissionAdd/index.js',
  'cloudfunctions/information/index.js',
]

function readIfPresent(rootDir, relativePath) {
  const absolutePath = path.join(rootDir, relativePath)
  return fs.existsSync(absolutePath) ? fs.readFileSync(absolutePath, 'utf8') : ''
}

function validateProject(rootDir) {
  const errors = []
  let projectConfig

  try {
    projectConfig = JSON.parse(readIfPresent(rootDir, 'project.config.json'))
  } catch (error) {
    errors.push(`project.config.json 无法解析：${error.message}`)
  }

  if (projectConfig) {
    if (projectConfig.miniprogramRoot !== 'miniprogram/') {
      errors.push('miniprogramRoot 必须是 miniprogram/')
    }
    if (projectConfig.cloudfunctionRoot !== 'cloudfunctions/') {
      errors.push('cloudfunctionRoot 必须是 cloudfunctions/')
    }
  }

  const envListPath = path.join(rootDir, 'miniprogram', 'envList.js')
  try {
    delete require.cache[require.resolve(envListPath)]
    const envModule = require(envListPath)
    if (!Array.isArray(envModule.envList)) {
      errors.push('envList.js 必须导出 envList 数组')
    } else if (envModule.envList.some((entry) => !entry || typeof entry.envId !== 'string' || entry.envId.length === 0)) {
      errors.push('envList 中的每个环境都必须包含非空 envId')
    }
  } catch (error) {
    errors.push(`envList.js 无法加载：${error.message}`)
  }

  const appSource = readIfPresent(rootDir, 'miniprogram/app.js')
  const collections = requiredCollections.filter((name) => appSource.includes(name))
  for (const collectionName of requiredCollections) {
    if (!collections.includes(collectionName)) {
      errors.push(`缺少数据库集合配置：${collectionName}`)
    }
  }

  const cloudFunctions = requiredCloudFunctions.filter((name) => {
    const functionDir = path.join(rootDir, 'cloudfunctions', name)
    return fs.existsSync(functionDir) && fs.existsSync(path.join(functionDir, 'package.json'))
  })
  for (const functionName of requiredCloudFunctions) {
    if (!cloudFunctions.includes(functionName)) {
      errors.push(`缺少云函数或 package.json：${functionName}`)
    }
  }

  for (const relativePath of deploymentFiles) {
    const source = readIfPresent(rootDir, relativePath)
    for (const identifier of ownerIdentifiers) {
      if (source.includes(identifier.pattern)) {
        errors.push(`${relativePath} 仍包含${identifier.label}`)
      }
    }
  }

  return { errors, collections, cloudFunctions }
}

if (require.main === module) {
  const rootDir = path.resolve(process.argv[2] || process.cwd())
  const result = validateProject(rootDir)

  if (result.errors.length > 0) {
    console.error('部署配置校验失败：')
    for (const error of result.errors) console.error(`- ${error}`)
    process.exitCode = 1
  } else {
    console.log(`部署配置校验通过：${result.collections.length} 个集合，${result.cloudFunctions.length} 个云函数。`)
  }
}

module.exports = { validateProject }
