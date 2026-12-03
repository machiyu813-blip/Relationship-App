const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const photoNames = require('../miniprogram/data/menuPhotoNames')

const project = path.resolve(__dirname, '..')
const config = JSON.parse(fs.readFileSync(path.join(project, 'project.config.json')))
const source = path.join(project, 'miniprogram')
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'couple-v21-preview-'))
const replacedImages = new Set(Object.keys(photoNames).map(key =>
  path.join(source, 'images', 'reward-' + key + '.jpg')))
const excludedFolders = config.packOptions.ignore.filter(item => item.type === 'folder')
  .map(item => path.resolve(source, item.value))

// Omit replaced thumbnails from the upload copy while retaining the editable originals.
fs.cpSync(source, path.join(stage, 'miniprogram'), {
  recursive: true,
  filter: file => !replacedImages.has(file) && !excludedFolders.some(folder =>
    file === folder || file.startsWith(folder + path.sep)),
})
config.projectname = 'CoupleV21Preview'
fs.writeFileSync(path.join(stage, 'project.config.json'), JSON.stringify(config, null, 2))
console.log(stage)
