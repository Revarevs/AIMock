interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
  onstart: () => void;
  onaudiostart: () => void;
  onspeechstart: () => void;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
}

export type Recognizer = new () => Recognition;

const blocked = 'Microphone access blocked. Allow the microphone for this site and check Windows microphone privacy settings, then try again.';

// A permission prompt can remain unanswered indefinitely. A late grant must
// release the hardware without starting a new turn.
export function openMicrophone(
  signal: AbortSignal,
  ready: (stream: MediaStream) => void,
  fail: (reason: string) => void
) {
  if (signal.aborted) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    fail('Microphone access requires a supported browser on localhost or HTTPS.');
    return;
  }
  let expired = false;
  const timeout = setTimeout(() => {
    expired = true;
    fail('Still waiting for microphone access. Check the permission prompt beside the address bar, then try again.');
  }, 15000);
  signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
  const failed = (error: unknown) => {
    clearTimeout(timeout);
    if (signal.aborted || expired) return;
    const name = (error as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') fail(blocked);
    else if (name === 'NotFoundError') fail('No microphone found. Connect one and select it as the browser input.');
    else fail('The microphone could not open. Check your input device and close other apps using it.');
  };
  try {
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      clearTimeout(timeout);
      const release = () => stream.getTracks().forEach(track => track.stop());
      const track = stream.getAudioTracks()[0];
      if (signal.aborted || expired || !track || track.readyState !== 'live') {
        release();
        failed(new Error('Inactive microphone'));
        return;
      }
      signal.addEventListener('abort', release, { once: true });
      track.addEventListener('ended', () => {
        if (!signal.aborted) fail('The microphone disconnected. Reconnect it and try again.');
      }, { once: true, signal });
      ready(stream);
    }, failed);
  } catch (error) {
    failed(error);
  }
}

interface MicTurn {
  track?: MediaStreamTrack;
  retry?: () => void;
  coding: boolean;
  prefix: string;
  signal: AbortSignal;
  auto: () => boolean;
  update: (value: string) => void;
  submit: (value: string) => void;
  pause: (message: string) => void;
  setPhase: (phase: 'waiting' | 'listening' | 'finishing') => void;
}

const pauseMs = 2500;

export function listenForTurn(Recognize: Recognizer, turn: MicTurn) {
  const { coding, prefix, signal, auto, update, submit, pause, setPhase } = turn;
  if (signal.aborted) return;
  try {
    const mic = new Recognize();
    mic.continuous = true;
    mic.interimResults = true;
    mic.lang = /^en-/i.test(navigator.language) ? navigator.language : 'en-US';
    let timer: ReturnType<typeof setTimeout>;
    let ended = false;
    let pending = false;
    let started = false;
    let finishing = false;
    const clear = () => {
      clearTimeout(timer);
      pending = false;
    };
    const abortRecognition = () => {
      // Some engines throw when aborting a recognizer that never started.
      try { mic.abort(); } catch { /* No live recognition to stop. */ }
    };
    signal.addEventListener('abort', () => {
      clear();
      if (!ended) abortRecognition();
    }, { once: true });
    const timeout = () => {
      clear();
      timer = setTimeout(() => pause('Mic paused. You can resume or send your draft.'), 30000);
    };
    const activity = () => {
      if (signal.aborted || ended || finishing) return;
      started = true;
      timeout();
      setPhase('listening');
    };
    mic.onstart = mic.onaudiostart = mic.onspeechstart = activity;
    mic.onresult = event => {
      if (signal.aborted || ended) return;
      activity();
      // Results are a cumulative snapshot. Rebuild interim words instead of appending duplicates.
      const parts = Array.from(event.results);
      const speech = parts.map(r => r[0]?.transcript.trim()).filter(Boolean).join(' ');
      if (!speech) return;
      const value = [prefix, speech].filter(Boolean).join(coding ? '\n' : ' ');
      update(value);
      if (!finishing && !coding && auto() && parts.every(r => r.isFinal)) {
        clear();
        pending = true;
        setPhase('waiting');
        timer = setTimeout(() => {
          if (signal.aborted || !auto() || document.hidden) return;
          submit(value);
        }, pauseMs);
      }
    };
    const stalled = () => {
      if (signal.aborted || ended || started || finishing) return;
      ended = true;
      clear();
      abortRecognition();
      if (turn.retry) turn.retry();
      else pause('Microphone opened, but browser transcription did not start. Try Chrome or use another input method.');
    };
    mic.onerror = event => {
      if (signal.aborted || ended) return;
      if (!started && turn.retry && ['audio-capture', 'aborted'].includes(event.error)) return stalled();
      const reasons: Record<string, string> = {
        'not-allowed': blocked,
        'service-not-allowed': 'Browser speech recognition is disabled. Use Chrome or another input method.',
        'audio-capture': 'No microphone audio. Check the input device selected in your browser.',
        'no-speech': 'No speech detected. Check your microphone input, then try again.',
        'network': 'The browser could not reach its transcription service. Check your connection or use another input method.',
        'language-not-supported': 'This browser cannot transcribe the selected language.'
      };
      pause(reasons[event.error] || 'Voice input stopped. Your draft is still available.');
    };
    mic.onend = () => {
      if (signal.aborted || ended) return;
      if (!started && !finishing) return stalled();
      ended = true;
      if (!pending) pause(finishing ? '' : 'Mic stopped. Review your draft or start speaking again.');
    };
    timer = setTimeout(stalled, 5000);
    try {
      if (turn.track) mic.start(turn.track);
      else mic.start();
    } catch {
      stalled();
    }
    // Stop requests final words. Abort is reserved for cancellation, editing and teardown.
    return () => {
      if (signal.aborted || ended || !started || finishing) return pause('');
      finishing = true;
      clear();
      setPhase('finishing');
      timer = setTimeout(() => pause(''), 1800);
      try { mic.stop(); } catch { pause(''); }
    };
  } catch {
    pause('Could not start the microphone. You can still type.');
  }
}
