import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import ImageEditor from './ImageEditor';
import SettingsPage from './SettingsPage';
import OnboardingPage from './OnboardingPage';

const mode = new URLSearchParams(window.location.search).get('mode');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {mode === 'editor' ? (
      <ImageEditor />
    ) : mode === 'settings' ? (
      <SettingsPage />
    ) : mode === 'onboarding' ? (
      <OnboardingPage />
    ) : (
      <App />
    )}
  </StrictMode>
);
