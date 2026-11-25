// =====================================================================================
// frontend/src/pages/NotFoundPage.jsx  (any route that is not in the table)
// -------------------------------------------------------------------------------------
// Shown for an address the router does not know. Also where the service worker's
// navigation fallback lands when /offline.html is asked for by mistake.
// =====================================================================================

import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <section>
      <h1>This page does not exist</h1>
      <p>
        The address you typed is not one of MeowLog&rsquo;s pages. The timeline, a profile and a post page are
        the usual places to be.
      </p>
      <p>
        <Link to="/timeline">Go to the timeline</Link> &middot;{' '}
        <Link to="/">Go to the front page</Link>
      </p>
    </section>
  );
}
