const { newRequestId } = require('../../services/worldApi')
const {
  createTask,
  repairTaskAssignment,
  submitTask,
  confirmTask,
  createBonusEntry,
  getTodayHub,
} = require('../../services/coupleApi')
const { coupleDataStore } = require('../../services/coupleDataStore')
const {
  resolvePerformerRole,
  buildPerformerChoices,
  decorateTasks,
} = require('../../services/taskAssignment')

function getBonusFailureMessage(result) {
  const code = result && result.error ? result.error.code : ''
  if (code === 'UNBOUND_PARTNER') return '还没有认出你的身份'
  if (code === 'VALIDATION_ERROR') return '内容还不完整'
  return '暂时没能送出'
}

Page({
  data: {
    mode: 'list',
    loading: true,
    currentPartner: null,
    partners: [],
    performerChoices: [],
    tasks: [],
    waitingForMe: [],
    waitingForConfirmation: [],
    recentlyCompleted: [],
    taskTemplates: [],
    taskPointPresets: [],
    bonusPointPresets: [],
    taskForm: {
      performerChoice: 'partner',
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
    this.setData({ loading: true, loadError: false })
    const app = getApp()
    const nextMode = app.globalData.nextTasksMode
    if (nextMode) {
      app.globalData.nextTasksMode = ''
      this.setData({ mode: nextMode })
    }
    this.loadData()
  },

  async loadData() {
    const request = this.taskRequest = (this.taskRequest || 0) + 1
    try {
      const result = await coupleDataStore.getTodayHub()
      if (request !== this.taskRequest) return
      if (!result || !result.ok) throw new Error('任务暂时无法读取')
      const data = result.data || {}
      const profile = data.profile || {}
      const currentPartner = data.currentPartner || getApp().globalData.currentPartner || null
      const partners = profile.partners || []
      const tasks = decorateTasks(data.tasks || [], partners)
      this.setData({
        loading: false, loadError: false,
        currentPartner,
        partners,
        performerChoices: buildPerformerChoices(currentPartner, partners),
        tasks,
        waitingForMe: this.pickTasks(tasks, currentPartner, 'mine'),
        waitingForConfirmation: this.pickTasks(tasks, currentPartner, 'confirm'),
        recentlyCompleted: this.pickTasks(tasks, currentPartner, 'recent'),
        taskTemplates: profile.taskTemplates || [],
        taskPointPresets: profile.taskPointPresets || [],
        bonusPointPresets: profile.bonusPointPresets || [],
      })
    } catch (error) {
      if (request !== this.taskRequest) return
      this.setData({ loading: false, loadError: true })
      wx.showToast({ title: '暂时没读到任务', icon: 'none' })
    }
  },

  pickTasks(tasks, partner, lane) {
    const role = partner ? partner.role : ''
    if (lane === 'mine') return tasks.filter((item) => item.status === 'open' && item.performerRole === role)
    if (lane === 'confirm') return tasks.filter((item) => item.status === 'submitted' && item.confirmerRole === role)
    return tasks.filter((item) => item.status === 'confirmed').slice(0, 5)
  },

  switchMode(event) {
    this.setData({ mode: event.currentTarget.dataset.mode })
  },

  selectPerformer(event) {
    this.setData({ 'taskForm.performerChoice': event.currentTarget.dataset.choice })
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
    const performerRole = resolvePerformerRole(form.performerChoice, this.data.currentPartner)
    if (!performerRole || !form.points || form.points <= 0) {
      wx.showToast({ title: '任务信息还不完整', icon: 'none' })
      return
    }

    const result = await createTask({
      performerRole,
      title: form.title.trim(),
      description: form.description.trim(),
      points: Number(form.points),
    })
    if (!result || !result.ok) {
      wx.showToast({ title: '暂时没能发布', icon: 'none' })
      return
    }
    coupleDataStore.invalidate(['todayHub', 'pointHistory'])
    wx.showToast({ title: '小约定已发出', icon: 'success' })
    this.setData({
      mode: 'list',
      taskForm: {
        performerChoice: 'partner',
        title: '',
        description: '',
        points: 10,
      },
    })
    this.loadData()
  },

  async submitTaskDone(event) {
    const result = await submitTask({ taskId: event.currentTarget.dataset.id })
    if (!result || !result.ok) {
      wx.showToast({ title: '暂时不能这样操作', icon: 'none' })
      return
    }
    coupleDataStore.invalidate(['todayHub'])
    wx.showToast({ title: '已告诉对方', icon: 'success' })
    this.loadData()
  },

  correctTaskAssignee(event) {
    const choices = this.data.performerChoices
    if (!choices.length) return
    wx.showActionSheet({
      itemList: choices.map((item) => item.label),
      success: async (result) => {
        const choice = choices[result.tapIndex]
        if (!choice) return
        const response = await repairTaskAssignment({
          taskId: event.currentTarget.dataset.id,
          performerRole: choice.role,
        })
        if (!response || !response.ok) {
          wx.showToast({ title: '暂时不能调整', icon: 'none' })
          return
        }
        coupleDataStore.invalidate(['todayHub'])
        wx.showToast({ title: '完成者已调整', icon: 'success' })
        this.loadData()
      },
    })
  },

  async confirmTaskDone(event) {
    const result = await confirmTask({ taskId: event.currentTarget.dataset.id })
    if (!result || !result.ok) {
      wx.showToast({ title: '暂时不能这样操作', icon: 'none' })
      return
    }
    coupleDataStore.invalidate(['todayHub', 'pointHistory'])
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
    try {
      const payload = {
        toRole: this.getBonusTargetRole(),
        points: Number(this.data.bonusPoints),
        reason: this.data.bonusReason.trim(),
      }
      const signature = JSON.stringify(payload)
      if (!this.bonusAttempt || this.bonusAttempt.signature !== signature) this.bonusAttempt = { signature, id: newRequestId() }
      const result = await createBonusEntry({ ...payload, requestId: this.bonusAttempt.id })
      if (!result || !result.ok) {
        const detail = result && result.error && result.error.message
        wx.showModal({
          title: getBonusFailureMessage(result),
          content: detail || '没有收到云端的具体原因',
          showCancel: false,
        })
        return
      }
      this.bonusAttempt = null
      wx.showToast({ title: '夸夸已送到', icon: 'success' })
      coupleDataStore.invalidate(['todayHub', 'pointHistory'])
      this.setData({ mode: 'list', bonusReason: '', bonusPoints: 20 })
      this.loadData()
    } catch (error) {
      wx.showToast({ title: '暂时没能送出', icon: 'none' })
    }
  },
})
