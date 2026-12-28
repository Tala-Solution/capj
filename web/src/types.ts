// Types des données renvoyées par l'API CapJ.

export type Role = 'admin' | 'collaborateur';
export type Theme = 'clair' | 'sombre' | 'auto';

export interface User {
  id: number; name: string; email: string; email_verified: boolean; theme: Theme;
  notif_assign: boolean; notif_daily: boolean; current_org_id: number | null;
}
export interface OrgSummary { id: number; name: string; logo: string | null; role: Role }
export interface CurrentOrg {
  id: number; name: string; logo: string | null; role: Role; plan: string;
  sub_status: 'trial' | 'free' | 'active' | 'ended'; trial_ends_at: number; read_only: boolean; // free = offre Gratuit
}
export interface MeResponse { user: User | null; orgs?: OrgSummary[]; org?: CurrentOrg | null; dev?: boolean; proprietaire?: boolean }

export interface ProjectSummary {
  id: number; name: string; description: string; start_date: string; target_date: string; archived: boolean;
  active_cap: { id: number; name: string; target_date: string } | null; // le compte à rebours porte sur ce cap
  end_date: string; overrun_days: number; // fin prévue (dernier cap) ; jours au-delà de la date cible du projet
  days_left: number; workdays_left: number; done: number; total: number; pct: number;
}
export interface Template { key: string; label: string }

export interface Project {
  id: number; org_id: number; name: string; description: string; start_date: string; target_date: string;
  workdays: string; exclude_holidays: boolean; wip_per_person: number; rules: string; archived: boolean;
}
export interface Column {
  id: number; project_id: number; name: string; position: number; wip_limit: number | null;
  in_scope: number; is_done: number; is_wip: number; folded: number;
}
export interface Ticket {
  id: number; project_id: number; column_id: number; title: string; domain_id: number | null; type_id: number | null;
  size: 'S' | 'M' | 'L' | null; assignee_id: number | null; author_id: number; description: string; position: number;
  done_at: string | null; created_at: string;
  cap_id: number | null; // null = backlog (sans date)
}
// Étape datée d'un projet. Le cap « en cours » (active) est le premier non clôturé.
export interface Cap {
  id: number; project_id: number; name: string; description: string; target_date: string; start_date: string;
  closed_at: string | null; left_count: number | null; total: number; done: number; active: boolean;
  planned_target_date: string | null; carried_ticket_ids: string | null; next_shift_days: number | null; next_shift_cap_id: number | null;
}
export interface Member { id: number; name: string; role: Role }
export interface Domain { id: number; name: string; decider_id: number | null }
export interface TicketType { id: number; name: string }
export interface BurndownPoint { day: string; ideal: number; actual: number | null }
export interface Burndown { points: BurndownPoint[]; total: number; alert: boolean }
export interface Filters { assignee: string; domain: string; type: string; text: string }

export interface Board {
  project: Project; summary: ProjectSummary;
  burndowns: Record<string, Burndown>; // courbe d'avancement de chaque cap, par identifiant de cap
  caps: Cap[]; active_cap_id: number | null;
  columns: Column[]; tickets: Ticket[]; members: Member[]; domains: Domain[]; types: TicketType[];
  wip: { per_person: Record<string, number>; limit: number };
  attachment_counts: Record<string, number>; // pièces jointes par ticket (hors images collées)
  comment_counts: Record<string, number>; // commentaires par ticket
  role: Role; me: number; read_only: boolean; filters: Partial<Filters> | null;
}
export interface Attachment {
  id: number; ticket_id: number; name: string; mime: string; size: number; is_image: boolean; inline: boolean;
  author_id: number | null; author_name: string | null; created_at: string; url: string;
}
// Commentaire sur un ticket (droits calculés par le serveur).
export interface TicketComment {
  id: number; ticket_id: number; author_id: number | null; author_name: string | null; body: string;
  created_at: string; updated_at: string | null; can_edit: boolean; can_delete: boolean;
}
export interface HistoryEntry { id: number; field: string; old_value: string | null; new_value: string | null; at: string; user_name: string | null }
export interface Decision {
  id: number; text: string; reason: string; decided_at: string; decider_name: string | null; author_name: string | null; can_delete: boolean;
}

export interface OrgMember { id: number; name: string; email: string; role: Role; joined_at: string; last_access: string | null }
export interface Invitation { id: number; email: string; role: Role; expires_at: number; status: string }
export interface PlanInfo { label: string; members: number | null; projects: number | null; price: number } // null = illimité
export interface OrgDetails {
  org: { id: number; name: string; logo: string | null; plan: string; billing_cycle: string; sub_status: string; trial_ends_at: number; read_only: boolean };
  role: Role; members: OrgMember[]; invitations: Invitation[];
  usage: { members: number; pending: number; projects: number }; plan: PlanInfo;
}
export interface BillingPlan extends PlanInfo { key: string; annual: number; recommended?: boolean }
export interface Billing {
  plan: string; plan_label: string; billing_cycle: 'mensuel' | 'annuel'; sub_status: string; trial_ends_at: number; read_only: boolean; purge_at: number | null;
  period_end: number | null; cancel_at_period_end: boolean;
  plans: BillingPlan[]; usage: { members: number; pending: number; projects: number }; paiement: 'demo' | 'beta' | 'stripe';
  payment_issue: boolean; can_manage_payment: boolean;
  invoices: { id: number; number: string; plan: string; cycle: string; amount_ht: number; created_at: string; pdf_url: string | null }[];
}

// Connexions entre Claude ou ChatGPT et le compte de l'utilisateur (page Profil) ; dates en millisecondes.
export interface Connectors { url: string; connectors: { id: number; client_name: string; created_at: number; last_used_at: number | null }[] }

export interface Mail { id: number; to_email: string; subject: string; body: string; created_at: string; status: 'simulé' | 'en cours' | 'envoyé' | 'échec'; error: string | null }
