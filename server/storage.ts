// Stockage du contenu des pièces jointes.
// Aujourd'hui : dans PostgreSQL (table attachment_data). Pour passer à un bucket S3 plus tard,
// il suffira d'écrire une autre implémentation de FileStore (put/get/remove sur une clé)
// et de la choisir dans createFileStore : le reste de l'application ne change pas.
import type { Db } from './db.ts';

export interface FileStore {
  put(attachmentId: number, data: Buffer): Promise<void>;
  get(attachmentId: number): Promise<Buffer | null>;
  remove(attachmentId: number): Promise<void>;
}

export function dbFileStore(db: Db): FileStore {
  return {
    async put(id, data) { await db.run('INSERT INTO attachment_data (attachment_id, data) VALUES (?, ?)', id, data); },
    async get(id) { return (await db.one<{ data: Buffer }>('SELECT data FROM attachment_data WHERE attachment_id = ?', id))?.data ?? null; },
    // Avec PostgreSQL, la suppression de la ligne attachments suffit (ON DELETE CASCADE) ; on l'écrit quand même
    // pour qu'un stockage externe (S3) ait le même contrat.
    async remove(id) { await db.run('DELETE FROM attachment_data WHERE attachment_id = ?', id); },
  };
}

export function createFileStore(db: Db): FileStore {
  return dbFileStore(db);
}

// Types d'image reconnus à leur signature (on ne fait pas confiance au type annoncé par le navigateur).
export function sniffImage(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 6 && (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a')) return 'image/gif';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}
