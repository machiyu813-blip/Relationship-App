const fs = require('node:fs')
const path = require('node:path')

const functionSources = Object.freeze({
  coupleApiV2: 'coupleApi',
  coupleWorld: 'coupleWorld',
  coupleNoticeV2: 'information',
  notificationSweep: 'notificationSweep',
})

function stageFunctions(parent, root = path.resolve(__dirname, '..')) {
  fs.mkdirSync(parent, { recursive: true })
  const stage = fs.mkdtempSync(path.join(path.resolve(parent), 'v2-functions-'))
  for (const [name, source] of Object.entries(functionSources)) {
    const directory = path.join(root, 'cloudfunctions', source)
    const target = path.join(stage, name)
    fs.mkdirSync(target)
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isFile() && /\.(?:js|json)$/.test(entry.name)) {
        fs.copyFileSync(path.join(directory, entry.name), path.join(target, entry.name))
      } else if (entry.name !== 'node_modules') {
        throw new Error('Unrecognized cloud package entry: ' + path.join(source, entry.name))
      }
    }
  }
  return stage
}

if (require.main === module) console.log(stageFunctions(path.resolve('output')))
module.exports = { stageFunctions, functionSources }
