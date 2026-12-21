import test from 'node:test';
import assert from 'node:assert/strict';
import { listenForTurn } from '../src/data/interviewMic.ts';

function setup(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.document = { hidden: false };
  const action = new AbortController();
  t.after(() => { action.abort(); delete globalThis.document; });
  const state = { sent: [], phases: [], tick: ms => t.mock.timers.tick(ms), stop: () => action.abort() };
  class Mic {
    start() { state.mic = this; this.onstart(); }
    abort() { this.aborted = true; this.onend(); }
    say(...parts) {
      this.onresult({ results: parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal })) });
    }
  }
  listenForTurn(Mic, {
    coding: false, prefix: '', signal: action.signal, auto: () => true,
    update: text => { state.draft = text; },
    setPhase: phase => state.phases.push(phase),
    pause: reason => { state.reason = reason; state.stop(); },
    submit: text => { state.stop(); state.sent.push(text); },
    ...options
  });
  return state;
}

test('interim results replace prior hypotheses and never trigger early submission', t => {
  const s = setup(t, { prefix: 'Draft' });
  s.mic.say(['the', false]);
  s.mic.say(['the answer', true]);
  s.tick(2499);
  s.mic.say(['the answer', true], ['is', false]);
  s.tick(3000);
  assert.equal(s.draft, 'Draft the answer is');
  assert.deepEqual(s.sent, []);
  s.mic.say(['the answer', true], ['is caching', true]);
  s.tick(2500);
  assert.equal(s.mic.aborted, true);
  s.mic.say(['late words', true]);
  s.tick(5000);
  assert.deepEqual(s.sent, ['Draft the answer is caching']);
  assert.equal(s.draft, s.sent[0]);
});

test('speech restarts the pause timer, final onend still submits once', t => {
  const s = setup(t);
  s.mic.say(['One', true]);
  s.tick(2000);
  s.mic.onspeechstart();
  s.tick(2500);
  assert.deepEqual(s.sent, []);
  s.mic.say(['One', true], ['two', true]);
  s.mic.onend();
  s.tick(2500);
  assert.deepEqual(s.sent, ['One two']);
});

test('interruption or edit cancels the pending send and ignores stale callbacks', t => {
  const s = setup(t);
  s.mic.say(['first', true]);
  s.stop();
  s.mic.say(['second', true]);
  s.tick(40000);
  assert.equal(s.draft, 'first');
  assert.deepEqual(s.sent, []);
  assert.equal(s.reason, undefined);
});

test('manual dictation retains the transcript when the microphone stops', t => {
  const s = setup(t, { auto: () => false });
  s.mic.say(['Manual', true]);
  s.mic.onend();
  s.tick(40000);
  assert.equal(s.draft, 'Manual');
  assert.deepEqual(s.sent, []);
});

test('coding commentary never submits on silence', t => {
  const s = setup(t, { coding: true, prefix: 'Plan' });
  s.mic.say(['Use a map', true]);
  s.tick(30000);
  assert.deepEqual(s.sent, []);
  assert.equal(s.draft, 'Plan\nUse a map');
  assert.match(s.reason, /paused/);
});

test('no speech or denied access cannot submit an empty answer', t => {
  const s = setup(t);
  s.mic.say([' ', true]);
  s.tick(3500);
  s.mic.onerror({ error: 'not-allowed' });
  s.tick(30000);
  assert.match(s.reason, /blocked/);
  assert.equal(s.mic.aborted, true);
  assert.deepEqual(s.sent, []);
});

test('background tabs cannot send a draft', t => {
  const s = setup(t);
  s.mic.say(['my response', true]);
  document.hidden = true;
  s.tick(2500);
  assert.deepEqual(s.sent, []);
});
