// Point d'entrée de l'interface CapJ (React).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ToastProvider } from './ui';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <a className="skip" href="#main">Aller au contenu</a>
      <App />
    </ToastProvider>
  </StrictMode>,
);
