// Session : utilisateur connecté, organisation courante et droits, rechargés à chaque changement de page.
import { createContext, useContext } from 'react';
import type { CurrentOrg, OrgSummary, User } from './types';

export interface Session {
  me: User | null;
  org: CurrentOrg | null;
  orgs: OrgSummary[];
  dev: boolean;
  proprietaire: boolean; // compte propriétaire de CapJ : accès à la console
  refresh: () => Promise<void>;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('SessionContext manquant');
  return s;
}

// Raccourci pour les pages qui exigent une organisation (garantie par App).
export function useOrgSession(): Session & { me: User; org: CurrentOrg; isAdmin: boolean } {
  const s = useSession();
  if (!s.me || !s.org) throw new Error('Organisation requise');
  return { ...s, me: s.me, org: s.org, isAdmin: s.org.role === 'admin' };
}
