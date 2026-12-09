import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible dialog (WAI-ARIA APG): focus moves in, Tab is trapped, Esc closes, focus returns to the opener.
 * @param {{ open: boolean, onClose: () => void, title: string, children: any }} props
 */
export function Modal({ open, onClose, title, children }) {
  const panel = useRef(/** @type {HTMLDivElement|null} */ (null));
  const opener = useRef(/** @type {Element|null} */ (null));

  useEffect(() => {
    if (!open) return undefined;
    opener.current = document.activeElement;
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    requestAnimationFrame(() => panel.current?.querySelector(FOCUSABLE)?.focus());
    return () => {
      root.style.overflow = prevOverflow;
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, [open]);

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !panel.current) return;
    const items = [...panel.current.querySelectorAll(FOCUSABLE)];
    if (!items.length) return;
    const [first, last] = [items[0], items[items.length - 1]];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="modal"
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2, ease: [0.23, 1, 0.32, 1] } }}
          exit={{ opacity: 0, transition: { duration: 0.15, ease: [0.23, 1, 0.32, 1] } }}
        >
          <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onKeyDown={onKeyDown}
            className="relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-line-strong bg-surface p-5 shadow-2xl sm:rounded-2xl sm:p-7"
            initial={{ y: 16, scale: 0.96, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1, transition: { type: 'spring', duration: 0.32, bounce: 0.06 } }}
            exit={{ y: 12, scale: 0.97, opacity: 0, transition: { duration: 0.16, ease: [0.23, 1, 0.32, 1] } }}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 id="modal-title" className="text-xl">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="pressable -mr-2 -mt-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-[8px] text-ink-2 hover:bg-raised hover:text-ink"
                aria-label="Close"
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  ×
                </span>
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
