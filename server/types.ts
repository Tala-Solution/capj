// Types partagés du serveur : lignes des tables PostgreSQL et contexte d'une requête.
import type { IncomingMessage, ServerResponse } from 'node:http';

export type Role = 'admin' | 'collaborateur';
export type PlanKey = 'essai' | 'demarrage' | 'equipe' | 'structure' | 'illimite'; // « essai » : ancienne offre, plus attribuée
export type Cycle = 'mensuel' | 'annuel';

export interface UserRow {
  id: number; email: string; name: string; password_hash: string; email_verified: number; verify_token: string | null;
  theme: 'clair' | 'sombre' | 'auto'; notif_assign: number; notif_daily: number; current_org_id: number | null; created_at: string;
  derniere_activite: number | null;
}
export interface SessionRow { token: string; user_id: number; last_seen: number }
export interface LoginAttemptRow { email: string; failures: number; locked_until: number }
export interface ResetTokenRow { token: string; user_id: number; expires_at: number; used: number }
export interface OrgRow {
  id: number; name: string; logo: string | null; plan: PlanKey; billing_cycle: Cycle;
  sub_status: 'trial' | 'free' | 'active' | 'ended'; trial_ends_at: number; created_at: string; // free = offre Gratuit
  period_end: number | null; cancel_at_period_end: number; renewal_notice_for: number | null;
  stripe_customer_id: string | null; stripe_subscription_id: string | null; stripe_status: string | null;
}
export interface MemberRow { org_id: number; user_id: number; role: Role; joined_at: string; last_access: string | null }
export interface InvitationRow {
  id: number; org_id: number; email: string; role: Role; token: string; expires_at: number;
  status: 'pending' | 'accepted' | 'cancelled'; created_by: number | null;
}
export interface ProjectRow {
  id: number; org_id: number; name: string; description: string; start_date: string; target_date: string;
  workdays: string; exclude_holidays: number; wip_per_person: number; rules: string; archived: number;
  deleted_at: number | null; created_at: string;
}
export interface ColumnRow {
  id: number; org_id: number; project_id: number; name: string; position: number; wip_limit: number | null;
  in_scope: number; is_done: number; is_wip: number; folded: number;
}
export interface AttachmentRow {
  id: number; org_id: number; project_id: number; ticket_id: number; name: string; mime: string; size: number;
  is_image: number; inline: number; author_id: number | null; created_at: string;
}

export interface TicketRow {
  id: number; org_id: number; project_id: number; column_id: number; title: string; domain_id: number | null;
  type_id: number | null; size: 'S' | 'M' | 'L' | null; assignee_id: number | null; author_id: number; description: string;
  position: number; done_at: string | null; deleted_at: number | null; created_at: string;
  cap_id: number | null; // NULL = backlog
}
// Étape datée d'un projet (section 5.4).
export interface CapRow {
  id: number; org_id: number; project_id: number; name: string; description: string; target_date: string;
  closed_at: string | null; left_count: number | null; created_at: string;
  planned_target_date: string | null; carried_ticket_ids: string | null; carried_to_cap_id: number | null; next_shift_days: number | null; next_shift_cap_id: number | null;
}
// Commentaire sur un ticket.
export interface CommentRow {
  id: number; org_id: number; project_id: number; ticket_id: number; author_id: number | null;
  body: string; created_at: string; updated_at: string | null;
}
export interface DomainRow { id: number; org_id: number; project_id: number; name: string; decider_id: number | null }
export interface TicketTypeRow { id: number; org_id: number; project_id: number; name: string }
export interface DecisionRow {
  id: number; org_id: number; project_id: number; text: string; reason: string; decider_id: number | null;
  author_id: number; decided_at: string; deleted_at: number | null;
}
export interface InvoiceRow { id: number; org_id: number; number: string; plan: PlanKey; cycle: Cycle; amount_ht: number; created_at: string; pdf_url: string | null }

// Corps JSON d'une requête : validé champ par champ dans chaque route.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Body = Record<string, any>;

export interface Ctx {
  req: IncomingMessage;
  res: ServerResponse;
  params: Record<string, string>;
  query: URLSearchParams;
  user: UserRow | null;
  sid?: string;
  body: Body;
  raw?: Buffer; // envoi de fichier uniquement
}
// Une route renvoie un objet JSON, ou undefined si elle a écrit la réponse elle-même.
export type Handler = (ctx: Ctx) => Promise<unknown>;
