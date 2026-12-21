import test from 'node:test';
import assert from 'node:assert/strict';
import { getQuestions } from '../src/data/interviewSimulator.ts';
import { fetchVoice, localFollowUp, preferredVoice, questionLine, speakLine, spokenText } from '../src/data/interviewSpeech.ts';

test('speech strips formatting and code but preserves punctuation and negative numbers', () => {
  assert.equal(spokenText('**API** uses `C++`.\n```js\nsecret()\n```\nO(n^2) or -1?'),
    'A P I uses C plus plus. big O of n squared or -1?');
  assert.equal(spokenText('[HTTP](https://example.com) request'), 'H T T P request');
});

test('coding prompts omit examples and long technical blocks', () => {
  const line = questionLine('Reverse a linked list.\nExample 1:\n[1,2,3]', 'Acme', true, true);
  assert.match(line, /Acme.*Reverse a linked list/);
  assert.doesNotMatch(line, /Example|\[/);
  assert.doesNotMatch(questionLine('a'.repeat(200), 'Acme', false, true), /aaa|Acme/);
  assert.equal(questionLine('Why?', 'Acme', false, false), 'Why?');
});

test('local probes depend on the answer', () => {
  assert.notEqual(localFollowUp('Redis', 'sys_design_1'), localFollowUp('database', 'sys_design_1'));
  assert.notEqual(localFollowUp('agreed', 'behavioral_1'), localFollowUp('conflict', 'behavioral_1'));
});

test('each local interview stays within its selected round and has one probe per prompt', () => {
  for (const [round, prefix] of [['Behavioral', 'behavioral'], ['System Design', 'sys_design'], ['Computer Science Fundamentals', 'cs']]) {
    const questions = getQuestions('Acme', 'Engineer', round);
    assert.equal(questions.length, 2);
    for (const q of questions) {
      assert.ok(q.id.startsWith(prefix));
      assert.equal(q.text.match(/\?/g)?.length, 1);
      assert.equal(localFollowUp('a response', q.id).match(/\?/g)?.length, 1);
    }
  }
});

test('Gemini playback waits for the audio to end, then releases the audio URL', async t => {
  const log = [];
  class Player {
    play() { this.onplaying(); queueMicrotask(() => this.onended()); return Promise.resolve(); }
    pause() { log.push('pause'); }
    removeAttribute(name) { log.push(name); }
  }
  globalThis.window = { Audio: Player };
  globalThis.Audio = Player;
  t.after(() => { delete globalThis.window; delete globalThis.Audio; });
  t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  t.mock.method(URL, 'revokeObjectURL', url => log.push(url));
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    steps: [{ type: 'model_output', content: [{ type: 'audio', data: btoa('RIFF0000WAVEdata') }] }]
  }));
  await speakLine('Hello.', 'key', new AbortController().signal, {
    started: s => log.push(s), fallback: () => log.push('fallback')
  });
  assert.deepEqual(log, ['Gemini', 'pause', 'src', 'blob:test']);
});

test('natural English is preferred over default or unrelated voices', () => {
  const voices = [
    { name: 'System', lang: 'en-US', default: true },
    { name: 'Natural', lang: 'es', default: false },
    { name: 'Online Natural', lang: 'en-IN', default: false }
  ];
  assert.equal(preferredVoice(voices, 'en-US'), voices[2]);
  assert.equal(preferredVoice([voices[1]], 'en-US'), undefined);
});

test('neural request contains only the interviewer line and returns WAV bytes', async t => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.signal, signal);
    assert.ok(!url.includes('dummy-key'));
    assert.equal(init.headers['x-goog-api-key'], 'dummy-key');
    const body = JSON.parse(init.body);
    assert.equal(body.store, false);
    assert.equal(body.input[0].content[0].text, 'A question?');
    assert.equal(body.generation_config.speech_config[0].voice, 'Sulafat');
    const data = btoa('RIFF0000WAVEdata');
    return Response.json({ steps: [{ type: 'model_output', content: [{ type: 'audio', data }] }] });
  });
  const wav = await fetchVoice('A question?', 'dummy-key', signal);
  assert.equal(wav.type, 'audio/wav');
  assert.equal(await wav.text(), 'RIFF0000WAVEdata');
});

test('failure falls back once and cancellation stops speech', async t => {
  globalThis.window = { Audio: class {}, SpeechSynthesisUtterance: class {},
    speechSynthesis: { getVoices: () => [{ name: 'English', lang: 'en' }], speak: u => u.onstart(), cancel: t.mock.fn() } };
  globalThis.SpeechSynthesisUtterance = window.SpeechSynthesisUtterance;
  t.after(() => { delete globalThis.window; delete globalThis.SpeechSynthesisUtterance; });
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }));
  const controller = new AbortController();
  const events = { fallback: t.mock.fn(), started: t.mock.fn(() => controller.abort()) };
  await speakLine('Hello.', 'key', controller.signal, events);
  assert.equal(events.fallback.mock.callCount(), 1);
  assert.equal(events.started.mock.calls[0].arguments[0], 'Browser');
  assert.equal(window.speechSynthesis.cancel.mock.callCount(), 1);
});

test('aborting during synthesis cannot start fallback audio', async t => {
  globalThis.window = { Audio: class {} };
  t.after(() => { delete globalThis.window; });
  const controller = new AbortController();
  t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  }));
  const events = { fallback: t.mock.fn(), started: t.mock.fn() };
  const pending = speakLine('Hello.', 'key', controller.signal, events);
  controller.abort();
  await pending;
  assert.equal(events.fallback.mock.callCount() + events.started.mock.callCount(), 0);
});
