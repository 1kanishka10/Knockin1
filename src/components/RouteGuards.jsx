import { Navigate } from 'react-router-dom'
import { getDefaultRouteForUser, useAuth } from '../context/authHelpers.js'
import { useLanguage } from '../context/languageHelpers.js'

function AuthLoading() {
  const { t } = useLanguage()
  return (
    <main className="h-dvh w-full bg-[#F3F7FB] flex flex-col items-center justify-center gap-3 px-6">
      <div
        aria-hidden="true"
        className="h-7 w-7 rounded-full border-2 border-[#CFE0F0] border-t-[#0B1F3A] animate-spin"
      />
      <p className="text-xs font-medium text-[#475E7B]">{t('common.loadingAccount')}</p>
    </main>
  )
}

function AuthError({ message, onRetry }) {
  const { t, trErr } = useLanguage()
  return (
    <main className="h-dvh w-full bg-[#F3F7FB] p-5 flex flex-col items-center justify-center">
      <div className="w-full rounded-2xl bg-white border border-[#CFE0F0] p-5 shadow-xs flex flex-col gap-4">
        <h1 className="text-lg font-bold text-[#0B1F3A]">{t('brand.name')}</h1>
        <p
          role="alert"
          className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
        >
          {trErr(message)}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 w-full rounded-xl bg-[#0B1F3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#153055] transition focus-ring"
        >
          {t('common.retry')}
        </button>
      </div>
    </main>
  )
}

function useGuardState() {
  const { user, loading, error, refreshUser } = useAuth()
  return { user, loading, error, refreshUser }
}

/**
 * Login route: redirects signed-in users to their membership landing route.
 */
export function PublicOnlyRoute({ children }) {
  const { user, loading, error, refreshUser } = useGuardState()
  if (loading) return <AuthLoading />
  if (error) return <AuthError message={error} onRetry={refreshUser} />
  if (user) return <Navigate to={getDefaultRouteForUser(user)} replace />
  return children
}

/**
 * Routes accessible only to signed-in users with no membership yet.
 */
export function NoMembershipRoute({ children }) {
  const { user, loading, error, refreshUser } = useGuardState()
  if (loading) return <AuthLoading />
  if (error) return <AuthError message={error} onRetry={refreshUser} />
  if (!user) return <Navigate to="/login" replace />
  if (user.membershipStatus) return <Navigate to={getDefaultRouteForUser(user)} replace />
  return children
}

/**
 * JoinSociety route: accessible to users with no membership OR a rejected membership (re-apply).
 */
export function JoinSocietyRoute({ children }) {
  const { user, loading, error, refreshUser } = useGuardState()
  if (loading) return <AuthLoading />
  if (error) return <AuthError message={error} onRetry={refreshUser} />
  if (!user) return <Navigate to="/login" replace />
  if (user.membershipStatus && user.membershipStatus !== 'rejected') {
    return <Navigate to={getDefaultRouteForUser(user)} replace />
  }
  return children
}

/**
 * PendingApproval route: accessible only to pending or rejected members.
 */
export function PendingOrRejectedRoute({ children }) {
  const { user, loading, error, refreshUser } = useGuardState()
  if (loading) return <AuthLoading />
  if (error) return <AuthError message={error} onRetry={refreshUser} />
  if (!user) return <Navigate to="/login" replace />
  if (user.membershipStatus !== 'pending' && user.membershipStatus !== 'rejected') {
    return <Navigate to={getDefaultRouteForUser(user)} replace />
  }
  return children
}

/**
 * Approved role route: blocks unauthenticated, unapproved, and wrong-role users.
 */
export function RoleRoute({ allowedRole, children }) {
  const { user, loading, error, refreshUser } = useGuardState()
  if (loading) return <AuthLoading />
  if (error) return <AuthError message={error} onRetry={refreshUser} />
  if (!user) return <Navigate to="/login" replace />
  if (user.membershipStatus !== 'approved' || user.role !== allowedRole) {
    return <Navigate to={getDefaultRouteForUser(user)} replace />
  }
  return children
}
