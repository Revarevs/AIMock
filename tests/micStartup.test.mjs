import test from 'node:test';
import assert from 'node:assert/strict';
import { openMicrophone, listenForTurn } from '../src/data/interviewMic.ts';
import { recordAnswer, transcribeClip } from '../src/data/recordAnswer.ts';

const flush = () => new Promise(resolve => setImmediate(resolve));
function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const track = Object.assign(new EventTarget(), {
    readyState: 'live', stop() { this.readyState = 'ended'; }
  });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const state = { stream, track, signal: controller.signal, cancel: () => controller.abort(),
    tick: ms => t.mock.timers.tick(ms), phases: [], messages: [], sent: [], drafts: [] };
  state.turn = {
    signal: state.signal, prefix: '', coding: false, auto: () => true, track,
    update: value => state.drafts.push(value), submit: value => state.sent.push(value),
    setPhase: phase => state.phases.push(phase),
    pause: message => { state.messages.push(message); state.cancel(); }
  };
  globalThis.document = { hidden: false };
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: async () => stream
  } });
  t.after(() => { state.cancel(); delete globalThis.document; delete navigator.mediaDevices; });
  return state;
}

test('unanswered permission times out, then releases a late grant without transcribing', async t => {
  const s = setup(t);
  const gate = Promise.withResolvers();
  navigator.mediaDevices.getUserMedia = () => gate.promise;
  const ready = t.mock.fn();
  openMicrophone(s.signal, ready, s.turn.pause);
  s.tick(15000);
  assert.match(s.messages[0], /permission prompt/);
  gate.resolve(s.stream);
  await flush();
  assert.equal(ready.mock.callCount(), 0);
  assert.equal(s.track.readyState, 'ended');
});

test('blocked, missing and busy microphones produce distinct actionable errors', async t => {
  const s = setup(t);
  for (const [name, expected] of [['NotAllowedError', /blocked/], ['NotFoundError', /No microphone/], ['NotReadableError', /other apps/]]) {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', name); };
    openMicrophone(s.signal, assert.fail, message => s.messages.push(message));
    await flush();
    assert.match(s.messages.at(-1), expected);
  }
  s.tick(16000);
  assert.equal(s.messages.length, 3);
});

test('a stalled recognizer retries once, then accepts new results and drops late events', async t => {
  const s = setup(t);
  const attempts = [];
  class Mic {
    start(track) { this.track = track; attempts.push(this); }
    abort() { this.aborted = true; this.onend(); }
    say(transcript) {
      this.onresult({ results: [Object.assign([{ transcript }], { isFinal: true })] });
    }
  }
  openMicrophone(s.signal, stream => {
    listenForTurn(Mic, { ...s.turn, retry() {
      stream.getTracks().forEach(t => t.stop());
      listenForTurn(Mic, { ...s.turn, track: undefined });
    } });
  }, s.turn.pause);
  await flush();
  assert.equal(attempts[0].track, s.track);
  s.tick(5000);
  assert.equal(attempts.length, 2);
  assert.ok(attempts[0].aborted);
  assert.equal(attempts[1].track, undefined);
  attempts[0].say('stale');
  attempts[1].onaudiostart();
  attempts[1].say('My answer');
  s.tick(2500);
  assert.deepEqual(s.drafts, ['My answer']);
  assert.deepEqual(s.sent, ['My answer']);
});

test('no recognition callbacks cannot leave the turn in startup indefinitely', t => {
  const s = setup(t);
  class Silent { start() {} abort() { throw new DOMException('Not running'); } }
  listenForTurn(Silent, s.turn);
  s.tick(60000);
  assert.equal(s.messages.length, 1);
  assert.match(s.messages[0], /transcription did not start/);
});

test('cancelling permission or disconnecting releases the track and prevents late start', async t => {
  const s = setup(t);
  openMicrophone(s.signal, assert.fail, s.turn.pause);
  s.cancel();
  await flush();
  assert.equal(s.track.readyState, 'ended');
  assert.deepEqual(s.messages, []);
});

