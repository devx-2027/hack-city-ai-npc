import { Howler } from 'howler';

// Initialize Howler global audio context
Howler.volume(0.6);

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  return audioCtx;
}

export function playSfx(type: 'interact' | 'message' | 'alert') {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  const now = ctx.currentTime;
  if (type === 'interact') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.start(now);
    osc.stop(now + 0.14);
  } else if (type === 'message') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.09);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.start(now);
    osc.stop(now + 0.1);
  } else {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.15);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}

// Pre-warm voices list for desktop/laptop browsers where getVoices() loads asynchronously
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    window.speechSynthesis.getVoices();
  };
}

export function speakNpcText(
  text: string,
  pitch = 1.0,
  rate = 1.0,
  enabled = true,
  gender: 'male' | 'female' = 'female'
) {
  if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const utter = new SpeechSynthesisUtterance(text);

  const isHindi = /[\u0900-\u097F]/.test(text);
  const voices = window.speechSynthesis.getVoices();
  const genderPattern =
    gender === 'female'
      ? /female|woman|samantha|victoria|karen|zira|heera|kalpana|lekha|aditi|neerja|swara|aria|jenny/i
      : /male|man|daniel|david|alex|rishi|prabhat|hemant|madhur|guy|ryan|christopher/i;

  let matchedGenderVoice = false;
  if (isHindi) {
    const hiVoices = voices.filter((v) => v.lang.startsWith('hi'));
    const byName = hiVoices.find((v) => genderPattern.test(v.name));
    if (byName) {
      utter.voice = byName;
      matchedGenderVoice = true;
    } else if (hiVoices.length > 1) {
      utter.voice = gender === 'female' ? hiVoices[0] : hiVoices[1];
    } else if (hiVoices[0]) {
      utter.voice = hiVoices[0];
    }
    utter.lang = utter.voice?.lang || 'hi-IN';
  } else {
    const enVoices = voices.filter((v) => v.lang.startsWith('en'));
    const byName = enVoices.find((v) => genderPattern.test(v.name));
    if (byName) {
      utter.voice = byName;
      matchedGenderVoice = true;
    } else if (enVoices.length > 1) {
      utter.voice = gender === 'female' ? enVoices[0] : enVoices[1];
    } else if (enVoices[0]) {
      utter.voice = enVoices[0];
    }
    utter.lang = utter.voice?.lang || 'en-US';
  }

  // If browser doesn't expose gendered voice names, use distinct pitch for male vs female
  if (matchedGenderVoice) {
    utter.pitch = gender === 'female' ? 1.05 : 0.92;
  } else {
    utter.pitch = gender === 'female' ? 1.18 : 0.78;
  }
  utter.rate = Math.max(0.95, Math.min(1.05, rate));
  utter.volume = 1.0;

  // Delay speak slightly after cancel() to avoid Chrome/desktop silent-drop bug
  if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
    window.speechSynthesis.cancel();
    setTimeout(() => window.speechSynthesis.speak(utter), 60);
  } else {
    window.speechSynthesis.speak(utter);
  }
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  );
}

export function startVoiceRecognition(
  onResult: (transcript: string) => void,
  onError: (err: string) => void,
  onEnd: () => void
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const SpeechRec =
    (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

  if (!SpeechRec) {
    onError('Speech recognition not supported in this browser.');
    return null;
  }

  const recognition = new SpeechRec();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
    const transcript = event.results?.[0]?.[0]?.transcript;
    if (transcript) onResult(transcript);
  };
  recognition.onerror = (event: { error: string }) => {
    onError(event.error || 'Voice recognition error');
  };
  recognition.onend = () => {
    onEnd();
  };

  recognition.start();
  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
}
