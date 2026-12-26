import { useEffect, useRef, useState } from 'react';

const supported = typeof window !== 'undefined' && 'IntersectionObserver' in window;

/**
 * Fades its content up the first time it scrolls into view (CSS in effects.css; off under reduced motion).
 * `stagger` reveals direct children one after another: give each child `style={{ '--i': index }}`.
 * Without IntersectionObserver the content is simply visible.
 * @param {{ as?: any, stagger?: boolean, className?: string, children?: any, [key: string]: any }} props
 */
export function Reveal({ as: Tag = 'div', stagger = false, className = '', children, ...rest }) {
  const ref = useRef(/** @type {HTMLElement|null} */ (null));
  const [shown, setShown] = useState(!supported);

  useEffect(() => {
    if (shown || !ref.current) return undefined;
    const io = new window.IntersectionObserver(
      (entries) => {
        // A fast scroll can batch several entries (in, then out again): any hit counts.
        if (!entries.some((e) => e.isIntersecting)) return;
        setShown(true);
        io.disconnect();
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [shown]);

  return (
    <Tag ref={ref} data-reveal={shown ? 'shown' : 'hidden'} className={`${stagger ? 'reveal-stagger ' : ''}${className}`} {...rest}>
      {children}
    </Tag>
  );
}
