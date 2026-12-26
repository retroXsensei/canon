import { Link } from 'react-router';
import { canTransition, useTransitionNavigate } from '../utils/viewTransition.js';

/** A <Link> to a media page whose poster morphs into the page's hero (SPEC §5.2). Modified clicks stay native. */
export function PosterLink({ to, ...rest }) {
  const go = useTransitionNavigate();
  const onClick = (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !canTransition()) return;
    e.preventDefault();
    go(to, e.currentTarget);
  };
  return <Link to={to} onClick={onClick} {...rest} />;
}
