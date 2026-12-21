import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getApiKey } from '../data/gemini';
import { speakLine } from '../data/interviewSpeech';
import { listenForTurn, openMicrophone, type Recognizer } from '../data/interviewMic';
import { recordAnswer, recordingFormat } from '../data/recordAnswer';

const browser = window as Window & { SpeechRecognition?: Recognizer; webkitSpeechRecognition?: Recognizer };
const Recognize = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
type Phase = 'idle' | 'loading' | 'speaking' | 'permission' | 'opening' | 'retrying' |
  'listening' | 'waiting' | 'finishing' | 'recording' | 'recorded' | 'transcribing';

export function useInterviewVoice(coding: boolean, liveAI: boolean, send: (answer: string) => void) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [answer, setAnswer] = useState('');
  const [muted, setMuted] = useState(false);
  const [auto, setAuto] = useState(false);
  const [source, setSource] = useState('');
  const [notice, setNotice] = useState('');
  const [neural, setNeural] = useState(() => liveAI && Boolean(getApiKey()) && localStorage.getItem('interview_tts') !== 'browser');
  const current = useRef<AbortController | null>(null);
  const finishMic = useRef<(() => void) | undefined>(undefined);
  const handsFree = useRef(false);
  const draft = useRef('');
  const latestSend = useRef(send);
  useLayoutEffect(() => { latestSend.current = send; });

  function update(value: string) {
    draft.current = value;
    setAnswer(value);
  }

  function stop() {
    finishMic.current = undefined;
    current.current?.abort();
    current.current = null;
    setPhase('idle');
  }

  function begin() {
    stop();
    setNotice('');
    const action = new AbortController();
    current.current = action;
    return action.signal;
  }

  function setHandsFree(enabled: boolean) {
    handsFree.current = enabled;
    setAuto(enabled);
  }

  function pause(message = '') {
    stop();
    setHandsFree(false);
    setNotice(message);
  }

  useEffect(() => {
    const hide = () => {
      if (document.hidden) pause('Voice paused while you were away. Your draft is still here.');
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      current.current?.abort();
    };
  }, []);

  function listen() {
    if (!Recognize || document.hidden) return;
    const signal = begin();
    const prefix = draft.current.trim();
    setPhase('permission');
    openMicrophone(signal, stream => {
      const track = stream.getAudioTracks()[0];
      const recognize = (explicit: boolean) => {
        if (signal.aborted) return;
        setPhase(explicit ? 'opening' : 'retrying');
        const finish = listenForTurn(Recognize, {
          coding, prefix, signal, auto: () => handsFree.current, update, pause, setPhase,
          track: explicit ? track : undefined,
          retry: explicit ? () => {
            track.stop();
            // Retry with the browser's default input for engines that reject a supplied track.
            setPhase('retrying');
            const timer = setTimeout(() => recognize(false), 200);
            signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
          } : undefined,
          submit(value) {
            stop();
            latestSend.current(value);
          }
        });
        if (!signal.aborted) finishMic.current = finish;
      };
      recognize(true);
    }, pause);
  }

  function startClip() {
    if (document.hidden || !liveAI || !getApiKey()) return;
    const signal = begin();
    setHandsFree(false);
    const prefix = draft.current.trim();
    setPhase('permission');
    openMicrophone(signal, stream => {
      recordAnswer(stream, getApiKey(), signal, {
        recording(finish) { finishMic.current = finish; setPhase('recording'); },
        ready() { setPhase('recorded'); },
        transcribing() { setPhase('transcribing'); },
        done(text) {
          update([prefix, text].filter(Boolean).join(coding ? '\n' : ' '));
          pause('Transcript ready. Review it before submitting.');
        },
        fail: pause
      });
    }, pause);
  }

  function handOff(signal: AbortSignal) {
    if (signal.aborted) return;
    setPhase('idle');
    if (!handsFree.current || draft.current) return;
    // Let the last syllable clear the speakers before opening the microphone.
    const timer = setTimeout(() => {
      if (!signal.aborted && handsFree.current && !document.hidden) listen();
    }, 350);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  }

  async function play(text: string, useGemini = neural, silent = muted) {
    if (document.hidden) return;
    const signal = begin();
    if (!silent) {
      setPhase('loading');
      try {
        await speakLine(text, useGemini ? getApiKey() : '', signal, {
          started: name => {
            if (signal.aborted) return;
            setSource(name);
            setPhase('speaking');
          },
          fallback: () => {
            setNeural(false);
            setNotice('Gemini audio unavailable. Using the browser voice for this interview.');
          }
        });
      } catch {
        if (signal.aborted) return;
        setNotice('Audio unavailable. Try Replay or read the question on screen.');
      }
    }
    handOff(signal);
  }

  const playing = phase === 'speaking' || phase === 'loading';
  const recording = phase !== 'idle' && !playing;
  const canRecord = liveAI && Boolean(getApiKey()) && Boolean(recordingFormat());
  const status = {
    idle: 'Your turn', loading: 'Preparing voice…', speaking: `Interviewer speaking · ${source}`,
    permission: 'Allow microphone access in your browser…',
    opening: 'Mic open · Connecting to transcription…',
    retrying: 'Retrying with the default microphone…',
    listening: 'Listening', waiting: 'Sending after 2.5 s of silence',
    finishing: 'Finishing transcript…', recording: 'Recording · 90 s limit',
    recorded: 'Clip ready · Mic off', transcribing: 'Transcribing with Gemini…'
  }[phase];

  return {
    phase, playing, recording, status, notice, answer, auto, muted, neural, play, pause,
    pendingTranscript: ['recording', 'recorded', 'transcribing', 'finishing'].includes(phase),
    supported: Boolean(Recognize), hasKey: liveAI && Boolean(getApiKey()),
    reset() { stop(); update(''); setNotice(''); },
    edit(value: string) { pause(); update(value); },
    canRecord, startClip,
    toggleMic() {
      if (!recording) return listen();
      if ((phase === 'listening' || phase === 'waiting') && finishMic.current) {
        setHandsFree(false);
        finishMic.current();
      } else pause();
    },
    finishClip() { if (phase === 'recording' || phase === 'recorded') finishMic.current?.(); },
    toggleAuto() {
      if (auto) { if (playing) setHandsFree(false); else pause(); return; }
      if (coding || !Recognize) return;
      setHandsFree(true);
      if (!playing && !recording) listen();
    },
    toggleMute() {
      setMuted(!muted);
      if (playing) handOff(begin());
    },
    changeVoice(useGemini: boolean, text: string) {
      setNeural(useGemini);
      localStorage.setItem('interview_tts', useGemini ? 'gemini' : 'browser');
      if (!muted) void play(text, useGemini);
    }
  };
}
