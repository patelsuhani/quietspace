#!/usr/bin/env python3
"""Summarize exported QuietSpace CSV and produce a standalone SVG chart."""
import argparse
import csv
from collections import Counter
from html import escape
from pathlib import Path
from statistics import median

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('csv', type=Path)
parser.add_argument('--output', type=Path, default=Path('quietspace-results.svg'))
args = parser.parse_args()
with args.csv.open(newline='', encoding='utf-8-sig') as source:
    rows = list(csv.DictReader(source))
if not rows:
    raise SystemExit('No observations found.')
algorithms = ('rms', 'peak', 'speech', 'events')
levels = ('quiet', 'moderate', 'busy')
if not set((*algorithms, 'inference_ms')).issubset(rows[0]):
    raise SystemExit('CSV is missing required columns.')
counts = {name: Counter(row[name] for row in rows) for name in algorithms}
latencies = [float(row['inference_ms']) for row in rows if row.get('inference_ms')]
labeled = [row for row in rows if row.get('reference_label') in levels]
print(f'Observations: {len(rows)}; sessions: {len(set(row.get("session", "") for row in rows))}')
if latencies:
    print(f'YAMNet median inference time: {median(latencies):.1f} ms (n={len(latencies)})')
for name in algorithms:
    times = [float(row[f'{name}_ms']) for row in rows if row.get(f'{name}_ms')]
    if times: print(f'{name} median classifier time: {median(times):.3f} ms (n={len(times)})')
    matches = sum(row[name] == row['reference_label'] for row in labeled)
    print(f'{name}: {dict(counts[name])}' + (f'; observer agreement: {matches}/{len(labeled)} ({matches/len(labeled):.1%})' if labeled else '; no observer labels'))
colors = {'quiet': '#558875', 'moderate': '#cc9c57', 'busy': '#bf7167'}
svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="800" height="360" viewBox="0 0 800 360">', '<rect width="800" height="360" fill="white"/>', '<text x="30" y="35" font-family="sans-serif" font-size="20">Classifier outputs by observation</text>', f'<text x="30" y="58" font-family="sans-serif" font-size="12">{len(rows)} observations; experimental thresholds, not validated accuracy</text>']
for i, name in enumerate(algorithms):
    y = 90 + i * 55
    svg.append(f'<text x="30" y="{y+18}" font-family="sans-serif" font-size="14">{escape(name)}</text>')
    x = 120.0
    for level in levels:
        width = 500 * counts[name][level] / len(rows)
        svg.append(f'<rect x="{x:.2f}" y="{y}" width="{width:.2f}" height="24" fill="{colors[level]}"/>')
        if width > 28: svg.append(f'<text x="{x+6:.2f}" y="{y+17}" fill="white" font-family="sans-serif" font-size="12">{counts[name][level]}</text>')
        x += width
for i, level in enumerate(levels):
    x = 140 + i * 150
    svg.append(f'<rect x="{x}" y="320" width="14" height="14" fill="{colors[level]}"/><text x="{x+20}" y="332" font-family="sans-serif" font-size="13">{level}</text>')
svg.append('</svg>')
args.output.write_text('\n'.join(svg), encoding='utf-8')
print(f'Chart: {args.output}')
