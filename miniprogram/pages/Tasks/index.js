const {
  createTask,
  submitTask,
  confirmTask,
  createBonusEntry,
  getTodayHub,
} = require('../../services/coupleApi')

Page({
  data: {
    mode: 'list',
    loading: true,
    currentPartner: null,
    partners: [],
    tasks: [],
    taskTemplates: [],
    taskPointPresets: [],
    bonusPointPresets: [],
    taskForm: {
      performerRole: 'ta',
      title: '',
      description: '',
      points: 10,
    },
    bonusReason: '',
    bonusPoints: 20,
  },

  onLoad(options) {
    this.setData({ mode: options.mode || 'list' })
  },

  onShow() {
    const app = getApp()
    const nextMode = app.globalData.nextTasksMode
    if (nextMode) {
      app.globalData.nextTasksMode = ''
      this.setData({ mode: nextMode })
    }
    this.loadData()
  },

  async loadData() {
    try {
      const result = await getTodayHub()
      const data = result.data || {}
      const profile = data.profile || {}
      this.setData({
        loading: false,
        currentPartner: data.currentPartner || getApp().globalData.currentPartner || null,
        partners: profile.partners || [],
        tasks: data.tasks || [],
        taskTemplates: profile.taskTemplates || [],
        taskPointPresets: profile.taskPointPresets || [],
        bonusPointPresets: profile.bonusPointPresets || [],
      })
    } catch (error) {
      this.setData({ loading: false })
      wx.showToast({ title: '暂时没读到任务', icon: 'none' })
    }
  },

  switchMode(event) {
    this.setData({ mode: event.currentTarget.dataset.mode })
  },

  selectPerformer(event) {
    this.setData({ 'taskForm.performerRole': event.currentTarget.dataset.role })
  },

  selectTaskPoints(event) {
    this.setData({ 'taskForm.points': Number(event.currentTarget.dataset.points) })
  },

  applyTemplate(event) {
    const template = this.data.taskTemplates.find((item) => item.title === event.currentTarget.dataset.title)
    if (!template) return
    this.setData({
      'taskForm.title': template.title,
      'taskForm.description': template.description,
      'taskForm.points': template.points,
    })
  },

  inputTaskTitle(event) {
    this.setData({ 'taskForm.title': event.detail.value })
  },

  inputTaskDescription(event) {
    this.setData({ 'taskForm.description': event.detail.value })
  },

  inputTaskPoints(event) {
    this.setData({ 'taskForm.points': Number(event.detail.value) })
  },

  async submitCreateTask() {
    const form = this.data.taskForm
    if (!form.title.trim()) {
      wx.showToast({ title: '先写一个小任务', icon: 'none' })
      return
    }
    if (!['me', 'ta'].includes(form.performerRole) || !form.points || form.points <= 0) {
      wx.showToast({ title: '任务信息还不完整', icon: 'none' })
      return
    }

    await createTask({
      performerRole: form.performerRole,
      title: form.title.trim(),
      description: form.description.trim(),
      points: Number(form.points),
    })
    wx.showToast({ title: '任务已发布', icon: 'success' })
    this.setData({
      mode: 'list',
      taskForm: {
        performerRole: 'ta',
        title: '',
        description: '',
        points: 10,
      },
    })
    this.loadData()
  },

  async submitTaskDone(event) {
    await submitTask({ taskId: event.currentTarget.dataset.id })
    wx.showToast({ title: '任务已提交', icon: 'success' })
    this.loadData()
  },

  async confirmTaskDone(event) {
    await confirmTask({ taskId: event.currentTarget.dataset.id })
    wx.showToast({ title: '积分已到账', icon: 'success' })
    this.loadData()
  },

  inputBonusReason(event) {
    this.setData({ bonusReason: event.detail.value })
  },

  selectBonusPoints(event) {
    this.setData({ bonusPoints: Number(event.currentTarget.dataset.points) })
  },

  getBonusTargetRole() {
    const currentRole = this.data.currentPartner ? this.data.currentPartner.role : 'me'
    return currentRole === 'ta' ? 'me' : 'ta'
  },

  async submitBonusEntry() {
    if (!this.data.bonusReason.trim()) {
      wx.showToast({ title: '写一句想夸 TA 的原因', icon: 'none' })
      return
    }
    await createBonusEntry({
      toRole: this.getBonusTargetRole(),
      points: Number(this.data.bonusPoints),
      reason: this.data.bonusReason.trim(),
    })
    wx.showToast({ title: '夸夸已送到', icon: 'success' })
    this.setData({ mode: 'list', bonusReason: '', bonusPoints: 20 })
    this.loadData()
  },
})
