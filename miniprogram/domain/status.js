const TASK_STATUS = {
  OPEN: 'open',
  SUBMITTED: 'submitted',
  CONFIRMED: 'confirmed',
  CANCELED: 'canceled',
}

const REWARD_ORDER_STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  COMPLETED: 'completed',
  CANCELED: 'canceled',
}

const POINT_EVENT_TYPE = {
  TASK_CONFIRMED: 'task_confirmed',
  BONUS_ENTRY: 'bonus_entry',
  REWARD_RESERVED: 'reward_reserved',
  REWARD_COMPLETED: 'reward_completed',
  REWARD_CANCELED: 'reward_canceled',
}

const labels = {
  bonusEntry: '今天夸夸 TA',
  ourPoints: '我们的积分',
  rewardReservedPoints: '待兑现',
  pointHistory: '积分明细',
}

module.exports = {
  TASK_STATUS,
  REWARD_ORDER_STATUS,
  POINT_EVENT_TYPE,
  labels,
}