test('disconnecting the microphone pauses active speech', async t => {
  const s = setup(t);
  openMicrophone(s.signal, () => {}, s.turn.pause);
  await flush();
  s.track.dispatchEvent(new Event('ended'));
  assert.match(s.messages[0], /disconnected/);
});

test('Stop mic drains the last words into the draft without auto-submit', t => {
  const s = setup(t);
  class Mic {
    start() { this.onstart(); }
    abort() { this.onend(); }
    stop() {
      this.onresult({ results: [Object.assign([{ transcript: 'last words' }], { isFinal: true })] });
      this.onend();
    }
  }
  const stop = listenForTurn(Mic, s.turn);
  stop();
  s.tick(6000);
  assert.deepEqual(s.drafts, ['last words']);
  assert.deepEqual(s.sent, []);
  assert.equal(s.phases.at(-1), 'finishing');
});

function clipSetup(t) {
  const s = setup(t);
  globalThis.MediaRecorder = class {
    static isTypeSupported(type) { return type.startsWith('audio/webm'); }
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      this.ondataavailable({ data: new Blob(['sample']) });
      this.onstop();
    }
  };
  t.after(() => { delete globalThis.MediaRecorder; });
  s.fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.ok(!url.includes('dummy-key'));
    assert.equal(init.headers['x-goog-api-key'], 'dummy-key');
    const parts = JSON.parse(init.body).contents[0].parts;
    assert.equal(parts[1].inlineData.mimeType, 'audio/webm');
    assert.equal(atob(parts[1].inlineData.data), 'sample');
    return Response.json({ candidates: [{ content: { parts: [{ text: 'My answer' }] } }] });
  });
  recordAnswer(s.stream, 'dummy-key', s.signal, {
    recording: fn => { s.finish = fn; }, ready: () => s.phases.push('ready'),
    transcribing: () => s.phases.push('transcribing'), done: s.turn.update, fail: s.turn.pause
  });
  return s;
}

test('backup recording requires explicit transcription, even at the 90 second limit', async t => {
  const s = clipSetup(t);
  s.tick(90000);
  assert.equal(s.track.readyState, 'ended');
  assert.equal(s.fetch.mock.callCount(), 0);
  assert.deepEqual(s.phases, ['ready']);
  s.finish();
  s.finish();
  await flush();
  assert.equal(s.fetch.mock.callCount(), 1);
  assert.deepEqual(s.drafts, ['My answer']);
  assert.deepEqual(s.sent, []);
});

test('cancel discards a backup recording without an upload', async t => {
  const s = clipSetup(t);
  s.cancel();
  s.finish();
  await flush();
  assert.equal(s.track.readyState, 'ended');
  assert.equal(s.fetch.mock.callCount(), 0);
});

test('transcribe releases the mic and never inserts a cancelled request', async t => {
  const s = clipSetup(t);
  const gate = Promise.withResolvers();
  s.fetch.mock.mockImplementation(() => gate.promise);
  s.finish();
  await flush();
  assert.equal(s.track.readyState, 'ended');
  assert.equal(s.fetch.mock.callCount(), 1);
  s.cancel();
  gate.resolve(Response.json({ candidates: [{ content: { parts: [{ text: 'late' }] } }] }));
  await flush();
  assert.deepEqual(s.drafts, []);
});

test('backup does not add silence or quota messages to the draft', async t => {
  const s = setup(t);
  const clip = new Blob(['sample'], { type: 'audio/webm' });
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }));
  await assert.rejects(transcribeClip(clip, 'key', s.signal), /quota/);
  request.mock.mockImplementation(async () => Response.json({
    candidates: [{ content: { parts: [{ text: '[NO_SPEECH]' }] } }]
  }));
  await assert.rejects(transcribeClip(clip, 'key', s.signal), /No clear speech/);
});
