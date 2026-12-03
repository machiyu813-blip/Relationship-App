const { open, live, worldRequest } = require('./shared')
Page({
  data: { items: [], loading: true },
  ...live(async function (ctx) {
    const world = await worldRequest('getWorld', {})
    if (ctx.isCurrent())
      this.setData({
        items: world.activities.filter((x) =>
          ['letter', 'decision', 'photo'].includes(x.type),
        ),
        loading: false,
        error: '',
      })
  }),
  go(e) {
    const { page, type } = e.currentTarget.dataset
    open(page, type ? '?type=' + type : '')
  },
})
