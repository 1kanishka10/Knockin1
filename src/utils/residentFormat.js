import { isPushSupported } from '../services/index.js'

export function formatHouseStatus(status, t) {
  switch (status) {
    case 'approved':
      return t('status.accepted')
    case 'rejected':
      return t('status.declined')
    case 'unexpected':
      return t('status.unexpectedLong')
    default:
      return t('status.waitingForResponse')
  }
}

export function getHouseStatusBadgeClass(status) {
  switch (status) {
    case 'approved':
      return 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
    case 'rejected':
      return 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
    case 'unexpected':
      return 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]'
    default:
      return 'bg-[#FFFBEB] text-[#92400E] border border-[#FDE68A]'
  }
}

export function getGateStatusBadgeClass(gateStatus) {
  switch (gateStatus) {
    case 'in':
      return 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
    case 'out':
      return 'bg-[#F3F7FB] text-[#475E7B] border border-[#CFE0F0]'
    default:
      return 'bg-[#EBF3FA] text-[#0B1F3A] border border-[#CFE0F0]'
  }
}

export function formatDateTime(value, lang = 'en') {
  if (!value) return ''
  try {
    const locale = lang === 'hi' ? 'hi-IN' : 'en-IN'
    return new Date(value).toLocaleString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    })
  } catch {
    return String(value)
  }
}

export function formatRelativeTime(value, lang = 'en') {
  if (!value) return ''
  const date = new Date(value)
  const diffMs = Date.now() - date.getTime()
  if (Number.isNaN(diffMs)) return String(value)

  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return lang === 'hi' ? 'अभी' : 'Just now'
  if (diffMin < 60) return lang === 'hi' ? `${diffMin} मि. पहले` : `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return lang === 'hi' ? `${diffHr} घं. पहले` : `${diffHr}h ago`
  return formatDateTime(value, lang)
}

/**
 * Check actual browser Notification permission AND active PushManager subscription.
 */
export async function checkPushState() {
  if (!isPushSupported()) {
    return { supported: false, permission: 'unsupported', hasSubscription: false }
  }
  const permission = Notification.permission
  if (permission !== 'granted') {
    return { supported: true, permission, hasSubscription: false }
  }
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    return { supported: true, permission, hasSubscription: Boolean(sub) }
  } catch {
    return { supported: true, permission, hasSubscription: false }
  }
}
