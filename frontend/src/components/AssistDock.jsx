// =====================================================================================
// frontend/src/components/AssistDock.jsx
// -------------------------------------------------------------------------------------
// The corner help chat that makes MeowAssist visible as an assistant (issue #20): a
// floating button with Coco the calico cat in the bottom-right corner of every page.
// Opened, it is a small help desk: one question at a time, answered by the server's
// assist endpoint in mode "help" - a fixed fact sheet about this app with the question
// wrapped in <data> tags, so it stays a help desk and never becomes a general
// chatbot. Sign-in, CSRF and the per-account rate limit all still apply, and the
// answers render as plain text.
//
// Coco, the mascot, is drawn with the same custom properties as the rest of the site
// (like the CatBalloon mark in NavBar), so she flips with the light/dark palette:
// white face, an orange patch over one eye and a dark patch on the other cheek -
// the calico pattern.
// =====================================================================================

import { useEffect, useId, useRef, useState } from 'react';
import styled from '@emotion/styled';
import { runAssist } from '../api.js';

/** Coco: a calico cat face. Decorative - hidden from assistive technology. */
function CalicoMascot({ size = 38 }) {
  const clip = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <circle cx="24" cy="27" r="14.5" />
        </clipPath>
      </defs>

      {/* ears: left orange, right dark - half the calico story before the face */}
      <path d="M14.4 8.4 L21 22.8 L9.6 22.8 Z" fill="var(--meow-accent)" />
      <path d="M33.6 8.4 L38.4 22.8 L27 22.8 Z" fill="var(--meow-primary)" />
      <path d="M14.4 13.5 L16.1 16.6 L12.6 16.6 Z" fill="var(--meow-surface)" />
      <path d="M33.6 13.5 L35.4 16.6 L31.9 16.6 Z" fill="var(--meow-surface)" />

      {/* the face */}
      <circle cx="24" cy="27" r="14.5" fill="var(--meow-surface)" />

      {/* calico patches, clipped to the face */}
      <g clipPath={`url(#${clip})`}>
        <circle cx="14.2" cy="19.8" r="8.4" fill="var(--meow-accent)" />
        <circle cx="34.6" cy="33.5" r="8.8" fill="var(--meow-primary)" />
      </g>

      {/* big eyes with catchlights, sitting on top of the patches */}
      <ellipse cx="19.3" cy="24.6" rx="2.1" ry="2.4" fill="var(--meow-text)" />
      <ellipse cx="28.7" cy="24.6" rx="2.1" ry="2.4" fill="var(--meow-text)" />
      <circle cx="18.5" cy="23.2" r="1.0" fill="#fffdf7" />
      <circle cx="27.9" cy="23.2" r="1.0" fill="#fffdf7" />

      {/* tiny nose over a "w" mouth, the same face language as the brand mark */}
      <path d="M22.9 27 H25.1 L24 28.5 Z" fill="var(--meow-text)" />
      <path
        d="M22.2 28.9 C22.6 30.2 23.6 30.2 24 28.7 C24.4 30.2 25.4 30.2 25.8 28.9"
        fill="none"
        stroke="var(--meow-text)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />

      {/* whiskers */}
      <path
        d="M9.6 26.6 L15.2 27.4 M9.7 29.6 L15.2 29 M38.4 26.6 L32.8 27.4 M38.3 29.6 L32.8 29"
        stroke="var(--meow-text)"
        strokeWidth="1.0"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

const Dock = styled.div`
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 60;

  /* The phone bottom tab bar occupies the bottom strip; Coco floats above it
     so neither control hides the other. Same 640px line as the bar itself. */
  @media (max-width: 640px) {
    bottom: 88px;
  }
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
`;

const Fab = styled.button`
  width: 58px;
  height: 58px;
  border-radius: 50%;
  border: 2px solid var(--meow-on-primary-line);
  background: var(--meow-primary);
  box-shadow: 0 6px 16px var(--meow-shadow);
  display: grid;
  place-items: center;
  cursor: pointer;
  padding: 0;

  @media (prefers-reduced-motion: no-preference) {
    transition: transform 0.15s ease;
  }
  &:hover {
    transform: translateY(-2px);
  }
`;

const Panel = styled.section`
  width: min(340px, calc(100vw - 24px));
  background: var(--meow-surface);
  border: 2px solid var(--meow-line);
  border-radius: var(--meow-radius);
  box-shadow: 0 10px 24px var(--meow-shadow);
  display: flex;
  flex-direction: column;
`;

const Head = styled.header`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 2px solid var(--meow-line);

  h2 {
    margin: 0;
    font-size: 1rem;
    flex: 1;
  }
`;

const Close = styled.button`
  background: none;
  border: none;
  font: inherit;
  font-size: 1.1rem;
  line-height: 1;
  color: var(--meow-muted);
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 8px;
  &:hover {
    background: var(--meow-hover);
    color: var(--meow-text);
  }
`;

const Messages = styled.div`
  padding: 12px;
  max-height: 42vh;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const Bubble = styled.p`
  margin: 0;
  max-width: 88%;
  padding: 8px 12px;
  border: 1px solid var(--meow-line);
  border-radius: 10px;
  font-size: 0.95rem;
  white-space: pre-wrap;
  align-self: ${(props) => (props.$mine ? 'flex-end' : 'flex-start')};
  background: ${(props) => (props.$mine ? 'var(--meow-chip)' : 'var(--meow-hover)')};
  color: ${(props) => (props.$failed ? 'var(--meow-error)' : 'var(--meow-text)')};
`;

const Chips = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 12px 10px;

  button {
    font: inherit;
    font-size: 0.85rem;
    color: var(--meow-on-accent);
    background: var(--meow-accent);
    border: none;
    border-radius: 999px;
    padding: 5px 10px;
    cursor: pointer;
  }
`;

const Entry = styled.form`
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-top: 2px solid var(--meow-line);

  input {
    flex: 1;
    min-width: 0;
    font: inherit;
    padding: 8px 10px;
    border: 2px solid var(--meow-line);
    border-radius: 8px;
    background: var(--meow-background);
    color: var(--meow-text);
  }

  button {
    font: inherit;
    background: var(--meow-primary);
    color: var(--meow-on-primary);
    border: none;
    border-radius: 8px;
    padding: 8px 12px;
    cursor: pointer;

    &:disabled {
      opacity: 0.6;
      cursor: wait;
    }
  }
`;

// The opening line is part of the UI, not a model call - the help desk always
// greets, and only the answers need the tunnel and the model.
const GREETING = {
  from: 'coco',
  text: "Hi, I'm Coco \u{1F43E} Ask me anything about MeowLog - posts, hashtags, likes, accounts.",
};

const SUGGESTIONS = [
  'How do #hashtags work?',
  'How do I delete my post?',
  'Why does signing up need an e-mail code?',
];

export default function AssistDock() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([GREETING]);
  const [question, setQuestion] = useState('');
  const [waiting, setWaiting] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const fabRef = useRef(null);

  // Keep the newest bubble in view, and put the caret in the box when the panel opens.
  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open, waiting]);

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
  }, [open]);

  async function ask(text) {
    const trimmed = text.trim();
    if (trimmed === '' || waiting) return;
    setMessages((list) => [...list, { from: 'me', text: trimmed }]);
    setQuestion('');
    setWaiting(true);
    try {
      const result = await runAssist('help', trimmed);
      setMessages((list) => [...list, { from: 'coco', text: result.text }]);
    } catch (problem) {
      // Rate limit / offline model answers are friendly sentences - show them as-is.
      setMessages((list) => [...list, { from: 'coco', text: problem.message, failed: true }]);
    } finally {
      setWaiting(false);
    }
  }

  function close() {
    setOpen(false);
    if (fabRef.current) fabRef.current.focus();
  }

  return (
    <Dock>
      {open && (
        <Panel
          role="dialog"
          aria-label="MeowAssist help chat"
          onKeyDown={(event) => {
            if (event.key === 'Escape') close();
          }}
        >
          <Head>
            <CalicoMascot size={30} />
            <h2>Coco - MeowAssist</h2>
            <Close type="button" onClick={close} aria-label="Close the help chat">
              ✕
            </Close>
          </Head>
          <Messages ref={listRef} aria-live="polite">
            {messages.map((m, i) => (
              <Bubble key={i} $mine={m.from === 'me'} $failed={m.failed === true}>
                {m.text}
              </Bubble>
            ))}
            {waiting && <Bubble $typing>...</Bubble>}
          </Messages>
          {messages.length === 1 && !waiting && (
            <Chips>
              {SUGGESTIONS.map((s) => (
                <button type="button" key={s} onClick={() => ask(s)}>
                  {s}
                </button>
              ))}
            </Chips>
          )}
          <Entry
            onSubmit={(event) => {
              event.preventDefault();
              ask(question);
            }}
          >
            <input
              ref={inputRef}
              type="text"
              value={question}
              maxLength={400}
              placeholder="Ask about MeowLog..."
              aria-label="Your question"
              onChange={(event) => setQuestion(event.target.value)}
            />
            <button type="submit" disabled={waiting || question.trim() === ''}>
              {waiting ? 'Thinking...' : 'Ask'}
            </button>
          </Entry>
        </Panel>
      )}
      <Fab
        ref={fabRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={open ? 'Close MeowAssist' : 'Open MeowAssist help'}
        onClick={() => setOpen((v) => !v)}
      >
        <CalicoMascot size={38} />
      </Fab>
    </Dock>
  );
}
