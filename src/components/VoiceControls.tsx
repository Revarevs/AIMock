import type { useInterviewVoice } from './useInterviewVoice';
import './VoiceControls.css';

interface Props {
  voice: ReturnType<typeof useInterviewVoice>;
  line: string;
  coding: boolean;
  busy: boolean;
}

export default function VoiceControls({ voice, line, coding, busy }: Props) {
  const dictating = voice.phase === 'listening' || voice.phase === 'waiting';
  const hasClip = voice.phase === 'recording' || voice.phase === 'recorded';
  return (
    <section className="voice-panel" aria-label="Interview voice">
      <div className="voice-actions">
        <strong role="status" className={voice.recording ? 'mic-on' : ''}>
          {busy ? 'Thinking…' : voice.status}
        </strong>
        <button type="button" aria-pressed={voice.muted} onClick={voice.toggleMute}>
          {voice.muted ? 'Unmute' : 'Mute'}
        </button>
        <button type="button" disabled={busy || voice.recording || voice.muted}
          onClick={() => voice.playing ? voice.pause() : void voice.play(line)}>
          {voice.playing ? 'Stop audio' : 'Replay'}
        </button>
        {voice.hasKey && (
          <select aria-label="Interviewer voice" disabled={busy || voice.recording}
            value={voice.neural ? 'gemini' : 'browser'}
            onChange={e => voice.changeVoice(e.target.value === 'gemini', line)}>
            <option value="gemini">Gemini · Sulafat</option>
            <option value="browser">Browser voice</option>
          </select>
        )}
        {(voice.supported || voice.recording) && (
          <button id="console-voice-input-btn" type="button" aria-pressed={voice.recording}
            disabled={busy} onClick={voice.toggleMic}>
            {dictating ? 'Stop mic' : voice.recording ? 'Cancel' : voice.playing ? 'Interrupt & speak' : coding ? 'Dictate' : 'Speak'}
          </button>
        )}
        {hasClip && (
          <button type="button" onClick={voice.finishClip}>Transcribe with Gemini</button>
        )}
      </div>
      {voice.supported && !coding && (
        <label>
          <input type="checkbox" checked={voice.auto} disabled={busy || (voice.recording && !voice.auto && !dictating)} onChange={voice.toggleAuto} />
          Hands-free · Listen after each question and send after a 2.5 s pause
        </label>
      )}
      {!voice.supported && <small>Browser dictation unavailable. Try Chrome or type your response.</small>}
      {voice.notice && <small role="status">{voice.notice}</small>}
      {voice.canRecord && !voice.recording && (
        <div className="voice-backup">
          <button type="button" disabled={busy} onClick={voice.startClip}>Record answer</button>
          <span>Use if dictation fails. Select Transcribe with Gemini to send the recording to Google.</span>
        </div>
      )}
      {hasClip && <small>Transcribe sends this clip to Google. Cancel discards it.</small>}
    </section>
  );
}
