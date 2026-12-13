import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { categories, type AcousticProfile, type Algorithm, type Category, type CategoryValues, type Classification } from './classifiers';

export type ResearchRow = { time: string; session: string; selected: Algorithm; classifications: Classification; inferenceMs: number; classificationMs: number; classifierMs?: Record<Algorithm, number>; aggregate?: string | null; features?: { rms: number; peak: number; speech: number; loud: number; dbfs?: number; categoryScores?: CategoryValues }; profile?: AcousticProfile | null; referenceSounds?: Category[] | null; platform?: string; battery: number | null; batteryState: string; appState: string; sampleRate: number; reference: string };
const file = () => new File(Paths.document, 'quietspace-research.json');
export function readRows(): ResearchRow[] {
  const source = file();
  if (!source.exists) return [];
  const data: unknown = JSON.parse(source.textSync());
  if (!Array.isArray(data)) throw new Error('Research data is invalid');
  return data as ResearchRow[];
}
export function saveRows(rows: ResearchRow[]) { file().write(JSON.stringify(rows)); }
export function toCsv(rows: ResearchRow[]): string {
  const header = ['time','session','selected','rms','peak','speech','events','inference_ms','classification_ms','rms_ms','peak_ms','speech_ms','events_ms','aggregate','rms_value','peak_value','speech_score','loud_score','battery_level','battery_state','app_state','input_sample_rate','reference_label','hybrid','hybrid_ms','dbfs','platform','sound_labels_enabled','reference_sounds','profile_window_count',...categories.map(c => c + '_score'),...categories.map(c => c + '_frequency')];
  const quote = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [header.join(','), ...rows.map(r => [r.time,r.session,r.selected,r.classifications.rms,r.classifications.peak,r.classifications.speech,r.classifications.events,r.inferenceMs,r.classificationMs,r.classifierMs?.rms,r.classifierMs?.peak,r.classifierMs?.speech,r.classifierMs?.events,r.aggregate,r.features?.rms,r.features?.peak,r.features?.speech,r.features?.loud,r.battery,r.batteryState,r.appState,r.sampleRate,r.reference,r.classifications.hybrid,r.classifierMs?.hybrid,r.features?.dbfs,r.platform,r.referenceSounds == null ? '' : '1',r.referenceSounds?.join(';'),r.profile?.windowCount,...categories.map(c => r.features?.categoryScores?.[c]),...categories.map(c => r.profile?.frequencies[c])].map(quote).join(','))].join('\r\n') + '\r\n';
}
export async function shareCsv(rows: ResearchRow[]) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is unavailable on this device');
  const output = new File(Paths.cache, 'quietspace-research.csv');
  output.write(toCsv(rows));
  await Sharing.shareAsync(output.uri, { mimeType: 'text/csv', dialogTitle: 'Export research data', UTI: 'public.comma-separated-values-text' });
}
