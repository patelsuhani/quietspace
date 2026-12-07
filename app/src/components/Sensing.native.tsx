import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { AudioModule, setAudioModeAsync, useAudioStream, type AudioStreamBuffer } from 'expo-audio';
import { useTensorflowModel } from 'react-native-fast-tflite';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { authenticate, db } from '../lib/firebase';

type Level = 'quiet' | 'moderate' | 'busy';
const WINDOW = 15600;
const INTERVAL = 30000;

// Provisional mapping: YAMNet detects sound events, not study-space comfort.
function classify(scores: Float32Array): Level {
  const loud = Math.max(...Array.from(scores.slice(6, 12)), ...Array.from(scores.slice(61, 67)));
  const speech = Math.max(scores[0], scores[2], scores[63], scores[64], scores[65]);
  return loud >= 0.4 ? 'busy' : speech >= 0.3 ? 'moderate' : 'quiet';
}

export default function Sensing({ room }: { room: string }) {
  // Metro resolves bundled model assets with require.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const model = useTensorflowModel(require('../../assets/yamnet.tflite'), []);
  const [message, setMessage] = useState('Microphone is off.');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const buffer = useRef<number[]>([]);
  const lastSent = useRef(0);
  const inferring = useRef(false);
  const uid = useRef('');
  const modelRef = useRef(model);
  useEffect(() => { modelRef.current = model; }, [model]);
  const onBuffer = useCallback((chunk: AudioStreamBuffer) => {
    if (!running.current || inferring.current || !chunk.sampleRate || !chunk.channels) return;
    const input = new Float32Array(chunk.data);
    const step = chunk.sampleRate / 16000;
    // Sample each buffer at 16 kHz and mix channels to mono.
    for (let i = 0; i < input.length / chunk.channels; i += step) {
      const frame = Math.floor(i) * chunk.channels;
      let value = 0;
      for (let c = 0; c < chunk.channels; c++) value += input[frame + c] || 0;
      buffer.current.push(value / chunk.channels);
    }
    if (buffer.current.length < WINDOW || Date.now() - lastSent.current < INTERVAL) {
      if (buffer.current.length > WINDOW * 2) buffer.current = buffer.current.slice(-WINDOW);
      return;
    }
    const state = modelRef.current;
    if (state.state !== 'loaded' || !db) return;
    const samples = Float32Array.from(buffer.current.slice(-WINDOW));
    buffer.current = [];
    inferring.current = true;
    lastSent.current = Date.now();
    void (async () => {
      try {
        const result = await state.model.run([samples.buffer]);
        const scores = new Float32Array(result[0]);
        if (scores.length !== 521) throw new Error('Unexpected model output');
        const level = classify(scores);
        if (!running.current) return;
        await setDoc(doc(db, 'rooms', room, 'reports', uid.current), { level, updatedAt: serverTimestamp() });
        if (running.current) setMessage(`Last shared: ${level}. Updating about every 30 seconds.`);
      } catch {
        if (running.current) setMessage('Could not classify or share audio. Stop and try again.');
      } finally { inferring.current = false; }
    })();
  }, [room]);
  const { stream, isStreaming } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: 'float32', onBuffer });
  const stop = useCallback(() => {
    running.current = false;
    buffer.current = [];
    stream.stop();
    setMessage('Microphone is off.');
  }, [stream]);
  useEffect(() => {
    mounted.current = true;
    const sub = AppState.addEventListener('change', state => { if (state !== 'active' && running.current) stop(); });
    return () => { mounted.current = false; sub.remove(); running.current = false; stream.stop(); };
  }, [stop, stream]);
  async function start() {
    if (model.state !== 'loaded') return;
    setBusy(true);
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { setMessage('Microphone permission is needed to start sensing.'); return; }
      uid.current = (await authenticate()).uid;
      if (!mounted.current || AppState.currentState !== 'active') return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      if (!mounted.current || AppState.currentState !== 'active') return;
      lastSent.current = 0;
      running.current = true;
      await stream.start();
      if (!mounted.current || AppState.currentState !== 'active' || !running.current) { stream.stop(); return; }
      setMessage('Listening on device. Waiting for the first result…');
    } catch { running.current = false; setMessage('Could not start the microphone. Check permissions and try again.'); }
    finally { setBusy(false); }
  }
  return <View style={styles.box}><Text style={styles.title}>Automatic sensing</Text><Text style={styles.body}>With your permission, QuietSpace listens and classifies sound on this device. It shares only the room condition, not audio. Sensing stops when the app leaves the foreground.</Text><Text style={styles.status}>{model.state === 'loading' ? 'Loading sound model…' : model.state === 'error' ? 'Could not load the sound model.' : message}</Text><Pressable accessibilityRole="button" onPress={isStreaming ? stop : start} disabled={busy || model.state !== 'loaded'} style={[styles.button, (busy || model.state !== 'loaded') && { opacity: 0.5 }]}><Text style={styles.buttonText}>{isStreaming ? 'Stop sensing' : 'Start sensing'}</Text></Pressable></View>;
}
const styles = StyleSheet.create({box:{marginTop:24,borderTopWidth:1,borderColor:'#edf0eb',paddingTop:20},title:{fontSize:17,fontWeight:'700',color:'#293f34'},body:{fontSize:13,lineHeight:20,color:'#748074',marginTop:8},status:{fontSize:13,lineHeight:20,color:'#426f55',marginVertical:12},button:{borderWidth:1,borderColor:'#aac4ad',borderRadius:12,padding:14,alignItems:'center'},buttonText:{color:'#355e4b',fontWeight:'700'}});
