// Only interviewer lines enter this module. Keep code and examples in the visual prompt.
export function spokenText(text: string): string {
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, '$1')
    .replace(/^\s*(?:#{1,6}|[-*•])\s+/gm, '')
    .replace(/[*_`]/g, ' ')
    .replace(/\bO\(n\s*\^\s*2\)/gi, 'big O of n squared')
    .replace(/\bO\((log n|n log n|n|1)\)/gi, 'big O of $1')
    .replace(/\bC\+\+/g, 'C plus plus')
    .replace(/\b(API|URL|DSA|CPU|HTTP|TCP|DNS|HR)\b/g, word => word.split('').join(' '))
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/\s+/g, ' ').trim();
}

export function questionLine(question: string, company: string, first: boolean, coding: boolean) {
  const greeting = first ? `Hi! Thanks for joining me for your ${company} interview. ` : '';
  if (!coding) return greeting + question;
  const problem = question.split(/\n\s*(?:Example[s]?\b|Constraints\b|Input:|Output:)/i)[0].trim();
  const opening = problem.split(/(?<=[.?!])\s/)[0];
  const readable = opening && opening.length <= 190 && !/[{}[\]=<>]|\)\s*,/.test(opening);
  return greeting + (readable ? opening + ' ' : '') +
    (first ? 'Take a look at the problem on screen. How would you approach it?' :
      'For this next problem, what would you try first?');
}

export function localFollowUp(answer: string, questionId: string) {
  if (questionId === 'sys_design_2') return 'How would your design handle requests arriving at two servers at the same time?';
  if (questionId === 'cs_1') return 'How would you prevent two threads from changing the same value at once?';
  if (questionId === 'cs_2') return 'What could the browser reuse if you opened that page again?';
  if (questionId === 'behavioral_2') return 'Looking back, what would you change about your approach?';
  if (questionId === 'behavioral_1') {
    return /compromise|agreed|decided/i.test(answer)
      ? 'How did you know the decision worked for both of you?'
      : 'What did you say to your colleague that helped move things forward?';
  }
  if (questionId === 'sys_design_1') {
    return /cach|redis/i.test(answer)
      ? 'You mentioned caching. What happens when a popular link expires?'
      : 'What would happen if one link suddenly got a million clicks?';
  }
  return 'Could you walk me through a specific example of how that would work?';
}

type VoiceInfo = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'default'>;

export function preferredVoice<T extends VoiceInfo>(voices: T[], locale: string) {
  const score = (v: T) => (/natural|neural|premium|enhanced/i.test(v.name) ? 20 :
    /google|online/i.test(v.name) ? 10 : 0) + (v.lang === locale ? 4 : 0) + Number(v.default);
  return voices.filter(v => /^en(-|_|$)/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0];
}

export async function fetchVoice(text: string, key: string, signal: AbortSignal) {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    signal,
    body: JSON.stringify({
      model: 'gemini-3.8-flash-lite-tts',
      store: false,
      input: [{ type: 'user_input', content: [{
        type: 'text', text,
        annotations: [{ type: 'speech_metadata',
          style: 'Warm, attentive professional interviewer. Speak conversationally at a relaxed natural pace. Pause briefly before the question, with genuine curiosity.' }]
      }] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: 'Sulafat' }] }
    })
  });
  if (!response.ok) throw new Error('Speech service unavailable');
  type Step = { type: string; content?: { type: string; data?: string }[] };
  const { steps }: { steps: Step[] } = await response.json();
  const encoded = steps.filter(s => s.type === 'model_output')
    .flatMap(s => s.content ?? []).findLast(c => c.type === 'audio')?.data;
  if (!encoded) throw new Error('Missing speech');
  const wav = atob(encoded);
  if (!wav.startsWith('RIFF') || wav.slice(8, 12) !== 'WAVE') throw new Error('Invalid speech');
  return new Blob([Uint8Array.from(wav, c => c.charCodeAt(0))], { type: 'audio/wav' });
}

type Playback = { started: (source: 'Gemini' | 'Browser') => void; fallback: () => void };

function playClip(blob: Blob, signal: AbortSignal, events: Playback) {
  return new Promise<void>((resolve, reject) => {
    const player = new Audio();
    const url = URL.createObjectURL(blob);
    let started = false;
    const stop = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      player.onplaying = player.onended = player.onerror = null;
      player.pause();
      player.removeAttribute('src');
      URL.revokeObjectURL(url);
      if (started || signal.aborted) resolve();
      else reject(new Error('Playback blocked'));
    };
    let timer = setTimeout(stop, 3500);
    signal.addEventListener('abort', stop, { once: true });
    player.onplaying = () => {
      started = true;
      clearTimeout(timer);
      timer = setTimeout(stop, 90000);
      events.started('Gemini');
    };
    player.onended = player.onerror = stop;
    player.src = url;
    player.play().catch(stop);
  });
}

// Some browsers populate voices asynchronously. Don't block indefinitely on voiceschanged.
async function browserSpeech(text: string, signal: AbortSignal, events: Playback) {
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) throw new Error('Speech unavailable');
  if (!synth.getVoices().length) {
    await new Promise<void>(resolve => {
      const done = () => {
        clearTimeout(timer);
        synth.removeEventListener('voiceschanged', done);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, 450);
      synth.addEventListener('voiceschanged', done);
      signal.addEventListener('abort', done);
    });
  }
  const voice = preferredVoice(synth.getVoices(), navigator.language);
  // Short utterances also avoid the long-speech cutoff in some Chromium voices.
  const phrases = text.match(/.{1,160}(?:[.!?](?=\s|$)|$)|.{1,155}(?:\s|$)|.{1,155}/g) ?? [text];
  for (const phrase of phrases) {
    if (signal.aborted) return;
    await new Promise<void>((resolve, reject) => {
      const line = new SpeechSynthesisUtterance(phrase.trim());
      if (voice) line.voice = voice;
      line.lang = voice?.lang ?? 'en-US';
      line.rate = 0.97;
      const done = (failed: boolean) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        line.onstart = line.onend = line.onerror = null;
        if (signal.aborted || failed) synth.cancel();
        if (failed) reject(new Error('Speech interrupted'));
        else resolve();
      };
      const cancel = () => done(false);
      let timer = setTimeout(() => done(true), 4500);
      signal.addEventListener('abort', cancel, { once: true });
      line.onstart = () => {
        clearTimeout(timer);
        timer = setTimeout(() => done(true), 35000);
        events.started('Browser');
      };
      line.onend = () => done(false);
      line.onerror = () => done(true);
      try { synth.speak(line); } catch { done(true); }
    });
  }
}

export async function speakLine(text: string, key: string, signal: AbortSignal, events: Playback) {
  const line = spokenText(text);
  if (signal.aborted || !line) return;
  if (key && window.Audio) {
    const request = new AbortController();
    const abort = () => request.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 8000);
    try {
      const clip = await fetchVoice(line, key, request.signal);
      clearTimeout(timer);
      if (!signal.aborted) await playClip(clip, signal, events);
      return;
    } catch {
      if (signal.aborted) return;
      events.fallback();
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
  await browserSpeech(line, signal, events);
}
