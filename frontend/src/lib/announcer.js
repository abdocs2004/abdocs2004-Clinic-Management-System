let audioCtx = null;
const queue = [];
let speaking = false;

function getAudioCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  return audioCtx;
}

export function unlock() {
  const ctx = getAudioCtx();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export function chime() {
  return new Promise((resolve) => {
    const ctx = getAudioCtx();
    if (!ctx) { resolve(); return; }
    try {
      const now = ctx.currentTime;
      const playTone = (freq, start, dur) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.2, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      playTone(660, now, 0.18);
      playTone(880, now + 0.2, 0.25);
      setTimeout(resolve, 480);
    } catch {
      resolve();
    }
  });
}

export function listVoices() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return [];
  return window.speechSynthesis.getVoices();
}

export function hasArabicVoice() {
  return listVoices().some((v) => v.lang?.toLowerCase().startsWith('ar'));
}

export function waitForVoices(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const current = listVoices();
    if (current.length > 0 || typeof window === 'undefined' || !window.speechSynthesis) {
      resolve(current);
      return;
    }
    const done = () => {
      window.speechSynthesis.removeEventListener('voiceschanged', done);
      resolve(listVoices());
    };
    window.speechSynthesis.addEventListener('voiceschanged', done);
    setTimeout(done, timeoutMs);
  });
}

export function speak(text) {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) { resolve(); return; }
    const voices = listVoices();
    const arVoice = voices.find((v) => v.lang?.toLowerCase().startsWith('ar'));
    if (!arVoice) { resolve(); return; }

    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.voice = arVoice;
      utter.lang = arVoice.lang;
      utter.rate = 0.95;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

async function processQueue() {
  if (speaking) return;
  speaking = true;
  while (queue.length > 0) {
    const { code, roomName } = queue.shift();
    await waitForVoices();
    await chime();
    if (hasArabicVoice()) {
      const parts = String(code || '').split('-');
      const spokenCode = parts.length === 2 ? `${parts[0]} ${Number(parts[1])}` : code;
      const roomPart = roomName ? `، التوجه إلى ${roomName}` : '';
      const text = `على رقم ${spokenCode}${roomPart}`;
      await speak(text);
      await speak(text);
    }
  }
  speaking = false;
}

export function announceCall({ code, roomName }) {
  queue.push({ code, roomName });
  processQueue();
}
