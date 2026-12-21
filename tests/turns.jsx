// Run through Vite, in a visible tab. No real audio, mic, storage changes or network API calls.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startSession } from '../src/data/interviewSimulator';
import '../src/index.css';

const results = document.querySelector('#results');
const log = msg => { results.textContent += '\n' + msg; };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const find = selector => document.querySelector(selector);
const button = label => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label);
const check = (ok, msg) => {
  if (!ok) throw Error(msg);
  log('PASS   ' + msg);
};
let utterance, mic, finished, activeKey = false, liveCalls = 0, tts = 0, pending;
const spoken = [];
const fakeSynth = {
  getVoices: () => [{ lang: 'en-IN', name: 'Natural' }],
  speak: u => { spoken.push(u.text); utterance = u; u.onstart(); },
  cancel: () => { utterance = null; }
};
Object.defineProperty(window, 'speechSynthesis', { value: fakeSynth });
window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
Object.defineProperty(navigator, 'mediaDevices', { value: {
  async getUserMedia() {
    const track = Object.assign(new EventTarget(), { readyState: 'live', stop() { this.readyState = 'ended'; } });
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  }
} });
window.SpeechRecognition = class {
  start() { mic = this; this.onstart(); }
  stop() { this.onend(); }
  abort() { this.aborted = true; this.onend(); }
  result(...parts) {
    this.onresult({ results: parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) });
  }
};
Storage.prototype.getItem = key => key === 'gemini_api_key' && activeKey ? 'test-only' : null;
window.fetch = async (url, init) => {
  if (url.endsWith('/interactions')) {
    tts++;
    return new Response('', { status: 429 });
  }
  liveCalls++;
  if (pending) return new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => { pending = 'cancelled'; reject(init.signal.reason); });
  });
  return Response.json({ candidates: [{ content: { parts: [{ text: 'Which input could break this solution?' }] } }] });
};
const complete = async () => {
  for (let i = 0; utterance?.onend && i < 10; i++) {
    const current = utterance;
    utterance = null;
    current.onend();
    await wait(20);
  }
  await wait(420);
};
const type = async text => {
  const area = find('form textarea');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, text);
  area.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(30);
};
const click = async element => {
  if (!element || element.disabled) throw Error('Missing or disabled control');
  element.click();
  await wait(90);
};

async function test() {
  const { default: InterviewConsole } = await import('../src/components/InterviewConsole');
  const root = createRoot(find('#mount'));
  async function mount(round, liveAI = false) {
    const session = { ...startSession('Acme', 'Engineer', round), liveAI };
    finished = undefined;
    mic = undefined;
    spoken.length = 0;
    root.render(<StrictMode><InterviewConsole key={session.id} session={session} onAbort={() => root.render(null)}
      onFinishSession={(...args) => { finished = args; root.render(null); }} /></StrictMode>);
    await wait(250);
  }
  activeKey = true;
  await mount('System Design');
  check(spoken.length === 1 && !mic && !tts, 'One introduction under Strict Mode, local mode respects the toggle');
  const auto = () => find('.voice-panel input');
  await click(auto());
  check(!mic, 'Mic waits for playback');
  await complete();
  check(mic && !mic.aborted, 'Mic opens at handoff');
  mic.result(['Redis', false]);
  await wait(50);
  mic.result(['Redis cache', true]);
  await wait(350);
  mic.result(['Redis cache', true], ['for', false]);
  await wait(2350);
  check(find('#console-textarea').value === 'Redis cache for' && !mic.aborted, 'Interim update cancels silence timer without duplicate words');
  mic.result(['Redis cache', true], ['for links', true]);
  await wait(2700);
  check(mic.aborted && find('#console-message-log').textContent.includes('mentioned caching'), 'Final speech submits once and triggers a contextual probe');
  const old = mic;
  old.result(['late words', true]);
  await complete();
  check(mic !== old && !find('#console-textarea').value, 'Stale callback ignored and mic reopens after the probe');
  mic.result(['first draft', true]);
  await wait(50);
  await type('corrected answer');
  await wait(2550);
  check(!auto().checked && mic.aborted && find('#console-textarea').value === 'corrected answer', 'Editing cancels hands-free submission');
  await click(find('#console-submit-btn'));
  await click(find('#console-voice-input-btn'));
  check(!utterance && !mic.aborted, 'Interrupt cancels current speech');
  mic.onerror({ error: 'not-allowed' });
  await wait(60);
  check(find('.voice-panel').textContent.includes('blocked'), 'Denied permission leaves typing available');
  await type('We agreed on a change');
  await click(find('#console-submit-btn'));
  await click(button('Mute'));
  check(!utterance && button('Unmute'), 'Mute stops playback');
  await type('We verified it together');
  await click(find('#console-submit-btn'));
  check(finished?.[0].length === 2 && finished[0][0].includes('corrected answer') &&
    finished[0][1].includes('verified') && finished[3].filter(m => m.sender === 'candidate').length === 4 &&
    !liveCalls && !tts, 'Four turns map to two answers, full transcript retained, no Gemini calls');
  await mount('DSA', true);
  check(tts === 1 && spoken.length === 1 && !auto(), 'Unavailable TTS falls back once, coding requires explicit submit');
  await click(button('SUBMIT ANSWER'));
  check(find('#mount').textContent.includes('Which input could break') && liveCalls === 1, 'Live coding follow-up is visible');
  await type('An empty input');
  await click(button('SEND FOLLOW-UP'));
  await click(button('SUBMIT ANSWER'));
  await type('A single price');
  await click(button('SEND FOLLOW-UP'));
  check(finished?.[1].length === 2 && finished[1][0] !== finished[1][1] && finished[2].length === 2,
    'Code and language mapped to both questions');
  await mount('Behavioral', true);
  pending = true;
  await type('My answer');
  await click(find('#console-submit-btn'));
  await click(find('#console-abort-btn'));
  check(pending === 'cancelled' && !finished && !utterance, 'Abort cancels in-flight follow-up without scoring');
  root.unmount();
  log('ALL CHECKS PASSED');
}
test().catch(error => log('FAIL   ' + error.stack));
