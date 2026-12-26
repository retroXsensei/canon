import { useCallback, useEffect, useRef, useState } from 'react';

const MESSAGES = {
  'not-allowed': 'The microphone is blocked for this site. Allow it in the address bar, or type instead.',
  'service-not-allowed': 'This browser has voice input switched off. Type your prompt instead.',
  'audio-capture': 'No microphone found. Type your prompt instead.',
  'no-speech': 'Nothing heard. Press the microphone to try again.',
  network: 'This browser’s speech service can’t be reached. Type your prompt instead.',
};
const SILENCE_MS = 10000; // some browsers never report "no-speech"
const recognizer = () => window.SpeechRecognition ?? window.webkitSpeechRecognition;

/**
 * Voice input through the browser's own Web Speech API (SPEC §7.13.3). Canon never touches the audio.
 * @param {{ onTranscript: (text: string) => void, onFinal: (text: string) => void }} on
 *   onTranscript: everything heard so far, live · onFinal: the speaker finished by themselves (not called after `stop`)
 * @returns {{ supported: boolean, listening: boolean, message: string|null, start: () => void, stop: () => void, cancel: () => void }}
 *   stop: keep what was heard, for editing · cancel: ignore anything still to come
 */
export function useVoiceSearch(on) {
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState(/** @type {string|null} */ (null));
  const session = useRef(/** @type {{ rec: any, stopped: boolean, timer: number }|null} */ (null));
  const handlers = useRef(on);
  useEffect(() => {
    handlers.current = on;
  });

  /** Forgets the session first, so its late events (`onend`, `onerror`) find nothing to update. */
  const drop = useCallback(() => {
    const s = session.current;
    session.current = null;
    window.clearTimeout(s?.timer);
    s?.rec.abort();
  }, []);
  useEffect(() => drop, [drop]);

  const start = useCallback(() => {
    const Recognition = recognizer();
    if (!Recognition || session.current) return;
    const rec = new Recognition();
    const s = { rec, stopped: false, timer: 0 };
    let final = '';
    const live = (fn) => (e) => session.current === s && fn(e);
    const end = (text) => {
      drop();
      setListening(false);
      if (text) setMessage(text);
    };
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = true;
    rec.onresult = live((e) => {
      window.clearTimeout(s.timer);
      const parts = [...e.results];
      const text = parts.map((r) => r[0].transcript).join('').trim();
      if (parts.every((r) => r.isFinal)) final = text;
      handlers.current.onTranscript(text);
    });
    rec.onerror = live((e) => end(e.error === 'aborted' ? null : (MESSAGES[e.error] ?? 'Voice input stopped working. Type your prompt instead.')));
    rec.onend = live(() => {
      end(null);
      if (final && !s.stopped) handlers.current.onFinal(final);
    });
    session.current = s;
    s.timer = window.setTimeout(live(() => end(MESSAGES['no-speech'])), SILENCE_MS);
    setMessage(null);
    setListening(true);
    try {
      rec.start();
    } catch {
      end(MESSAGES['service-not-allowed']);
    }
  }, [drop]);

  const stop = useCallback(() => {
    const s = session.current;
    if (!s) return;
    s.stopped = true;
    s.rec.stop();
  }, []);
  const cancel = useCallback(() => {
    drop();
    setListening(false);
    setMessage(null);
  }, [drop]);

  return { supported: Boolean(recognizer()), listening, message, start, stop, cancel };
}
