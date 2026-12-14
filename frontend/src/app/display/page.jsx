'use client';
import { Suspense, useState, useEffect, useRef, useCallback } from 'react';
import { BRAND } from '@/lib/brand';
import { useSearchParams } from 'next/navigation';
import { unlock, announceCall, hasArabicVoice, waitForVoices } from '../../lib/announcer';
import MediaStage from './MediaStage';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

function DisplayContent() {
  const searchParams = useSearchParams();
  const key = searchParams.get('key') || '';
  const debug = searchParams.get('debug') === '1';

  const [started, setStarted] = useState(false);
  const [invalid, setInvalid] = useState(!key);
  const [state, setState] = useState({ clinicName: BRAND.name, calls: [], waiting: [], mediaVersion: '', config: {} });
  const [clock, setClock] = useState('');
  const [connStatus, setConnStatus] = useState('reconnecting'); // 'connected' | 'reconnecting' | 'polling'
  const [pulseId, setPulseId] = useState(null);
  const [bannerCall, setBannerCall] = useState(null);
  const [mediaVersion, setMediaVersion] = useState('');
  const [noArabicVoice, setNoArabicVoice] = useState(false);

  const seenRef = useRef(new Set());
  const initialLoadedRef = useRef(false);

  const markSeen = useCallback((announceId) => {
    if (!announceId) return;
    seenRef.current.add(announceId);
    try {
      const arr = Array.from(seenRef.current).slice(-100);
      sessionStorage.setItem('clinicDisplaySeen', JSON.stringify(arr));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('clinicDisplaySeen') || '[]');
      if (Array.isArray(saved)) saved.forEach((id) => seenRef.current.add(id));
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);

  const fetchState = useCallback(async () => {
    if (!key) { setInvalid(true); return; }
    try {
      const res = await fetch(`${API_URL}/display/state?key=${encodeURIComponent(key)}`);
      if (res.status === 403) { setInvalid(true); return; }
      const json = await res.json();
      if (json?.data) {
        setState(json.data);
        if (json.data.mediaVersion) setMediaVersion(json.data.mediaVersion);
        setInvalid(false);
        if (!initialLoadedRef.current) {
          initialLoadedRef.current = true;
          (json.data.calls || []).forEach((c) => markSeen(c.announceId));
        }
      }
    } catch { /* ignore */ }
  }, [key, markSeen]);

  useEffect(() => {
    if (!key) { setInvalid(true); return; }
    fetchState();

    let abortCtrl = new AbortController();
    let retryTimer = null;
    let pollTimer = null;
    let retryDelay = 1000;
    let stopped = false;

    const startPoll = () => {
      if (pollTimer) return;
      setConnStatus('polling');
      pollTimer = setInterval(fetchState, 5000);
    };
    const stopPoll = () => {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    };

    const connectStream = async () => {
      if (stopped) return;
      abortCtrl = new AbortController();
      setConnStatus('reconnecting');
      try {
        const res = await fetch(`${API_URL}/display/stream?key=${encodeURIComponent(key)}`, { signal: abortCtrl.signal });
        if (res.status === 403) { setInvalid(true); return; }
        if (!res.ok || !res.body) throw new Error('Stream error');

        stopPoll();
        retryDelay = 1000;
        setConnStatus('connected');

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';
          for (const block of blocks) {
            const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            try {
              const ev = JSON.parse(dataLine.slice(6));
              if (ev.type === 'call') {
                fetchState();
                if (ev.announceId && !seenRef.current.has(ev.announceId)) {
                  markSeen(ev.announceId);
                  setPulseId(ev.announceId);
                  setBannerCall(ev);
                  setTimeout(() => {
                    setPulseId((cur) => (cur === ev.announceId ? null : cur));
                    setBannerCall((cur) => (cur?.announceId === ev.announceId ? null : cur));
                  }, 8000);
                  if (started) announceCall({ code: ev.code, roomName: ev.roomName });
                }
              } else if (ev.type === 'state-changed') {
                fetchState();
              } else if (ev.type === 'media-changed') {
                setMediaVersion(ev.version || String(Date.now()));
              }
            } catch { /* ignore */ }
          }
        }
        throw new Error('Stream closed');
      } catch (err) {
        if (stopped || err?.name === 'AbortError') return;
        startPoll();
        const delay = retryDelay;
        retryDelay = Math.min(15000, retryDelay * 2);
        retryTimer = setTimeout(connectStream, delay);
      }
    };

    connectStream();
    return () => {
      stopped = true;
      abortCtrl.abort();
      if (retryTimer) clearTimeout(retryTimer);
      stopPoll();
    };
  }, [key, fetchState, markSeen, started]);

  const handleStart = async () => {
    unlock();
    await waitForVoices();
    setNoArabicVoice(!hasArabicVoice());
    setStarted(true);
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      if (navigator.wakeLock?.request) {
        await navigator.wakeLock.request('screen');
      }
    } catch { /* ignore */ }
  };

  useEffect(() => {
    const startMs = Date.now();
    const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
    const t = setInterval(() => {
      if (Date.now() - startMs < TWELVE_HOURS_MS) return;
      const hasCalls = (state.calls || []).length > 0;
      const speaking = typeof window !== 'undefined' && window.speechSynthesis?.speaking;
      if (!hasCalls && !bannerCall && !speaking) {
        window.location.reload();
      }
    }, 60 * 1000);
    return () => clearInterval(t);
  }, [state.calls, bannerCall]);

  if (invalid) {
    return (
      <div style={{ minHeight: '100vh', background: '#0f172a', color: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 32, textAlign: 'center' }}>
        <h1 style={{ fontSize: '3vw' }}>رابط الشاشة غير صالح. أنشئ رابطًا جديدًا من لوحة الإدارة</h1>
      </div>
    );
  }

  const calls = (state.calls || []).slice(0, 6);
  const displayConfig = state.config || {};
  const showWaiting = displayConfig.showWaitingCounts !== false;
  const callsSide = displayConfig.callsSide === 'left' ? 'left' : 'right';

  return (
    <div style={{ minHeight: '100vh', height: '100vh', background: '#0b1120', color: '#f8fafc', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '1.5vh 2.5vw', position: 'relative', overflow: 'hidden' }}>
      {!started && (
        <div onClick={handleStart} style={{ position: 'fixed', inset: 0, background: 'rgba(11,17,32,0.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 100, cursor: 'pointer' }}>
          <h1 style={{ fontSize: '4vw', marginBottom: '2vh' }}>{state.clinicName}</h1>
          <button type="button" className="btn btn-primary" style={{ fontSize: '2.2vw', padding: '18px 40px', borderRadius: 12 }}>
            اضغط للبدء وتفعيل الصوت
          </button>
        </div>
      )}

      {bannerCall && (
        <div style={{
          position: 'fixed',
          top: '3vh',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 80,
          background: 'linear-gradient(135deg, #1e3a8a, #0f172a)',
          border: '4px solid #38bdf8',
          borderRadius: 20,
          padding: '2.5vh 5vw',
          textAlign: 'center',
          boxShadow: '0 20px 60px rgba(0,0,0,0.65)',
          minWidth: '50vw'
        }}>
          <div style={{ fontSize: '6vw', fontWeight: 900, color: '#fbbf24', lineHeight: 1.05 }}>{bannerCall.code}</div>
          <div style={{ fontSize: '2.6vw', fontWeight: 700, color: '#f8fafc', marginTop: '0.8vh' }}>
            {bannerCall.roomName ? `التوجه إلى ${bannerCall.roomName}` : 'التوجه إلى العيادة'}
          </div>
        </div>
      )}

      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #1e293b', paddingBottom: '1vh', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ width: 12, height: 12, borderRadius: '50%', background: connStatus === 'connected' ? '#22c55e' : connStatus === 'polling' ? '#f97316' : '#eab308' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: '1vw' }}><img src={BRAND.logo} alt="" style={{ height: '5vw', width: 'auto', borderRadius: 6, background: '#fff' }} /><h1 style={{ fontSize: '2.2vw', fontWeight: 700, margin: 0 }}>{state.clinicName}</h1></div>
        </div>
        <div style={{ fontSize: '2vw', fontWeight: 600, color: '#38bdf8' }}>{clock}</div>
      </header>

      <main style={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: calls.length === 0 ? 'column' : (callsSide === 'left' ? 'row' : 'row-reverse'),
        gap: '2vw',
        padding: '1.5vh 0'
      }}>
        <div style={{ flex: calls.length === 0 ? 1 : '0 0 60%', minHeight: 0, height: '100%' }}>
          <MediaStage
            displayKey={key}
            mediaVersion={mediaVersion}
            clinicName={state.clinicName}
            clock={clock}
            config={displayConfig}
            debug={debug}
          />
        </div>

        {calls.length > 0 && (
          <div style={{ flex: '0 0 38%', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
            <h2 style={{ fontSize: '1.8vw', color: '#94a3b8', margin: '0 0 1.2vh 0' }}>الآن ينادى</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2vh', overflowY: 'auto' }}>
              {calls.map((c, idx) => {
                const isNewest = idx === 0 || c.announceId === pulseId;
                return (
                  <div key={c.announceId} style={{
                    background: isNewest ? '#1e3a8a' : '#1e293b',
                    border: isNewest ? '3px solid #38bdf8' : '1px solid #334155',
                    borderRadius: 14,
                    padding: '1.5vh 1.5vw',
                    textAlign: 'center',
                    boxShadow: isNewest ? '0 0 24px rgba(56,189,248,0.3)' : 'none'
                  }}>
                    <div style={{ fontSize: '3.8vw', fontWeight: 800, color: '#fbbf24', lineHeight: 1.05 }}>{c.code}</div>
                    <div style={{ fontSize: '1.6vw', fontWeight: 600, marginTop: '0.5vh' }}>
                      {c.roomName ? `التوجه إلى ${c.roomName}` : 'التوجه إلى العيادة'}
                    </div>
                    <div style={{ fontSize: '1.2vw', color: '#cbd5e1', marginTop: '0.3vh' }}>{c.specialtyName}</div>
                  </div>
                );
              })}
            </div>
            {noArabicVoice && started && (
              <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: '1vw', marginTop: '0.8vh' }}>تنبيه: لم يُعثر على صوت عربي في هذا المتصفح، سيتم تشغيل النغمة فقط.</p>
            )}
          </div>
        )}
      </main>

      {showWaiting && (
        <footer style={{ borderTop: '2px solid #1e293b', paddingTop: '1vh', display: 'flex', gap: '1.5vw', flexWrap: 'wrap', alignItems: 'center', flexShrink: 0 }}>
          <span style={{ fontSize: '1.3vw', color: '#94a3b8' }}>في الانتظار:</span>
          {(state.waiting || []).map((w) => (
            <div key={w.specialtyName} style={{ background: '#1e293b', padding: '0.6vh 1.2vw', borderRadius: 10, fontSize: '1.3vw' }}>
              <span>{w.specialtyName}: </span>
              <b style={{ color: '#38bdf8' }}>{w.count}</b>
            </div>
          ))}
        </footer>
      )}
    </div>
  );
}

export default function DisplayPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: '#0b1120', color: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>جارٍ التحميل...</div>}>
      <DisplayContent />
    </Suspense>
  );
}
