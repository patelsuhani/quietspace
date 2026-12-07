#!/usr/bin/env python3
"""Summarize the baseline trial-log CSV; no raw audio is required."""
import argparse
import csv
import io
import re
from pathlib import Path
from statistics import median

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('csv', type=Path, help='Baseline Trials worksheet exported as CSV')
args = parser.parse_args()
raw = args.csv.read_bytes()
try:
    text = raw.decode('utf-8-sig')
except UnicodeDecodeError:
    text = raw.decode('cp1252')
rows = list(csv.reader(io.StringIO(text, newline="")))
header_index = next((i for i, row in enumerate(rows) if row and row[0].strip() == 'Scenario ID'), None)
if header_index is None:
    raise SystemExit('Could not find the Scenario ID header in this CSV.')
headers = rows[header_index]
required = {'Scenario ID', 'Repeat', 'Target', 'Trial length (s)', 'Inst. noisy alerts (#)', 'Aggregated noisy alerts (#)', 'Inst. detection (s)', 'Aggreg. detection (s)', 'Observations / conditions', 'Data entered?'}
if not required.issubset(headers):
    raise SystemExit('Missing required trial-log columns: ' + ', '.join(sorted(required - set(headers))))
trials = [dict(zip(headers, row)) for row in rows[header_index + 1:] if row and row[0].strip()]
measured = [r for r in trials if r.get('Inst. noisy alerts (#)', '').strip() and r.get('Aggregated noisy alerts (#)', '').strip()]
print(f'Planned rows: {len(trials)}; rows with both alert counts: {len(measured)}')
for target in ('Quiet', 'Noisy', 'Review'):
    group = [r for r in measured if r['Target'].strip().lower() == target.lower()]
    try:
        instant = sum(int(r['Inst. noisy alerts (#)']) for r in group)
        aggregated = sum(int(r['Aggregated noisy alerts (#)']) for r in group)
    except ValueError:
        raise SystemExit(f'Invalid alert count in {target} group.')
    print(f'{target}: {len(group)} measured trials; instantaneous alerts={instant}; aggregated alerts={aggregated}')
    if target == 'Quiet' and instant:
        print(f'  Fewer aggregated alerts: {(instant - aggregated) / instant:.1%} (counts, not accuracy)')
    if target == 'Noisy':
        for field in ('Inst. detection (s)', 'Aggreg. detection (s)'):
            values = []
            for row in group:
                if 'already NOISY at sound START' in row['Observations / conditions']:
                    continue
                try:
                    value = float(row[field])
                    if value >= 0: values.append(value)
                except ValueError:
                    pass
            print(f'  {field}: median={median(values):g} s, n={len(values)}' if values else f'  {field}: no usable timings')
missing = [f"{r['Scenario ID']}/{r['Repeat']}" for r in trials if r.get('Data entered?', '').strip().lower() == 'yes' and r not in measured]
if missing:
    print('Marked entered but missing alert counts:', ', '.join(missing))
outside = []
for row in measured:
    match = re.search(r'Sound\s*\+([\d.]+)\s*[–-]\s*([\d.]+)s', row['Observations / conditions'])
    try:
        if match and float(match.group(2)) > float(row['Trial length (s)']):
            outside.append(f"{row['Scenario ID']}/{row['Repeat']}")
    except ValueError:
        pass
if outside:
    print('Event end exceeds stated trial length:', ', '.join(outside))
print('These are trial-level descriptive summaries, not accuracy or iPhone measurements.')
