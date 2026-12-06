import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { loadPrefs } from './storage/prefs';
import { applyThemeTokensToRoot } from './theme/tokens';
import './styles/tokens.css';
import './styles/studio.css';

const savedPalette = loadPrefs().themePalette;
if (savedPalette) {
  applyThemeTokensToRoot(savedPalette);
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
