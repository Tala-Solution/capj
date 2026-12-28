// Arbre complet de l'interface, partagé par le navigateur (main.tsx) et la préparation des pages (entry-server.tsx).
import { StrictMode } from 'react';
import { App } from './App';
import { Consentement } from './Consentement';
import { DialogProvider, ToastProvider } from './ui';

export const Racine = ({ prepare }: { prepare: boolean }) => (
  <StrictMode>
    <ToastProvider>
      <DialogProvider>
        <a className="skip" href="#main">Aller au contenu</a>
        <App prepare={prepare} />
        <Consentement />
      </DialogProvider>
    </ToastProvider>
  </StrictMode>
);
