'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

/**
 * Waiting-room media. Timeline (repeats forever):
 *   video 1 (N minutes, looped if shorter) → video 2 (N minutes) → … → image carousel (M minutes) → …
 * Images slide horizontally like a carousel, each for its own duration.
 */
export default function MediaStage({ displayKey, mediaVersion, clinicName, clock, config = {}, debug = false }) {
  const [items, setItems] = useState([]);
  const [segIndex, setSegIndex] = useState(0);
  const [slide, setSlide] = useState(0);
  const [errorTitle, setErrorTitle] = useState('');
  const segTimerRef = useRef(null);
  const slideTimerRef = useRef(null);
  const videoRef = useRef(null);

  const fit = config.fit === 'cover' ? 'cover' : 'contain';
  const idleMessage = config.idleMessage || 'أهلًا بكم';
  const videoMs = Math.max(1, Number(config.videoSlotMinutes) || 5) * 60 * 1000;
  const imageMs = Math.max(0, Number(config.imageBlockMinutes ?? 2)) * 60 * 1000;

  const urlOf = useCallback(
    (it) => `${API_URL}/display/media/file/${it.id}?key=${encodeURIComponent(displayKey)}&v=${it.v}`,
    [displayKey]
  );

  const fetchPlaylist = useCallback(async () => {
    if (!displayKey) return;
    try {
      const res = await fetch(`${API_URL}/display/media/playlist?key=${encodeURIComponent(displayKey)}`);
      if (!res.ok) return;
      const json = await res.json();
      setItems(json?.data?.items || []);
      setSegIndex(0);
      setSlide(0);
    } catch {
      // network error: keep what is playing
    }
  }, [displayKey]);

  useEffect(() => { fetchPlaylist(); }, [fetchPlaylist, mediaVersion]);

  // Build the timeline: every video gets one slot, images are grouped in one carousel block.
  const segments = useMemo(() => {
    const videos = items.filter((i) => i.type === 'VIDEO');
    const images = items.filter((i) => i.type === 'IMAGE');
    const list = videos.map((v) => ({ kind: 'video', item: v, ms: videoMs }));
    if (images.length && (!videos.length || imageMs > 0)) {
      list.push({ kind: 'carousel', images, ms: videos.length ? imageMs : 0 });
    }
    return list;
  }, [items, videoMs, imageMs]);

  const seg = segments.length ? segments[segIndex % segments.length] : null;
  const next = useCallback(() => {
    setSlide(0);
    setSegIndex((i) => (segments.length ? (i + 1) % segments.length : 0));
  }, [segments.length]);

  // Segment timer: a video (or the carousel block) ends after its slot, even if the file is shorter/longer.
  useEffect(() => {
    clearTimeout(segTimerRef.current);
    if (!seg || segments.length <= 1 || !seg.ms) return undefined;
    segTimerRef.current = setTimeout(next, seg.ms);
    return () => clearTimeout(segTimerRef.current);
  }, [seg, segIndex, segments.length, next]);

  // Carousel: move to the next image after the current image's duration.
  const images = seg?.kind === 'carousel' ? seg.images : null;
  useEffect(() => {
    clearTimeout(slideTimerRef.current);
    if (!images || images.length <= 1) return undefined;
    const sec = Math.max(3, Math.min(120, images[slide % images.length]?.durationSec || 8));
    slideTimerRef.current = setTimeout(() => setSlide((s) => (s + 1) % images.length), sec * 1000);
    return () => clearTimeout(slideTimerRef.current);
  }, [images, slide]);

  // Preload the next video and the images so transitions are smooth.
  useEffect(() => {
    if (!displayKey || !segments.length) return undefined;
    const nextSeg = segments[(segIndex + 1) % segments.length];
    if (nextSeg?.kind === 'video') {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.src = urlOf(nextSeg.item);
      return () => { v.removeAttribute('src'); v.load(); };
    }
    if (nextSeg?.kind === 'carousel') nextSeg.images.forEach((im) => { const i = new Image(); i.src = urlOf(im); });
    return undefined;
  }, [segments, segIndex, displayKey, urlOf]);

  // A broken file is skipped quickly instead of freezing the screen.
  const onBroken = (title) => {
    setErrorTitle(title || 'وسيط');
    setTimeout(() => { setErrorTitle(''); if (segments.length > 1) next(); }, 2000);
  };

  if (!seg) {
    return (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 32, background: 'radial-gradient(circle at center, #1e293b 0%, #0b1120 75%)', borderRadius: 16 }}>
        <div style={{ fontSize: '4vw', fontWeight: 800, color: '#f8fafc', marginBottom: '1.5vh' }}>{clinicName}</div>
        <div style={{ fontSize: '2.2vw', color: '#38bdf8', marginBottom: '2vh' }}>{idleMessage}</div>
        <div style={{ fontSize: '3vw', fontWeight: 700, color: '#fbbf24' }}>{clock}</div>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', borderRadius: 16, background: '#000' }}>
      {seg.kind === 'video' ? (
        <video
          ref={videoRef}
          key={`${segIndex}-${seg.item.id}-${seg.item.v}`}
          src={urlOf(seg.item)}
          muted
          playsInline
          autoPlay
          loop
          onError={() => onBroken(seg.item.title)}
          style={{ width: '100%', height: '100%', objectFit: fit }}
        />
      ) : (
        <div dir="ltr" style={{ display: 'flex', width: '100%', height: '100%', transform: `translateX(-${(slide % seg.images.length) * 100}%)`, transition: 'transform 900ms ease-in-out' }}>
          {seg.images.map((im) => (
            <div key={im.id} style={{ flex: '0 0 100%', height: '100%' }}>
              <img src={urlOf(im)} alt={im.title || ''} onError={() => onBroken(im.title)} style={{ width: '100%', height: '100%', objectFit: fit }} />
            </div>
          ))}
        </div>
      )}

      {seg.kind === 'carousel' && seg.images.length > 1 && (
        <div dir="ltr" style={{ position: 'absolute', bottom: 14, left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: 8 }}>
          {seg.images.map((im, i) => (
            <span key={im.id} style={{ width: 10, height: 10, borderRadius: '50%', background: i === slide % seg.images.length ? '#fff' : 'rgba(255,255,255,0.4)' }} />
          ))}
        </div>
      )}

      {errorTitle && (
        <div style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(15,23,42,0.78)', color: '#cbd5e1', padding: '6px 12px', borderRadius: 8, fontSize: 13, zIndex: 20 }}>
          تعذّر تحميل: {errorTitle}
        </div>
      )}

      {debug && (
        <div dir="ltr" style={{ position: 'absolute', top: 10, left: 10, background: 'rgba(0,0,0,0.8)', color: '#e2e8f0', padding: '8px 12px', borderRadius: 8, fontSize: 12, fontFamily: 'monospace', zIndex: 30 }}>
          <div>segments: {segments.length} | seg: {segIndex % segments.length} ({seg.kind})</div>
          <div>slot: {Math.round(seg.ms / 1000)}s | slide: {seg.kind === 'carousel' ? slide % seg.images.length : '-'}</div>
        </div>
      )}
    </div>
  );
}
