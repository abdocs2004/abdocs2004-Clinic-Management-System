import { getToken } from './api';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

const subscribers = new Set();
const statusListeners = new Set();
let currentStatus = 'disconnected'; // 'connected' | 'reconnecting' | 'polling' | 'disconnected'
let abortCtrl = null;
let retryTimer = null;
let pollTimer = null;
let watchdogTimer = null;
let retryDelay = 1000;

function setStatus(next) {
  currentStatus = next;
  for (const cb of statusListeners) {
    try { cb(next); } catch { /* ignore */ }
  }
}

function notifyEvent(event) {
  for (const cb of subscribers) {
    try { cb(event); } catch { /* ignore */ }
  }
}

function startPolling() {
  if (pollTimer) return;
  setStatus('polling');
  pollTimer = setInterval(() => {
    notifyEvent({ type: 'poll' });
  }, 10000);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function resetWatchdog() {
  if (watchdogTimer) clearTimeout(watchdogTimer);
  watchdogTimer = setTimeout(() => {
    if (abortCtrl) abortCtrl.abort();
  }, 75000);
}

async function connect() {
  if (typeof window === 'undefined' || subscribers.size === 0) return;
  const token = getToken();
  if (!token) { setStatus('disconnected'); return; }

  abortCtrl = new AbortController();
  setStatus(retryDelay > 1000 ? 'reconnecting' : 'connected');
  resetWatchdog();

  try {
    const res = await fetch(`${API_URL}/events/stream`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: abortCtrl.signal
    });

    if (res.status === 401) {
      localStorage.removeItem('clinicToken');
      localStorage.removeItem('clinicUser');
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login?expired=1';
      }
      return;
    }

    if (!res.ok || !res.body) {
      throw new Error(`SSE HTTP ${res.status}`);
    }

    stopPolling();
    retryDelay = 1000;
    setStatus('connected');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      resetWatchdog();
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
        if (dataLine) {
          try {
            const event = JSON.parse(dataLine.slice(6));
            notifyEvent(event);
          } catch { /* ignore */ }
        }
      }
    }
    throw new Error('SSE stream ended');
  } catch (err) {
    if (err?.name === 'AbortError' && subscribers.size === 0) return;
    startPolling();
    if (subscribers.size > 0) {
      const delay = retryDelay;
      retryDelay = Math.min(15000, retryDelay * 2);
      retryTimer = setTimeout(connect, delay);
    }
  }
}

function handleVisibility() {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible' && subscribers.size > 0) {
    notifyEvent({ type: 'poll' });
  }
}

export function subscribeRealtime(onEvent) {
  subscribers.add(onEvent);
  if (subscribers.size === 1) {
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', handleVisibility);
    connect();
  }
  return () => {
    subscribers.delete(onEvent);
    if (subscribers.size === 0) {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', handleVisibility);
      if (abortCtrl) abortCtrl.abort();
      if (retryTimer) clearTimeout(retryTimer);
      if (watchdogTimer) clearTimeout(watchdogTimer);
      stopPolling();
      setStatus('disconnected');
    }
  };
}

export function subscribeRealtimeStatus(cb) {
  statusListeners.add(cb);
  cb(currentStatus);
  return () => statusListeners.delete(cb);
}
