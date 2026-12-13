import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AudioModule, setAudioModeAsync, useAudioStream, type AudioStreamBuffer } from 'expo-audio';
import * as Battery from 'expo-battery';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { authenticate, db } from '../lib/firebase';
import { algorithmLabels, algorithms, aggregateRecent, benchmarkClassifiers, calibrationFeatures, acousticFeatures, aggregateAcoustic, categories, categoryLabels, Resampler, type AcousticObservation, type AcousticProfile, type Algorithm, type Category, type Level } from '../lib/classifiers';
import { readRows, saveRows, shareCsv, type ResearchRow } from '../lib/research';
import { publishAutomatic, withdrawReport } from '../lib/liveReports';
import AcousticProfileView from './AcousticProfileView';

const WINDOW = 15600;
const SAMPLE_INTERVAL = 5000;
const SHARE_INTERVAL = 30000;
export default function Sensing({ room, research = false }: { room: string; research?: boolean }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const model = useTensorflowModel(require('../../assets/yamnet.tflite'), []);
  const [message, setMessage] = useState('Microphone is off.');
  const [busy, setBusy] = useState(false);
  const [algorithm, setAlgorithm] = useState<Algorithm>('hybrid');
  const [reference, setReference] = useState<Level | 'unlabeled'>('unlabeled');
  const [referenceSounds, setReferenceSounds] = useState<Category[]>([]);
  const [labelSounds, setLabelSounds] = useState(false);
  const [localProfile, setLocalProfile] = useState<AcousticProfile | null>(null);
  const [background, setBackground] = useState(false);
  const [recordResearch, setRecordResearch] = useState(false);
  const [count, setCount] = useState(() => { try { return readRows().length; } catch { return 0; } });
  const [researchMessage, setResearchMessage] = useState('');
  const running = useRef(false);
  const mounted = useRef(true);
  const buffer = useRef<number[]>([]);
  const resampler = useRef(new Resampler());
  const lastSent = useRef(0);
  const lastSample = useRef(0);
  const sharing = useRef(false);
  const history = useRef<{ level: Level; time: number }[]>([]);
  const historyAlgorithm = useRef<Algorithm | null>(null);
  const inferring = useRef(false);
  const streamRef = useRef<{ stop: () => void } | null>(null);
  const wasStreaming = useRef(false);
  const uid = useRef('');
  const session = useRef('');
  const acousticHistory = useRef<AcousticObservation[]>([]);
  const modelRef = useRef(model);
  const config = useRef({ algorithm, background, recordResearch, reference, referenceSounds, labelSounds });
  useEffect(() => { modelRef.current = model; }, [model]);
  useEffect(() => { config.current = { algorithm, background, recordResearch, reference, referenceSounds, labelSounds }; }, [algorithm, background, recordResearch, reference, referenceSounds, labelSounds]);
  const onBuffer = useCallback((chunk: AudioStreamBuffer) => {
    if (!running.current || !chunk.sampleRate || !chunk.channels) return;
    try {
      buffer.current.push(...resampler.current.push(new Float32Array(chunk.data), chunk.sampleRate, chunk.channels));
    } catch { running.current = false; session.current = ''; buffer.current = []; history.current = []; acousticHistory.current = []; resampler.current.reset(); streamRef.current?.stop(); if (uid.current) void withdrawReport(room, uid.current, 'automatic').catch(() => {}); if (mounted.current) setLocalProfile(null); if (mounted.current) setMessage('Unsupported audio input. Microphone stopped.'); return; }
    if (buffer.current.length > WINDOW * 2) buffer.current = buffer.current.slice(-WINDOW);
    if (inferring.current || buffer.current.length < WINDOW || Date.now() - lastSample.current < SAMPLE_INTERVAL) return;
    const state = modelRef.current;
    if (state.state !== 'loaded' || !db) return;
    const samples = Float32Array.from(buffer.current.slice(-WINDOW));
    buffer.current = []; inferring.current = true; lastSample.current = Date.now();
    const selected = config.current.algorithm;
    const logEnabled = config.current.recordResearch;
    const reference = config.current.reference;
    const referenceSounds = config.current.labelSounds ? [...config.current.referenceSounds] : null;
    const sessionId = session.current;
    const observedState = AppState.currentState ?? 'unknown';
    void (async () => {
      try {
        const startTime = performance.now();
        const result = await state.model.run([samples.buffer]);
        const inferenceMs = performance.now() - startTime;
        const classifyStart = performance.now();
        const scores = new Float32Array(result[0]);
        const { outputs, durations } = benchmarkClassifiers(samples, scores);
        const classificationMs = performance.now() - classifyStart;
        const acoustic = acousticFeatures(samples, scores);
        const features = logEnabled ? { ...calibrationFeatures(samples, scores), dbfs: acoustic.dbfs, categoryScores: acoustic.scores } : undefined;
        if (!running.current || session.current !== sessionId) return;
        if (historyAlgorithm.current !== selected) { history.current = []; historyAlgorithm.current = selected; }
        const sampledAt = Date.now();
        history.current.push({ level: outputs[selected], time: sampledAt });
        history.current = history.current.filter(item => sampledAt - item.time <= 35000).slice(-5);
        const aggregate = aggregateRecent(history.current, sampledAt);
        acousticHistory.current.push({ time: sampledAt, rms: acoustic.rms, scores: acoustic.scores });
        acousticHistory.current = acousticHistory.current.filter(item => sampledAt - item.time <= 35000).slice(-5);
        const profile = aggregateAcoustic(acousticHistory.current, sampledAt);
        if (mounted.current) setLocalProfile(profile);
        if (logEnabled) {
          let battery: number | null = null; let batteryState = 'unavailable';
          try { const power = await Battery.getPowerStateAsync(); battery = power.batteryLevel >= 0 ? power.batteryLevel : null; batteryState = String(power.batteryState); } catch { /* Battery data is optional. */ }
          const row: ResearchRow = { time: new Date().toISOString(), session: sessionId, selected, classifications: outputs, inferenceMs, classificationMs, classifierMs: durations, aggregate, features, battery, batteryState, appState: observedState, sampleRate: chunk.sampleRate, reference, referenceSounds, platform: Platform.OS, profile };
          try { const rows = readRows(); rows.push(row); saveRows(rows); if (mounted.current) setCount(rows.length); }
          catch { if (mounted.current) setResearchMessage('Research data could not be saved.'); }
        }
        if (!running.current || session.current !== sessionId) return;
        if (!profile) { if (mounted.current) setMessage('Listening; collecting at least three recent windows.'); return; }
        if (sharing.current || sampledAt - lastSent.current < SHARE_INTERVAL) return;
        sharing.current = true;
        lastSent.current = sampledAt;
        // A write can remain pending offline; do not block future local inference.
        void publishAutomatic(room, uid.current, aggregate, profile)
          .then(() => { if (running.current && session.current === sessionId && mounted.current) setMessage(`Acoustic profile shared${aggregate ? ` • ${aggregate}` : ' • overall summary mixed'}.`); })
          .catch(() => { if (running.current && session.current === sessionId && mounted.current) setMessage('Could not share the room update. Check your connection.'); })
          .finally(() => { sharing.current = false; });
      } catch { if (running.current && mounted.current) setMessage('Could not classify or share audio. Stop and try again.'); }
      finally { inferring.current = false; }
    })();
  }, [room]);
  const { stream, isStreaming } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: 'float32', onBuffer });
  useEffect(() => { streamRef.current = stream; return () => { streamRef.current = null; }; }, [stream]);
  const finishSession = useCallback(() => {
    // A queued delete follows any previous queued write for this report.
    if (session.current && uid.current) {
      void withdrawReport(room, uid.current, 'automatic').catch(() => {
        if (mounted.current) setMessage('Could not withdraw the report; it will expire.');
      });
    }
    acousticHistory.current = [];
    if (mounted.current) setLocalProfile(null);
  }, [room]);
  useEffect(() => {
    if (wasStreaming.current && !isStreaming && running.current) {
      finishSession(); running.current = false; session.current = ''; buffer.current = []; history.current = []; resampler.current.reset();
      setMessage('Microphone stopped or was interrupted. Start sensing again.');
    }
    wasStreaming.current = isStreaming;
  }, [isStreaming, finishSession]);
  const stop = useCallback(() => {
    finishSession();
    running.current = false; session.current = ''; buffer.current = []; history.current = []; historyAlgorithm.current = null; resampler.current.reset(); stream.stop();
    if (mounted.current) setMessage('Microphone is off.');
  }, [stream, finishSession]);
  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener('change', state => { if (state !== 'active' && running.current && !config.current.background) stop(); });
    return () => { mounted.current = false; sub.remove(); finishSession(); running.current = false; session.current = ''; stream.stop(); };
  }, [stop, stream, finishSession]);
  async function start() {
    if (model.state !== 'loaded') return;
    setBusy(true);
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { setMessage('Microphone permission is needed to start sensing.'); return; }
      uid.current = (await authenticate()).uid;
      if (!mounted.current || AppState.currentState !== 'active') return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, allowsBackgroundRecording: background });
      if (!mounted.current || AppState.currentState !== 'active') return;
      lastSent.current = 0; lastSample.current = 0; history.current = []; historyAlgorithm.current = null; acousticHistory.current = []; setLocalProfile(null); session.current = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`; running.current = true;
      await stream.start();
      if (!mounted.current || (!background && AppState.currentState !== 'active') || !running.current) { stream.stop(); return; }
      setMessage('Listening on device. Waiting for the first result…');
    } catch { running.current = false; setMessage('Could not start the microphone. Check permissions and try again.'); }
    finally { if (mounted.current) setBusy(false); }
  }
  async function exportData() { try { const rows = readRows(); if (!rows.length) { setResearchMessage('No research observations to export yet.'); return; } await shareCsv(rows); setResearchMessage('Export opened.'); } catch { setResearchMessage('Could not export research data.'); } }
  return <View style={styles.box}><Text style={styles.title}>{research ? 'Research mode' : 'Automatic sensing'}</Text>
    {!research ? <><Text style={styles.body}>With your permission, audio is analyzed on this device. Only recent sound-type detection frequencies, overall relative intensity and an optional summary are shared. {background ? 'Background sensing is enabled for this session; iOS may interrupt it.' : 'Sensing stops when the app leaves the foreground.'}</Text><Text style={styles.status}>{model.state === 'loading' ? 'Loading sound model…' : model.state === 'error' ? 'Could not load the sound model.' : message}</Text><Pressable accessibilityRole="button" onPress={isStreaming ? stop : start} disabled={busy || model.state !== 'loaded'} style={[styles.button, (busy || model.state !== 'loaded') && styles.disabled]}><Text style={styles.buttonText}>{isStreaming ? 'Stop sensing' : 'Start sensing'}</Text></Pressable></> : <>
      <Text style={styles.body}>Five exploratory classifiers evaluate the same audio window. The selected overall summary is optional; the sound-type profile is always shared when sufficient recent samples exist. Thresholds are not calibrated.</Text>
      {algorithms.map(a => <Pressable accessibilityRole="radio" accessibilityState={{checked: algorithm === a}} key={a} onPress={() => setAlgorithm(a)} style={styles.row}><Text style={styles.body}>{algorithm === a ? '●' : '○'}  {algorithmLabels[a]}</Text></Pressable>)}
      <Text style={styles.body}>Optional observer label for upcoming samples:</Text>
      {(['unlabeled', 'quiet', 'moderate', 'busy'] as const).map(label => <Pressable accessibilityRole="radio" accessibilityState={{checked: reference === label}} key={label} onPress={() => setReference(label)} style={styles.row}><Text style={styles.body}>{reference === label ? '●' : '○'}  {label}</Text></Pressable>)}
      <Pressable accessibilityRole="switch" accessibilityState={{checked: labelSounds}} onPress={() => setLabelSounds(!labelSounds)} style={styles.row}><Text style={styles.body}>{labelSounds ? '☑' : '☐'}  Label actual sound types for upcoming windows</Text></Pressable>
      {labelSounds && <><Text style={styles.body}>Select all present sound types; leave all unchecked for a labeled negative window.</Text>{categories.map(category => <Pressable key={category} accessibilityRole="checkbox" accessibilityState={{checked: referenceSounds.includes(category)}} onPress={() => setReferenceSounds(previous => previous.includes(category) ? previous.filter(value => value !== category) : [...previous, category])} style={styles.row}><Text style={styles.body}>{referenceSounds.includes(category) ? '☑' : '☐'}  {categoryLabels[category]}</Text></Pressable>)}</>}
      <Pressable accessibilityRole="switch" accessibilityState={{checked: recordResearch}} onPress={() => setRecordResearch(!recordResearch)} style={styles.row}><Text style={styles.body}>{recordResearch ? '☑' : '☐'}  Save research observations on this device</Text></Pressable>
      {Platform.OS === 'ios' && <Pressable accessibilityRole="switch" accessibilityState={{checked: background, disabled: isStreaming || busy}} disabled={isStreaming || busy} onPress={() => setBackground(!background)} style={styles.row}><Text style={styles.body}>{background ? '☑' : '☐'}  Allow experimental background sensing (set before starting)</Text></Pressable>}
      <Text style={styles.body}>{count} saved observations. CSV contains timestamps, sound category scores and labels, classifier results, timings, battery and app state; no audio, room code or account ID.</Text>
      <Pressable accessibilityRole="button" onPress={exportData} style={styles.button}><Text style={styles.buttonText}>Export CSV</Text></Pressable>
      {!!researchMessage && <Text accessibilityRole="alert" style={styles.status}>{researchMessage}</Text>}
    </>}
    {localProfile && <AcousticProfileView frequencies={localProfile.frequencies} minDbfs={localProfile.dbfs} maxDbfs={localProfile.dbfs} note={`This device • last ${localProfile.windowCount} sampled windows`}/>}
    </View>;
}
const styles = StyleSheet.create({box:{marginTop:24,borderTopWidth:1,borderColor:'#edf0eb',paddingTop:20},title:{fontSize:17,fontWeight:'700',color:'#293f34'},body:{fontSize:13,lineHeight:20,color:'#748074',marginTop:8},status:{fontSize:13,lineHeight:20,color:'#426f55',marginVertical:12},button:{borderWidth:1,borderColor:'#aac4ad',borderRadius:12,padding:14,alignItems:'center',marginTop:12},buttonText:{color:'#355e4b',fontWeight:'700'},disabled:{opacity:0.5},row:{paddingVertical:5}});
