import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import ImageEditor from './ImageEditor';

const isEditorMode = new URLSearchParams(window.location.search).get('mode') === 'editor';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isEditorMode ? <ImageEditor /> : <App />}
  </StrictMode>
);
