function otherRole(role) {
  return role === 'me' ? 'ta' : 'me'
}

function resolvePerformerRole(choice, currentPartner) {
  if (!currentPartner || !['me', 'ta'].includes(currentPartner.role)) return ''
  return choice === 'self' ? currentPartner.role : otherRole(currentPartner.role)
}

function getPartnerName(role, partners) {
  const partner = (partners || []).find((item) => item.role === role)
  return partner ? partner.name : ''
}

function buildTaskParticipantLabels(task, partners) {
  return {
    performerName: getPartnerName(task.performerRole, partners),
    confirmerName: getPartnerName(task.confirmerRole, partners),
  }
}

function buildPerformerChoices(currentPartner, partners) {
  const selfRole = currentPartner && currentPartner.role
  const partnerRole = otherRole(selfRole)
  return [
    { key: 'self', role: selfRole, label: `${getPartnerName(selfRole, partners)}来完成` },
    { key: 'partner', role: partnerRole, label: `${getPartnerName(partnerRole, partners)}来完成` },
  ]
}

function decorateTasks(tasks, partners) {
  return (tasks || []).map((task) => ({
    ...task,
    ...buildTaskParticipantLabels(task, partners),
    canAdjustAssignment: task.status !== 'confirmed',
  }))
}

module.exports = {
  otherRole,
  resolvePerformerRole,
  buildTaskParticipantLabels,
  buildPerformerChoices,
  decorateTasks,
}
