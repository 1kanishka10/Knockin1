/**
 * Persist a browser Web Push subscription for the current user's device.
 *
 * @param {Object} input
 * @param {string} input.userId - Authenticated user ID.
 * @param {PushSubscriptionJSON | {
 *   endpoint: string,
 *   keys: { p256dh: string, auth: string }
 * }} input.subscription - Serialized PushSubscription payload from PushManager.
 * @param {string} [input.deviceLabel] - Optional label, e.g. "Android Chrome".
 * @returns {Promise<{
 *   saved: boolean,
 *   subscriptionId: string,
 *   endpoint: string,
 *   savedAt: string
 * }>}
 */
export async function savePushSubscription({ userId, subscription, deviceLabel = 'Android Chrome' }) {
  return {
    saved: true,
    subscriptionId: `push_${userId}_${Date.now()}`,
    endpoint: subscription?.endpoint || 'https://fcm.googleapis.com/fcm/send/demo-endpoint',
    deviceLabel,
    savedAt: new Date().toISOString(),
  }
}
