import { collection, doc, documentId, endAt, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, startAt } from 'firebase/firestore';
import { db } from './firebase';
import type { Level } from './classifiers';

// The authenticated UID prefix lets Firestore rules verify who created an entry.
export function historyEntry(room: string, uid: string) {
  if (!db) throw new Error('Firebase is not configured');
  const id = `${uid}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
  return doc(collection(db, 'rooms', room, 'history'), id);
}

export function saveHistory(room: string, uid: string, level: Level) {
  return setDoc(historyEntry(room, uid), { level, updatedAt: serverTimestamp() });
}

// Preserve the one old-style report before a new contribution replaces it.
export async function preserveLegacyReport(room: string, uid: string) {
  if (!db) throw new Error('Firebase is not configured');
  const entries = collection(db, 'rooms', room, 'history');
  const existing = await getDocs(query(entries, orderBy(documentId()), startAt(`${uid}_`), endAt(`${uid}_\uf8ff`)));
  if (!existing.empty) return;
  const report = await getDoc(doc(db, 'rooms', room, 'reports', uid));
  const level = report.data()?.level;
  if (level === 'quiet' || level === 'moderate' || level === 'busy') {
    await setDoc(doc(entries, `${uid}_legacy`), { level, updatedAt: serverTimestamp() });
  }
}
