import { createClient } from '@supabase/supabase-js'

export function getBearerToken(req) {
  const header = req.headers?.authorization || req.headers?.Authorization || ''
  if (typeof header !== 'string') return null
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

export function getPublicSupabaseConfig() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!url || !anonKey) return null
  return { url, anonKey }
}

export function getAdminSupabaseClient() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) return null
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

/**
 * Verify that the bearer token belongs to an approved guard currently on shift
 * for the given societyId.
 */
export async function verifyOnShiftGuard(token, societyId) {
  const config = getPublicSupabaseConfig()
  if (!config) {
    return {
      ok: false,
      status: 500,
      error: 'Server auth configuration is missing.',
    }
  }

  const userClient = createClient(config.url, config.anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const { data: userData, error: userError } = await userClient.auth.getUser(token)
  if (userError || !userData?.user) {
    return {
      ok: false,
      status: 401,
      error: 'Please sign in again to continue.',
    }
  }

  if (!societyId) {
    return {
      ok: false,
      status: 400,
      error: 'Society ID is required.',
    }
  }

  const { data: membership, error: membershipError } = await userClient
    .from('memberships')
    .select('society_id, role, status')
    .eq('user_id', userData.user.id)
    .eq('society_id', societyId)
    .eq('role', 'guard')
    .eq('status', 'approved')
    .maybeSingle()

  if (membershipError) {
    return {
      ok: false,
      status: 500,
      error: 'Could not verify guard membership.',
    }
  }

  if (!membership) {
    return {
      ok: false,
      status: 403,
      error: 'Only approved guards of this society can verify visitor OTPs.',
    }
  }

  const { data: onShift, error: shiftError } = await userClient.rpc('is_guard_on_shift', {
    p_society_id: societyId,
  })

  if (shiftError) {
    return {
      ok: false,
      status: 500,
      error: 'Could not verify shift status.',
    }
  }

  if (!onShift) {
    return {
      ok: false,
      status: 403,
      error: 'Only the guard currently on shift can verify visitor OTP.',
    }
  }

  return {
    ok: true,
    user: userData.user,
  }
}
