import { deleteDoc, doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import type { AcousticProfile, Level } from './classifiers';

export type ReportSource = 'manual' | 'automatic';
export const REPORT_TTL_MS = { manual: 15 * 60 * 1000, automatic: 90 * 1000 } as const;
export type LiveReport = { id: string; source: ReportSource; level: Level | null; updatedAt: Timestamp | null; expireAt: Timestamp; profile?: AcousticProfile };

function reportRef(room: string, uid: string, source: ReportSource) {
  if (!db) throw new Error('Firebase is not configured.');
  return doc(db, 'rooms', room, 'liveReports', uid + '_' + source);
}
export function publishManual(room: string, uid: string, level: Level) {
  return setDoc(reportRef(room, uid, 'manual'), {
    source: 'manual', level, updatedAt: serverTimestamp(),
    expireAt: Timestamp.fromMillis(Date.now() + REPORT_TTL_MS.manual),
  });
}
export function publishAutomatic(room: string, uid: string, level: Level | null, profile: AcousticProfile) {
  return setDoc(reportRef(room, uid, 'automatic'), {
    source: 'automatic', level, profile, updatedAt: serverTimestamp(),
    expireAt: Timestamp.fromMillis(Date.now() + REPORT_TTL_MS.automatic),
  });
}
export function withdrawReport(room: string, uid: string, source: ReportSource) {
  return deleteDoc(reportRef(room, uid, source));
}
export function isActiveReport(report: LiveReport, now: number) {
  if (report.source !== 'manual' && report.source !== 'automatic') return false;
  const updated = report.updatedAt?.toMillis();
  const expiry = report.expireAt?.toMillis();
  return updated !== undefined && expiry !== undefined && updated <= now &&
    now < Math.min(expiry, updated + REPORT_TTL_MS[report.source]);
}
export function contributorId(report: LiveReport) {
  return report.id.slice(0, -(report.source.length + 1));
}
