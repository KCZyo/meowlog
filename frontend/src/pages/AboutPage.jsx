// =====================================================================================
// frontend/src/pages/AboutPage.jsx  (route "/about")
// -------------------------------------------------------------------------------------
// Static page: what MeowLog is, the writing rules, how the app behaves offline and a
// plain-language note about the security choices.
// =====================================================================================

export default function AboutPage() {
  return (
    <section>
      <h1>About MeowLog</h1>

      <p>
        MeowLog is a small microblog: a timeline of short posts, a profile page for every account and a
        single shared timeline. Everything is text - no uploads and no images. Posts can be
        liked once per account and replied to in a short thread.
      </p>

      <h2>Writing rules</h2>
      <ul>
        <li>A post is at most 280 characters. Emoji, letters, digits and spaces all count.</li>
        <li>The counter in the composer counts emoji the way the server does, so a smiley counts once.</li>
        <li>A post cannot be empty, and a post that is too long is refused by both the form and the API.</li>
        <li>Posts can be edited and deleted by their author only; editing keeps the original timestamp.</li>
        <li>A moderator can hide a post (it leaves the timeline, its author still sees it marked as hidden), restore it, or delete it - but even a moderator cannot change what anybody wrote.</li>
      </ul>

      <h2>Demo accounts</h2>
      <p>
        If you are trying this on a fresh local database, the seeded accounts all use the password
        <strong> MeowLog2026!</strong>: <strong>alex</strong>, <strong>mia</strong> and <strong>sam</strong> are
        ordinary accounts, and <strong>moderator</strong> is the one admin account (the admin panel is at
        <strong> /admin</strong> and opens only for that account).
      </p>

      <h2>When you are offline</h2>
      <p>
        The pages themselves still open offline - the browser serves the app shell from its cache. The post
        list is never cached, so the timeline, your profile and each post page explain that the posts need a
        connection instead of showing a stale or empty list.
      </p>

      <h2>How it is kept safe</h2>
      <ul>
        <li>Passwords are stored as bcrypt hashes, never in plain text.</li>
        <li>Sign-in failures use one general message, so the app never reveals whether an email is registered.</li>
        <li>The session cookie is read-only for scripts, and every change - posting, editing, deleting - needs a token that belongs to your session.</li>
        <li>Post text is printed as text, never as HTML, and database queries are parameterised.</li>
        <li>The admin role is stored in the database and re-checked on every admin request; registration always creates an ordinary account, so there is no way to sign up into the admin role.</li>
        <li>Hidden posts answer "not found" to everybody except the moderator and the author, so the API never leaks which posts were moderated.</li>
      </ul>
    </section>
  );
}
