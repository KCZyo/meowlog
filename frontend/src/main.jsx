// frontend/src/main.jsx
// Entry point: mounts the React app and registers the service worker.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './styles/global.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);

// The service worker is only registered for the built app (npm run build + preview or
// the hosting). During `npm run dev` it would cache the very files being edited.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline support is an extra: if registration fails the app still works online.
    });
  });
}
