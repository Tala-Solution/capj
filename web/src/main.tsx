// Point d'entrée de l'interface CapJ (React).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DialogProvider, ToastProvider } from './ui';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <DialogProvider>
        <a className="skip" href="#main">Aller au contenu</a>
        <App />
      </DialogProvider>
    </ToastProvider>
  </StrictMode>,
);
