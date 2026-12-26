import { useCallback, useEffect, useRef, useState } from 'react';
import { bindControls, sfx } from '../utils/soundEngine.js';

/** Copies Canon's CSS into the pop-out, so tokens, fonts and utilities resolve there exactly as on the page. */
function copyStyles(doc) {
  for (const sheet of document.styleSheets) {
    try {
      const style = doc.createElement('style');
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n');
      doc.head.append(style);
    } catch {
      doc.head.append(sheet.ownerNode.cloneNode(true)); // rules unreadable (cross-origin sheet): link it instead
    }
  }
}

/**
 * One always-on-top Document Picture-in-Picture window (SPEC §5.3). Render into `root` with createPortal: state, context and
 * events keep working because React still runs in the main tab. It closes with the component.
 * @returns {{ supported: boolean, win: Window|null, root: HTMLElement|null, openPiP: (o: { width: number, height: number, title: string }) => Promise<void>, closePiP: () => void }}
 */
export function useDocumentPiP() {
  const supported = 'documentPictureInPicture' in window;
  const [pip, setPip] = useState({ win: null, root: null });
  const current = useRef(/** @type {Window|null} */ (null));

  const openPiP = useCallback(async ({ width, height, title }) => {
    let win;
    try {
      win = await window.documentPictureInPicture.requestWindow({ width, height });
    } catch {
      sfx('error'); // the browser refused (no click behind the call, or blocked by policy)
      return;
    }
    const doc = win.document;
    doc.title = title;
    doc.documentElement.lang = document.documentElement.lang;
    doc.documentElement.className = document.documentElement.className;
    doc.body.className = document.body.className;
    copyStyles(doc);
    bindControls(doc);
    const root = doc.body.appendChild(doc.createElement('div'));
    win.addEventListener(
      'pagehide',
      () => {
        if (current.current === win) current.current = null;
        setPip((p) => (p.win === win ? { win: null, root: null } : p));
        sfx('pipPop', { open: false });
      },
      { once: true },
    );
    current.current = win;
    setPip({ win, root });
    sfx('pipPop', { open: true });
  }, []);

  const closePiP = useCallback(() => current.current?.close(), []);
  useEffect(() => closePiP, [closePiP]);

  return { supported, ...pip, openPiP, closePiP };
}
