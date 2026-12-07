#!/usr/bin/env python3
"""Fit two exploratory cutoffs using labeled CSV data and test on a held-out session."""
import argparse
import csv
import math
from pathlib import Path
from statistics import mean

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('csv', type=Path)
parser.add_argument('--test-session', required=True, help='Session ID reserved for validation')
args = parser.parse_args()
with args.csv.open(newline='', encoding='utf-8-sig') as source:
    rows = list(csv.DictReader(source))
levels = {'quiet': 0, 'moderate': 1, 'busy': 2}
rows = [row for row in rows if row.get('reference_label') in levels]
train = [row for row in rows if row.get('session') != args.test_session]
test = [row for row in rows if row.get('session') == args.test_session]
if not test or not train or any(not any(levels[row['reference_label']] == label for row in train) for label in range(3)):
    raise SystemExit('Need a held-out session and training observations for all three labels.')
for feature in ('rms_value', 'peak_value', 'speech_score'):
    try:
        training = [(float(row[feature]), levels[row['reference_label']]) for row in train]
        testing = [(float(row[feature]), levels[row['reference_label']]) for row in test]
    except (KeyError, ValueError):
        raise SystemExit(f'{feature} is missing; collect a new labeled CSV with this app version.')
    if any(not math.isfinite(value) for value, _ in training + testing):
        raise SystemExit(f'{feature} contains non-finite values.')
    values = sorted(set(value for value, _ in training))
    if len(values) < 2:
        print(f'{feature}: not enough distinct values'); continue
    candidates = [values[0] - 1e-9] + [(a + b) / 2 for a, b in zip(values, values[1:])] + [values[-1] + 1e-9]
    def accuracy(data, low, high):
        return mean((0 if value < low else 1 if value < high else 2) == label for value, label in data)
    low, high = max(((lo, hi) for lo in candidates for hi in candidates if lo < hi), key=lambda pair: accuracy(training, *pair))
    print(f'{feature}: moderate >= {low:.6f}, busy >= {high:.6f}; train={accuracy(training, low, high):.1%} (n={len(train)}), held-out={accuracy(testing, low, high):.1%} (n={len(test)})')
try:
    events_train = [(float(row['speech_score']), float(row['loud_score']), levels[row['reference_label']]) for row in train]
    events_test = [(float(row['speech_score']), float(row['loud_score']), levels[row['reference_label']]) for row in test]
except (KeyError, ValueError):
    raise SystemExit('Event features are missing; collect a new labeled CSV with this app version.')
if any(not math.isfinite(speech) or not math.isfinite(loud) for speech, loud, _ in events_train + events_test):
    raise SystemExit('Event features contain non-finite values.')
def candidates(data):
    values = sorted(set(data))
    if len(values) > 50:
        values = [values[round(i * (len(values) - 1) / 49)] for i in range(50)]
    return [values[0] - 1e-9] + [(a + b) / 2 for a, b in zip(values, values[1:])] + [values[-1] + 1e-9]
def event_accuracy(data, speech_cutoff, loud_cutoff):
    return mean((2 if loud >= loud_cutoff else 1 if speech >= speech_cutoff else 0) == label for speech, loud, label in data)
speech_values = candidates([speech for speech, _, _ in events_train])
loud_values = candidates([loud for _, loud, _ in events_train])
speech_cutoff, loud_cutoff = max(((s, l) for s in speech_values for l in loud_values), key=lambda pair: event_accuracy(events_train, *pair))
print(f'events: speech >= {speech_cutoff:.6f}, loud >= {loud_cutoff:.6f}; train={event_accuracy(events_train, speech_cutoff, loud_cutoff):.1%} (n={len(events_train)}), held-out={event_accuracy(events_test, speech_cutoff, loud_cutoff):.1%} (n={len(events_test)})')
print('Thresholds are exploratory suggestions; validate across independent devices and environments before adopting them.')
