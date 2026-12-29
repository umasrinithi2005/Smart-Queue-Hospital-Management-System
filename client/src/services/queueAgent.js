import {
  FunctionsFetchError,
  FunctionsHttpError,
  FunctionsRelayError,
} from '@supabase/supabase-js';
import { getPublicHospitalInfo } from '../config/hospital';
import { DEPARTMENTS } from '../constants/departments';
import { getLocalTodayDateString } from '../utils/dateUtils';
import { getSupabaseClient, syncSupabaseSession } from './supabaseClient';

/**
 * Invoke the Supabase Edge Function "queue-agent" using supabase.functions.invoke
 * with the logged-in patient's Supabase session.
 * Separates (a) reachability/fetch failures, (b) HTTP status errors, and (c) model/tool errors.
 */
export async function sendQueueAgentMessage({
  messages,
  supabaseSession,
  supabaseConfig = null,
  confirmed = false,
  pendingAction = null,
  tappedAction = null,
  selectionContext = null,
}) {
  const supabase = getSupabaseClient(supabaseConfig);
  if (!supabase) {
    const err = new Error(
      'Supabase client configuration is missing (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).'
    );
    console.error('[QueueAgent Config Error]', err, null);
    throw err;
  }

  if (!supabaseSession?.access_token) {
    const err = new Error(
      'Your Supabase session is missing. Please log out and log in again.'
    );
    console.error('[QueueAgent Session Error]', err, null);
    throw err;
  }

  await syncSupabaseSession(supabaseSession, supabaseConfig);

  let timeZone = 'Asia/Kolkata';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    timeZone = 'Asia/Kolkata';
  }

  const { data, error } = await supabase.functions.invoke('queue-agent', {
    body: {
      messages,
      clientToday: getLocalTodayDateString(),
      clientTimeZone: timeZone,
      hospitalInfo: getPublicHospitalInfo(),
      departments: DEPARTMENTS,
      confirmed: Boolean(confirmed),
      pendingAction: pendingAction || null,
      tappedAction: tappedAction || null,
      selectionContext: selectionContext || null,
    },
    headers: {
      Authorization: `Bearer ${supabaseSession.access_token}`,
    },
  });

  if (error) {
    // Case (a): Request failed to reach the Edge Function
    if (error instanceof FunctionsFetchError) {
      console.error('[QueueAgent Reachability Error]', error, null);
      throw new Error(
        `Request failed to reach the Booking Assistant function (${error.message}). Check your network or verify "queue-agent" is deployed in Supabase.`
      );
    }

    // Case (b) & (c): Edge Function responded with HTTP error status (>= 400)
    if (error instanceof FunctionsHttpError) {
      const status = error.context?.status || 'Unknown';
      let responseBody = null;
      let rawText = '';

      try {
        rawText = await error.context.text();
        responseBody = rawText ? JSON.parse(rawText) : null;
      } catch {
        responseBody = rawText ? { raw: rawText } : null;
      }

      console.error('[QueueAgent HTTP Error]', { status, error, responseBody });

      const displayStatus = responseBody?.status || status;
      const baseMsg =
        responseBody?.error ||
        responseBody?.message ||
        responseBody?.raw ||
        error.message ||
        'Unknown HTTP error';
      const detailSuffix =
        responseBody?.details && responseBody.details !== baseMsg
          ? ` — ${responseBody.details}`
          : '';

      if (responseBody?.errorType === 'model_error') {
        throw new Error(`Model error (HTTP ${displayStatus}): ${baseMsg}${detailSuffix}`);
      }
      if (responseBody?.errorType === 'tool_error') {
        throw new Error(`Tool error (HTTP ${displayStatus}): ${baseMsg}${detailSuffix}`);
      }
      throw new Error(`HTTP ${displayStatus}: ${baseMsg}${detailSuffix}`);
    }

    // Case (c): Relay or runtime error
    if (error instanceof FunctionsRelayError) {
      console.error('[QueueAgent Relay Error]', error, data);
      throw new Error(`Supabase Edge Relay error: ${error.message}`);
    }

    console.error('[QueueAgent Unknown Invoke Error]', error, data);
    throw new Error(error.message || 'Booking Assistant invocation failed.');
  }

  if (data?.error) {
    console.error('[QueueAgent Model/Tool Payload Error]', data, data);
    const label = data.errorType === 'tool_error' ? 'Tool error' : 'Model error';
    throw new Error(`${label}: ${data.error}`);
  }

  return data;
}
