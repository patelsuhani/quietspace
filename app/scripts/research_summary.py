#!/usr/bin/env python3
"""Summarize actual exported QuietSpace observations, not synthetic model performance."""
import argparse
import json
from pathlib import Path
from statistics import median
from html import escape
from collections import Counter
from calibrate import read_csv, number, binary_metrics, level_metrics, CATEGORIES, LEVELS

def percentile95(values):
    values = sorted(values)
    pos = .95*(len(values)-1)
    lo = int(pos)
    return values[lo] + (pos-lo)*(values[min(lo+1,len(values)-1)]-values[lo])

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('csv', nargs='+', type=Path)
    p.add_argument('--output', type=Path, default=Path('quietspace-results.svg'))
    p.add_argument('--json', type=Path, default=Path('quietspace-summary.json'))
    args = p.parse_args()
    rows = read_csv(args.csv)
    if not rows: raise SystemExit('No observations.')
    result = dict(windows=len(rows), sessions=len({r['session'] for r in rows}), classifiers={}, categories={}, latency={}, session_info={})
    for name in ('rms','peak','speech','events','hybrid'):
        observed = [r for r in rows if r.get(name) in LEVELS]
        if not observed: continue
        labeled = [r for r in observed if r.get('reference_label') in LEVELS]
        result['classifiers'][name] = dict(counts=dict(Counter(r[name] for r in observed)),
            metrics=level_metrics([r['reference_label'] for r in labeled],[r[name] for r in labeled]) if labeled else None)
    for c in CATEGORIES:
        labeled = [r for r in rows if r.get('sound_labels_enabled') == '1' and number(r,c+'_score') is not None]
        if labeled:
            result['categories'][c] = binary_metrics([c in r.get('reference_sounds','').split(';') for r in labeled],
                                                      [number(r,c+'_score') >= 0.30 for r in labeled])
    for key in ('inference_ms','classification_ms','rms_ms','peak_ms','speech_ms','events_ms','hybrid_ms'):
        values = [number(r,key) for r in rows if number(r,key) is not None and number(r,key) >= 0]
        if values: result['latency'][key] = dict(n=len(values),median_ms=median(values),p95_ms=percentile95(values))
    for session in sorted({r['session'] for r in rows}):
        observations = sorted([r for r in rows if r['session']==session],key=lambda r:r['time'])
        battery = [number(r,'battery_level') for r in observations if number(r,'battery_level') is not None and 0 <= number(r,'battery_level') <= 1]
        result['session_info'][session] = dict(windows=len(observations), start=observations[0]['time'],end=observations[-1]['time'],
            platform=observations[0].get('platform',''), app_states=dict(Counter(r.get('app_state','') for r in observations)),
            battery_start=battery[0] if battery else None,battery_end=battery[-1] if battery else None,
            battery_change_percentage_points=100*(battery[-1]-battery[0]) if len(battery)>1 else None)
    args.json.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    bars = [(name, x['metrics']['macro_f1'], x['metrics']['n']) for name,x in result['classifiers'].items() if x['metrics']]
    bars += [(name, x['f1'], x['n']) for name,x in result['categories'].items() if x['positives'] and x['negatives']]
    height = 110+len(bars)*40
    svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="800" height="{height}" viewBox="0 0 800 {height}">',
           '<rect width="100%" height="100%" fill="white"/>',
           '<text x="24" y="28" font-family="sans-serif" font-size="20">QuietSpace: observer agreement</text>',
           '<text x="24" y="52" font-family="sans-serif" font-size="12">Overall macro F1 and sound-type F1; descriptive, not an independent held-out evaluation.</text>']
    if not bars: svg.append('<text x="24" y="88" font-family="sans-serif" font-size="14">Insufficient labeled observations for F1 chart.</text>')
    for i,(label,value,n) in enumerate(bars):
        y=75+i*40
        svg += [f'<text x="24" y="{y+17}" font-family="sans-serif" font-size="14">{escape(label)}</text>',
                f'<rect x="180" y="{y}" width="440" height="22" fill="#e9eee6"/>',
                f'<rect x="180" y="{y}" width="{440*value:.2f}" height="22" fill="#558875"/>',
                f'<text x="630" y="{y+17}" font-family="sans-serif" font-size="13">{value:.2f} (n={n})</text>']
    svg.append('</svg>')
    args.output.write_text('\n'.join(svg),encoding='utf-8')
    print(json.dumps(result,indent=2))
    print(f'Wrote {args.json} and {args.output}. Battery readings are coarse and not energy measurements.')

if __name__ == '__main__':
    main()
