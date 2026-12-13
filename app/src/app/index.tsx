import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { collection, onSnapshot, query, Timestamp, where } from 'firebase/firestore';
import { authenticate, configured, db } from '../lib/firebase';
import { contributorId, isActiveReport, publishManual, withdrawReport, type LiveReport } from '../lib/liveReports';
import { summarizeRoomProfiles, type Level } from '../lib/classifiers';
import AcousticProfileView from '../components/AcousticProfileView';
import Sensing from '../components/Sensing';

const levels: { id: Level; label: string; description: string; color: string }[] = [
  { id: 'quiet', label: 'Quiet', description: 'Easy to focus', color: '#4d806b' },
  { id: 'moderate', label: 'Moderate', description: 'Some conversation', color: '#b78342' },
  { id: 'busy', label: 'Busy', description: 'Lots of activity', color: '#ad675d' },
];
export default function Home() {
  const [room, setRoom] = useState('');
  const [joined, setJoined] = useState('');
  const [reports, setReports] = useState<LiveReport[]>([]);
  const [userId, setUserId] = useState('');
  const [selected, setSelected] = useState<Level | null>(null);
  const [tab, setTab] = useState<'explore' | 'contribute' | 'research'>('explore');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (!joined || !db) return;
    // Filter at subscription time to avoid loading old documents; the UI clock
    // independently expires reports even if the listener receives no new writes.
    const recent = query(collection(db, 'rooms', joined, 'liveReports'), where('expireAt', '>', Timestamp.fromMillis(Date.now())));
    return onSnapshot(recent, snapshot => {
      setReports(snapshot.docs.map(d => ({ ...d.data(), id: d.id } as LiveReport))); setNow(Date.now()); setError('');
    }, () => { setReports([]); setError('Could not load room updates. Check your connection and Firebase rules.'); });
  }, [joined]);
  const active = useMemo(() => reports.filter(report => isActiveReport(report, now)), [reports, now]);
  const latest = useMemo(() => {
    const byContributor = new Map<string, LiveReport>();
    for (const report of active) {
      const id = contributorId(report);
      const previous = byContributor.get(id);
      if (!previous || report.updatedAt!.toMillis() > previous.updatedAt!.toMillis()) byContributor.set(id, report);
    }
    return [...byContributor.values()];
  }, [active]);
  const counts = levels.map(level => latest.filter(report => report.level === level.id).length);
  const max = Math.max(...counts);
  const winners = levels.filter((_, i) => counts[i] === max);
  const consensus = max > 0 && winners.length === 1 ? winners[0] : null;
  const profiles = active.flatMap(report => report.source === 'automatic' && report.profile ? [report.profile] : []);
  const roomProfile = summarizeRoomProfiles(profiles);
  const newest = active.length ? Math.max(...active.map(report => report.updatedAt!.toMillis())) : null;
  function leave() {
    if (userId) {
      // Do not block navigation if the device is offline; expiry is the fallback.
      void withdrawReport(joined, userId, 'manual').catch(() => {});
      void withdrawReport(joined, userId, 'automatic').catch(() => {});
    }
    setJoined(''); setReports([]); setSelected(null); setError('');
  }
  async function join() {
    const id = room.trim().toLowerCase();
    if (!/^[a-z0-9-]{1,40}$/.test(id)) { setError('Use 1–40 letters, numbers, or hyphens for the room code.'); return; }
    setLoading(true); setError('');
    try { const user = await authenticate(); setUserId(user.uid); setJoined(id); setSelected(null); setTab('explore'); }
    catch { setError('Could not connect. Check Firebase configuration and anonymous sign-in.'); }
    finally { setLoading(false); }
  }
  async function share() {
    if (!selected || !db) return;
    setLoading(true); setError('');
    try {
      const user = await authenticate();
      await publishManual(joined, user.uid, selected);
      setTab('explore');
    } catch (cause) {
      const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : '';
      setError(code === 'permission-denied'
        ? 'Could not share: Firebase denied access. Deploy the updated Firestore rules and try again.'
        : 'Could not share your update. Check your connection and try again.');
    }
    finally { setLoading(false); }
  }
  return <SafeAreaView style={s.safe}><ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
    <View style={s.header}><View><Text style={s.brand}>QUIETSPACE</Text><Text style={s.headerSub}>Find your focus.</Text></View><View style={s.mark}><Text style={s.markText}>◡</Text></View></View>
    <Text style={s.eyebrow}>A LITTLE MORE ROOM TO THINK</Text>
    <Text style={s.title}>{joined ? 'Your space,\nat a glance.' : 'Find a quieter\nplace to focus.'}</Text>
    <Text style={s.intro}>{joined ? 'A shared picture of the room, shaped by people there.' : 'Check in with your community and see how a space feels right now.'}</Text>
    {!configured && <View style={s.notice}><Text style={s.noticeText}>Firebase setup is needed before rooms can connect. See the project README.</Text></View>}
    {!joined ? <View style={s.card}><Text style={s.cardTitle}>Enter a room</Text><Text style={s.body}>Use the room code shared by your group. Sign-in is anonymous; you can explore without enabling the microphone. Room codes are not private access controls.</Text><TextInput accessibilityLabel="Room code" autoCapitalize="none" autoCorrect={false} value={room} onChangeText={setRoom} placeholder="e.g. library-east" placeholderTextColor="#999e96" style={s.input} onSubmitEditing={join}/><Pressable accessibilityRole="button" onPress={join} disabled={loading || !configured} style={[s.button, (!configured || loading) && s.disabled]}><Text style={s.buttonText}>{loading ? 'Connecting…' : 'Explore room  →'}</Text></Pressable></View> : <>
      <View style={s.roomRow}><View><Text style={s.smallLabel}>CURRENT ROOM</Text><Text style={s.roomName}>{joined}</Text></View><Pressable accessibilityRole="button" onPress={leave}><Text style={s.link}>Change room</Text></Pressable></View>
      <View style={s.tabs}>{(['explore', 'contribute', 'research'] as const).map(t => <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabActive]}><Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'explore' ? 'Explore' : t === 'contribute' ? 'Contribute' : 'Research'}</Text></Pressable>)}</View>
      {tab === 'explore' ? <View style={s.card}><Text style={s.cardTitle}>What does this room sound like?</Text><Text style={s.body}>{latest.length ? `${latest.length} recent contributing ${latest.length === 1 ? 'session' : 'sessions'}.` : 'No recent contributions. This does not mean the room is quiet.'}{newest !== null ? ` Last update ${Math.max(0, Math.floor((now-newest)/1000))}s ago.` : ''}</Text>
        {roomProfile ? <AcousticProfileView frequencies={roomProfile.frequencies} minDbfs={roomProfile.minDbfs} maxDbfs={roomProfile.maxDbfs} note={`Average detection frequency across ${roomProfile.contributors} recent automatic ${roomProfile.contributors === 1 ? 'contributor' : 'contributors'}. Intensity is the range across devices.`}/> : <View style={s.notice}><Text style={s.noticeText}>No recent automatic acoustic profiles. Manual reports do not measure sound types.</Text></View>}
        <View style={s.divider}/><Text style={s.smallLabel}>OPTIONAL OVERALL SUMMARY</Text><View style={s.statusRow}><View style={[s.dot, {backgroundColor: consensus?.color ?? '#a6aea3'}]}/><Text style={s.status}>{consensus?.label ?? (max ? 'Mixed' : 'No agreed summary')}</Text></View><Text style={s.body}>Subjective or heuristic summaries; choose a room using the sound types above.</Text>
        {levels.map((level, i) => <View style={s.countRow} key={level.id}><View style={[s.miniDot,{backgroundColor:level.color}]}/><Text style={s.countLabel}>{level.label}</Text><Text style={s.count}>{counts[i]}</Text></View>)}
        <Pressable accessibilityRole="button" onPress={() => setTab('contribute')} style={s.secondary}><Text style={s.secondaryText}>Share an update  →</Text></Pressable></View> : tab === 'contribute' ? <View style={s.card}><Text style={s.cardTitle}>How does it feel?</Text><Text style={s.body}>Choose the condition that best describes the room right now.</Text>{levels.map(l => <Pressable accessibilityRole="radio" accessibilityState={{checked: selected === l.id}} key={l.id} onPress={() => setSelected(l.id)} style={[s.option, selected === l.id && s.optionSelected]}><View style={[s.dot, {backgroundColor: l.color}]}/><View style={s.optionText}><Text style={s.optionTitle}>{l.label}</Text><Text style={s.optionSub}>{l.description}</Text></View><Text style={s.radio}>{selected === l.id ? '●' : '○'}</Text></Pressable>)}<Pressable accessibilityRole="button" onPress={share} disabled={!selected || loading} style={[s.button, (!selected || loading) && s.disabled]}><Text style={s.buttonText}>{loading ? 'Sharing…' : 'Share with room  →'}</Text></Pressable><Text style={s.privacy}>Your selection expires after 15 minutes. No audio is sent.</Text></View> : null}
      <Sensing key={joined} room={joined} research={tab === 'research'}/>
    </>}
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}{loading && <ActivityIndicator color="#426f5d" style={{marginTop: 12}}/>}
    <Text style={s.footer}>A calmer place starts together.  ✳</Text>
  </ScrollView></SafeAreaView>;
}
const s = StyleSheet.create({safe:{flex:1,backgroundColor:'#f6f5ef'},page:{padding:24,paddingBottom:45,maxWidth:600,width:'100%',alignSelf:'center'},header:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:52},brand:{fontSize:13,fontWeight:'800',letterSpacing:2,color:'#294c3e'},headerSub:{fontSize:12,color:'#7a877b',marginTop:3},mark:{width:42,height:42,borderRadius:21,backgroundColor:'#dbe9d9',alignItems:'center',justifyContent:'center'},markText:{fontSize:28,color:'#436f58',lineHeight:33},eyebrow:{fontSize:10,letterSpacing:1.8,fontWeight:'800',color:'#77927d',marginBottom:14},title:{fontSize:38,lineHeight:44,letterSpacing:-1.4,fontWeight:'700',color:'#263e33'},intro:{fontSize:15,lineHeight:23,color:'#748074',marginTop:13,marginBottom:27},card:{backgroundColor:'#fff',borderRadius:22,padding:22,shadowColor:'#324b37',shadowOpacity:0.06,shadowRadius:18,shadowOffset:{width:0,height:5},elevation:2},cardTitle:{fontSize:21,fontWeight:'700',color:'#293f34',marginBottom:7},body:{fontSize:14,lineHeight:21,color:'#7b877b'},input:{height:54,borderWidth:1,borderColor:'#e0e7dd',borderRadius:12,paddingHorizontal:15,marginTop:22,marginBottom:12,color:'#293f34',fontSize:15},button:{backgroundColor:'#355e4b',borderRadius:12,padding:17,alignItems:'center'},buttonText:{color:'white',fontSize:14,fontWeight:'700'},disabled:{opacity:0.45},notice:{backgroundColor:'#f8ecd3',borderRadius:12,padding:14,marginBottom:16},noticeText:{color:'#725c32',lineHeight:20},roomRow:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:20},smallLabel:{fontSize:10,fontWeight:'800',letterSpacing:1.4,color:'#98a498'},roomName:{fontSize:20,fontWeight:'700',color:'#294438',marginTop:5},link:{fontSize:13,color:'#4c7c61',fontWeight:'700'},tabs:{flexDirection:'row',backgroundColor:'#e9eee6',borderRadius:13,padding:4,marginBottom:16},tab:{flex:1,alignItems:'center',padding:12,borderRadius:10},tabActive:{backgroundColor:'white'},tabText:{color:'#879489',fontWeight:'700'},tabTextActive:{color:'#365e49'},statusRow:{flexDirection:'row',alignItems:'center',marginTop:18,marginBottom:8},dot:{width:13,height:13,borderRadius:7,marginRight:12},status:{fontSize:25,fontWeight:'700',color:'#2d4839'},divider:{height:1,backgroundColor:'#eef1eb',marginVertical:20},countRow:{flexDirection:'row',alignItems:'center',paddingVertical:8},miniDot:{width:8,height:8,borderRadius:4,marginRight:11},countLabel:{flex:1,color:'#6b786c',fontSize:14},count:{fontWeight:'700',color:'#3e5849'},secondary:{marginTop:22,borderRadius:12,borderWidth:1,borderColor:'#d7e5d8',padding:16,alignItems:'center'},secondaryText:{color:'#426f55',fontWeight:'700'},option:{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:'#edf0eb',borderRadius:12,padding:15,marginTop:10},optionSelected:{borderColor:'#729b7c',backgroundColor:'#f4f8f2'},optionText:{flex:1},optionTitle:{fontWeight:'700',color:'#344b3d'},optionSub:{fontSize:12,color:'#8b988c',marginTop:3},radio:{color:'#5d8b69',fontSize:20},privacy:{fontSize:12,lineHeight:18,color:'#99a49a',textAlign:'center',marginTop:16},error:{color:'#a3473d',marginTop:16,lineHeight:20},footer:{textAlign:'center',fontSize:12,color:'#a2aea1',marginTop:42}});
