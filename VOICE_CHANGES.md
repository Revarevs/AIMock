# AI Mock interview voice update

15 December 2026 · Based on Git revision `2581581` · React, TypeScript and Vite

## Run the updated project

From the updated project directory run `npm ci` if dependencies are absent, then `npm run dev`. Open the localhost URL printed by Vite. No packages or credentials were added.

For the original Git checkout, put the downloaded patch beside the project folder. Run these commands inside the original repository. Stop if the first command reports a conflict. The workspace copy already includes the update.

```sh
git apply --check ../AI-Mock-Voice.patch
git apply ../AI-Mock-Voice.patch
npm run build
node --test tests/*.test.mjs
```

To undo an applied patch before making other edits, run `git apply --reverse --check ../AI-Mock-Voice.patch`, then `git apply --reverse ../AI-Mock-Voice.patch`. The patch includes this guide. No deployment, remote push or database migration is involved.

## Microphone startup fix

The earlier “Starting microphone…” status covered two different steps. The console now checks permission and opens a live audio track before starting the browser recognizer. The precise cause on the affected laptop remains unverified.

1. On localhost or HTTPS, select **Speak** or **Dictate**. Respond to the microphone prompt. If the prompt is unanswered for 15 seconds, try again after checking the site's microphone permission. The app releases late grants and reports blocked, missing, busy and disconnected devices separately.
2. **Mic open** means audio access succeeded. If recognition does not start within five seconds, the app releases the supplied track and tries the browser's default input once. If that also stalls, it returns control to you. Network and service failures display separate messages.
3. Wait for **Listening**, say a short sentence and press **Stop mic**. The app waits up to 1.8 seconds for final words. Check the draft before submitting. Editing or cancelling prevents late callbacks from replacing your text.
4. If the browser transcription service still fails, **Record answer** is available in Gemini interviews with a key and a supported WebM or Ogg recorder. This is a separate manual input mode. It turns off hands-free. Speak for up to 90 seconds and choose **Transcribe with Gemini** to send the clip to Google. Text appears after processing. Reaching the time limit stops capture and waits for your choice. **Cancel** before transcription discards the clip without uploading it. Cancelling after sending stops waiting for the response but cannot recall an upload. Check the transcript before submitting.

The patch replaces the original voice patch and applies to the clean baseline. If you already use the updated workspace folder, refresh the page after saving any draft. If you extracted the earlier ZIP, use the new archive in a separate folder.

## Try a conversation

1. Choose a round. To hear the neural voice, connect your own Gemini key on the dashboard. Leave **Use Gemini for this interview** and **Gemini voice** enabled. The voice picker also lets you switch to the browser during the interview. Replay can be used when autoplay is blocked.
2. For a non-coding interview, opt into **Hands-free**. Allow microphone access in a supported browser. The interviewer finishes speaking before listening starts. A final transcript starts a 2.5 second timer. Speaking again or receiving interim results resets it. Stop the mic or edit the draft to cancel automatic sending. For longer thinking pauses, leave hands-free off and use **Speak**, then **Submit answer**.
3. Select **Interrupt & speak** to take the floor immediately. **Stop audio** cancels playback and hands-free mode. **Mute** silences the interviewer and leaves a previously enabled hands-free mic handoff active. **Stop mic** turns off hands-free and keeps the draft. The mic never starts on initial load.
4. In a coding round, use **Dictate** to add commentary. Submit code explicitly. A Gemini round displays one follow-up in the problem panel. Answer it by typing or dictating and select **Send follow-up**. Without Gemini, coding rounds advance on submission. Silence never submits code.

## Behavior and implementation

