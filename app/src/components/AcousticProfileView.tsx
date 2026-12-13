import { StyleSheet, Text, View } from 'react-native';
import { categories, categoryLabels, persistenceLabel, type CategoryValues } from '../lib/classifiers';

export default function AcousticProfileView({ frequencies, minDbfs, maxDbfs, note }: {
  frequencies: CategoryValues; minDbfs: number; maxDbfs: number; note: string;
}) {
  return <View style={s.profile}>
    <Text style={s.heading}>Acoustic profile</Text>
    <Text style={s.copy}>{note}</Text>
    {categories.map(category => {
      const percent = Math.round(frequencies[category] * 100);
      return <View key={category} style={s.row}>
        <View style={s.top}><Text style={s.label}>{categoryLabels[category]}</Text><Text style={s.value}>{percent}%</Text></View>
        <View style={s.track}><View style={[s.fill, {width: `${percent}%`}]}/></View>
        <Text style={s.copy}>{persistenceLabel(frequencies[category])}</Text>
      </View>;
    })}
    <Text style={s.heading}>Overall relative intensity</Text>
    <Text style={s.intensity}>{minDbfs === maxDbfs ? minDbfs.toFixed(1) : `${minDbfs.toFixed(1)} to ${maxDbfs.toFixed(1)}`} dBFS</Text>
    <Text style={s.copy}>Detection percentages can overlap. Zero means not detected in the sampled windows, not proof of absence. dBFS is device-relative, not calibrated dB SPL or individual sound loudness. Detection thresholds are experimental.</Text>
  </View>;
}
const s = StyleSheet.create({
  profile:{marginVertical:16},heading:{fontSize:17,fontWeight:'700',color:'#293f34',marginBottom:8},
  copy:{fontSize:12,lineHeight:18,color:'#748074'},row:{marginVertical:7},
  top:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
  label:{fontSize:14,fontWeight:'600',color:'#344b3d',flex:1},value:{fontSize:14,fontWeight:'700',color:'#355e4b'},
  track:{height:7,backgroundColor:'#e9eee6',borderRadius:8,marginVertical:5,overflow:'hidden'},
  fill:{height:7,backgroundColor:'#558875',borderRadius:8},intensity:{fontSize:21,fontWeight:'700',color:'#355e4b',marginBottom:6},
});
