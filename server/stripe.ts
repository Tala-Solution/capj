// Connexion à Stripe (paiement en ligne), sans dépendance : appels HTTPS à l'API REST et vérification
// de la signature des webhooks. Les clés viennent du .env (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET),
// jamais du code ni du navigateur.
import crypto from 'node:crypto';

type Params = Record<string, unknown>;
// Objet renvoyé par Stripe (seuls les champs utilisés par CapJ sont lus).
export type StripeObject = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface StripeClient {
  get(path: string, params?: Params): Promise<StripeObject>;
  post(path: string, params?: Params, idempotencyKey?: string): Promise<StripeObject>;
  del(path: string): Promise<StripeObject>;
}

export class StripeError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) { super(message); this.status = status; this.code = code; }
}

// Encodage « formulaire » de Stripe : objets et tableaux imbriqués → a[b][0][c]=valeur.
export function encodeForm(params: Params, prefix = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => {
      if (item !== null && typeof item === 'object') out.push(...encodeForm(item as Params, `${key}[${i}]`));
      else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
    });
    else if (typeof v === 'object') out.push(...encodeForm(v as Params, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export function createStripe(secretKey: string, fetchImpl: typeof fetch = fetch): StripeClient {
  async function call(method: string, path: string, params: Params = {}, idempotencyKey?: string): Promise<StripeObject> {
    const qs = encodeForm(params).join('&');
    const url = `https://api.stripe.com/v1${path}${method === 'GET' && qs ? `?${qs}` : ''}`;
    const headers: Record<string, string> = { Authorization: `Bearer ${secretKey}` };
    if (method === 'POST') headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const res = await fetchImpl(url, { method, headers, body: method === 'POST' ? qs : undefined, signal: AbortSignal.timeout(20_000) });
    const json = await res.json().catch(() => ({})) as StripeObject;
    if (!res.ok) throw new StripeError(json.error?.message || `Stripe : erreur ${res.status}`, res.status, json.error?.code);
    return json;
  }
  return {
    get: (path, params) => call('GET', path, params),
    post: (path, params, key) => call('POST', path, params, key),
    del: (path) => call('DELETE', path),
  };
}

// Vérifie l'en-tête Stripe-Signature (HMAC-SHA256 de « horodatage.corps » avec le secret du webhook)
// et renvoie l'événement. Refuse un événement de plus de 5 minutes (rejeu).
export function verifyWebhook(payload: Buffer, header: string | undefined, secret: string, nowMs = Date.now()): StripeObject {
  const parts = String(header || '').split(',').map((p) => p.split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length) throw new StripeError('Signature Stripe absente.', 400);
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${payload.toString('utf8')}`).digest('hex');
  const ok = sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
  if (!ok) throw new StripeError('Signature Stripe invalide.', 400);
  if (Math.abs(nowMs / 1000 - t) > 300) throw new StripeError('Événement Stripe trop ancien.', 400);
  return JSON.parse(payload.toString('utf8'));
}

// Signature d'un corps, pour les tests (même calcul que Stripe).
export function signWebhook(payload: string, secret: string, nowMs = Date.now()): string {
  const t = Math.floor(nowMs / 1000);
  return `t=${t},v1=${crypto.createHmac('sha256', secret).update(`${t}.${payload}`).digest('hex')}`;
}

// Fin de période : sur l'abonnement (anciennes versions de l'API) ou sur sa ligne (versions récentes).
export const subPeriodEnd = (sub: StripeObject): number | null => {
  const s = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  return s ? s * 1000 : null;
};
// Abonnement d'une facture : champ direct (anciennes versions) ou sous parent.subscription_details (récentes).
export const invoiceSubscription = (inv: StripeObject): string | null => {
  const s = inv.subscription ?? inv.parent?.subscription_details?.subscription;
  return s ? (typeof s === 'string' ? s : s.id) : null;
};