| Files | Changes |
| --- | --- |
| `src/data/interviewSpeech.ts` | Builds conversational introductions, concise coding prompts and local probes. Removes formatting and fenced code, verbalizes common acronyms and complexity notation. Requests Gemini WAV audio or selects an English browser voice, preferring natural or enhanced voices. Waits briefly for delayed voice lists, splits long browser utterances, cancels playback and releases object URLs. |
| `src/data/interviewMic.ts` | Wraps standard and prefixed browser recognition. Uses an English browser locale when available. Reconstructs cumulative transcripts, separates interim and final results, preserves existing text and ignores stale events. Stops on inactivity after 30 seconds, errors or cancellation. |
| `src/data/recordAnswer.ts` | Provides manual, in-memory recording and Gemini transcription with a 25 second network timeout. The console blocks submission while final words, a recording, or a transcript are pending. |
| `tests/micStartup.test.mjs` | Covers delayed and denied access, device loss, silent recognizers, retry, final words, explicit audio upload, cancellation, silence and quota errors. The browser fixture also supplies a fake media track. |
| `src/components/useInterviewVoice.ts` | Coordinates a single active speech or mic action, mic consent, a 350 ms gap after audio, automatic turn submission, interrupted playback and cleanup. Switching tabs pauses voice and clears hands-free. |
| `src/components/VoiceControls.tsx` and `VoiceControls.css` | Shared status, audio controls, voice selector, visible mic states, accessible buttons and recoverable errors for both layouts. |
| `src/components/InterviewConsole.tsx` | Replaces the delayed typewriter and fixed transition timers with immediate text and playback events. Displays coding follow-ups, highlights real speech activity, handles cancellation on finish or abort, and keeps the full dialogue for grading. Groups follow-ups with their main answer, records each submitted program and language, and resets hints and test results between questions. Coding examples remain on screen and full prompts are included in the grading transcript. |
| `src/data/gemini.ts` | Requests a single conversational follow-up anchored to the answer. Rejects replies without exactly one final question or over 400 characters. Requests speakable initial questions and grouped feedback. The console uses a local probe after a failed or timed-out follow-up request (12 seconds). |
| `src/data/interviewSimulator.ts` | Gives local behavioral, system design and CS fundamentals rounds their own focused questions and hints. Tracks the live AI choice for the session. |
| `src/components/Dashboard.tsx` and `src/App.tsx` | Adds the voice preference. Carries the interview's Gemini setting through the console, code runner, grading and session records even when a key remains saved. |
| `tests/speech.test.mjs` and `tests/mic.test.mjs` | Automated checks for prompt preparation, voice preference, mocked neural playback and fallback, microphone events, timers, cancellation, and local round selection. |
| `tests/turns.html` and `tests/turns.jsx` | Browser integration fixture for the real console with simulated recognition, audio and provider responses. Open `/tests/turns.html` on the Vite development server and keep the tab visible until the result appears. |

## Service and privacy notes

- The existing Gemini key is reused. The new `interview_tts` preference in local storage is either `gemini` or `browser`. With a key and live AI enabled, Gemini speech is the default unless the browser voice was selected. No microphone consent or hands-free preference is saved by the app.
- Gemini speech uses `gemini-3.8-flash-lite-tts`, voice `Sulafat`, through the v1beta Interactions API with `store: false`. It sends the prepared interviewer line, which can quote details from an answer. Each synthesis request, including a replay, can use additional quota and incur costs. Voice generation falls back to browser speech on failure or after an 8 second request timeout. Reselect Gemini to retry. A missing voice or playback failure leaves the text available.
- Standard dictation uses the browser recognition service, which may process audio remotely. The app itself uploads recorded answer audio only when you select **Transcribe with Gemini**. This uses the existing Gemini key and `gemini-3.5-flash-lite`, may incur API charges and does not save recordings to session history. Live AI continues to send text, including submitted answers and code, for follow-ups and grading. Browser voice alone changes only speech output. Turn off Gemini on the dashboard to use local interview logic.
- The existing frontend key storage remains client-side. Do not embed a shared production key in the Vite bundle. The new speech path uses an API key header. See [Google speech generation](https://ai.google.dev/gemini-api/docs/speech-generation) and [Interactions storage](https://ai.google.dev/gemini-api/docs/interactions).

## Verification and remaining listening checks

The production build passed with Node 24.14.1. All 27 Node tests passed with simulated audio, API responses and recognition. Oxlint reported no errors and 12 pre-existing unnecessary escapes in the question bank. The browser preview was unavailable in the editing session. The browser fixture, real microphone, cloud audio, account access, latency and subjective voice quality remain unverified.

For a live check, use localhost or HTTPS in a browser supporting speech recognition. Try an answer with a short pause and another with a longer pause. Confirm that the interviewer never transcribes its own voice, that interruptions stop audio, and that the first follow-up references your answer. Verify that **Stop mic**, editing, switching tabs and aborting cancel pending sends. Try a coding round, mute during playback and verify that the correct code and commentary appear in the session record. Check the browser fallback with Gemini disabled.
