import { Navigate, useLocation } from 'react-router';
import { redirectTarget } from '@/lib/nav';

/**
 * A renamed page's old address, kept for good (UX_PLAN §5.4, R2): `/reports…` opens `/stats…`
 * and `/portfolio…` opens `/investments…`, keeping the query and the hash (the Kite check
 * returns with `#k=`).
 */
export function RedirectPrefix({ from, to }: { from: string; to: string }) {
  const location = useLocation();
  return <Navigate replace to={redirectTarget(location, from, to)} />;
}
