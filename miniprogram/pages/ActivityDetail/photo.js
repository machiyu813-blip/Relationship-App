const { worldRequest } = require('../../services/worldApi')
const { readMedia } = require('../../services/worldMedia')
async function exportPhoto() {
  try {
    const item = await worldRequest('getActivity', this.route)
    if (!item.revealed || !item.canRead) throw Error('合拍已不可用')
    const paths = await Promise.all(
      item.contributions.map((c) => readMedia(c.mediaId)),
    )
    if (!this.visible) return
    const canvas = wx.createCanvasContext('duet', this)
    canvas.setFillStyle('#fff7eb')
    canvas.fillRect(0, 0, 320, 300)
    canvas.setFillStyle('#514337')
    canvas.setFontSize(18)
    canvas.fillText(item.theme, 16, 35, 286)
    for (let i = 0; i < paths.length; i++) {
      const img = await new Promise((resolve, reject) =>
        wx.getImageInfo({ src: paths[i], success: resolve, fail: reject }),
      )
      const scale = Math.max(140 / img.width, 190 / img.height)
      const w = 140 / scale,
        h = 190 / scale
      canvas.drawImage(
        paths[i],
        (img.width - w) / 2,
        (img.height - h) / 2,
        w,
        h,
        16 + i * 148,
        55,
        140,
        190,
      )
      canvas.fillText(
        item.contributions[i].role === 'me' ? '小马' : '鸭鸭',
        16 + i * 148,
        275,
      )
    }
    if (!this.visible) return
    canvas.draw(false, () => {
      if (this.visible)
        wx.canvasToTempFilePath(
          {
            canvasId: 'duet',
            success: (r) => wx.previewImage({ urls: [r.tempFilePath] }),
            fail: (e) => this.setData({ error: e.errMsg }),
          },
          this,
        )
    })
  } catch (e) {
    this.setData({ error: e.message })
  }
}
module.exports = { exportPhoto }
