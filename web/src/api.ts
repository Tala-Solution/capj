// Appels à l'API CapJ. L'en-tête X-Requested-With est exigé par le serveur (protection CSRF).
import { actionReussie } from './mesure';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api<T = unknown>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'capj' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Erreur', res.status, data.code);
  actionReussie(method, url);
  return data as T;
}

// Envoi d'un fichier (corps brut) avec suivi de progression : fetch ne sait pas suivre l'envoi, d'où XMLHttpRequest.
export function uploadFile<T = unknown>(url: string, file: Blob & { name?: string }, onProgress?: (pct: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'capj');
    xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name || 'fichier'));
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    if (onProgress) xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      let data: { error?: string; code?: string } = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* réponse vide */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else reject(new ApiError(data.error || (xhr.status === 413 ? 'Fichier trop volumineux.' : 'Envoi impossible.'), xhr.status, data.code));
    };
    xhr.onerror = () => reject(new ApiError('Connexion interrompue pendant l\'envoi.', 0));
    xhr.send(file);
  });
}
