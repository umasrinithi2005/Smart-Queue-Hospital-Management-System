import { createClient } from '@supabase/supabase-js';

let cachedClient = null;
let cachedKeySignature = '';

/**
 * Resolve or initialize the shared @supabase/supabase-js browser client.
 */
export function getSupabaseClient(runtimeConfig = null) {
  const url = (
    import.meta.env.VITE_SUPABASE_URL ||
    runtimeConfig?.url ||
    ''
  ).replace(/\/+$/, '');
  const publishableKey =
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    runtimeConfig?.publishableKey ||
    '';

  if (!url || !publishableKey) {
    return null;
  }

  const signature = `${url}|${publishableKey}`;
  if (!cachedClient || cachedKeySignature !== signature) {
    cachedClient = createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedKeySignature = signature;
  }

  return cachedClient;
}

/**
 * Synchronize the Express-bridged Supabase Auth session into the browser Supabase client
 * so supabase.functions.invoke("queue-agent", ...) uses the logged-in user's session.
 */
export async function syncSupabaseSession(session, runtimeConfig = null) {
  const client = getSupabaseClient(runtimeConfig);
  if (!client || !session?.access_token) return null;

  try {
    await client.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token || '',
    });
  } catch (err) {
    console.warn('Unable to sync Supabase browser session:', err?.message);
  }
  return client;
}

/**
 * Clear the browser Supabase client session on logout.
 */
export async function clearSupabaseSession() {
  if (!cachedClient) return;
  try {
    await cachedClient.auth.signOut();
  } catch {
    // Ignore sign-out errors on cleanup
  }
}
