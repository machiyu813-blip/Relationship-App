const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const mini = path.join(root, 'miniprogram')
const app = JSON.parse(fs.readFileSync(path.join(mini, 'app.json'), 'utf8'))
const routes = app.pages.concat((app.subpackages || app.subPackages || []).flatMap(pack =>
  pack.pages.map(page => pack.root.replace(/\/$/, '') + '/' + page)))
const compiler = process.env.WECHAT_WCC || 'C:/Program Files (x86)/Tencent/微信web开发者工具/resources/app.asar.unpacked/node_modules/wcc-exec/wcc.exe'
let errors = 0
let size = 0
const checkedStyles = new Set()
function checkStyles(file) {
  if (checkedStyles.has(file)) return
  checkedStyles.add(file)
  if (!fs.existsSync(file)) { errors++; console.error('Missing stylesheet:', file); return }
  const source = fs.readFileSync(file, 'utf8')
  for (const match of source.matchAll(/@import\s+["']([^"']+)["']/g)) {
    checkStyles(path.resolve(path.dirname(file), match[1]))
  }
}
checkStyles(path.join(mini, 'app.wxss'))
function walk(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(folder, entry.name)
    return entry.isDirectory() ? (entry.name === 'node_modules' ? [] : walk(file)) : [file]
  })
}
for (const file of walk(mini)) {
  if (file.endsWith('.js')) {
    const checked = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8', windowsHide: true })
    if (checked.status !== 0) { errors++; console.error(checked.stderr) }
  }
}
for (const page of routes) {
  checkStyles(path.join(mini, page + '.wxss'))
  for (const extension of ['.js', '.json', '.wxml', '.wxss']) {
    const file = path.join(mini, page + extension)
    if (!fs.existsSync(file)) { errors++; console.error('Missing route file:', file) }
    else size += fs.statSync(file).size
  }
  if (fs.existsSync(compiler)) {
    const compiled = spawnSync(compiler, ['-o', 'NUL', page + '.wxml'], { cwd: mini, encoding: 'utf8', windowsHide: true })
    if (compiled.status !== 0) { errors++; console.error(page, compiled.stderr || compiled.stdout || compiled.error) }
  }
}
for (const tab of app.tabBar.list) {
  if (!app.pages.includes(tab.pagePath)) { errors++; console.error('Unregistered tab:', tab.pagePath) }
}
console.log(`${routes.length} routes checked; JS syntax, stylesheet imports and ${fs.existsSync(compiler) ? 'native WXML compilation' : 'WXML presence only'}; ${errors} errors.`)
process.exitCode = errors ? 1 : 0
