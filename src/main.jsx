import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StudioShell } from '../studio/react.jsx';
import './lib/local-api.js';
import App from './App.jsx';
import './styles.css';
import './suite.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StudioShell app="analytics">
      <App />
    </StudioShell>
  </StrictMode>,
);
