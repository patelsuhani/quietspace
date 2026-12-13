#!/usr/bin/env python3
"""Calibrate application thresholds with independent held-out recording sessions."""
import argparse
import csv
import itertools
import json
import math
from pathlib import Path

CATEGORIES = ('conversation', 'ventilation', 'traffic', 'study', 'music', 'disturbance')
LEVELS = ('quiet', 'moderate', 'busy')
GRID = (0.10, 0.20, 0.25, 0.30, 0.35, 0.40, 0.50, 0.60, 0.65, 0.70, 0.80, 0.90)
HYBRID = dict(rmsVeryHigh=0.12, rmsModerate=0.035, disruptiveHigh=0.40,
              speechHigh=0.65, speechModerate=0.30, musicTraffic=0.50, elevatedRms=0.06)

def number(row, key):
    try:
        value = float(row.get(key, ''))
        return value if math.isfinite(value) else None
    except (ValueError, TypeError):
        return None

def read_csv(paths):
    rows = []
    for path in paths:
        with path.open(newline='', encoding='utf-8-sig') as source:
            rows.extend(csv.DictReader(source))
    # Do not count the same observation twice when exporting cumulative logs.
    return list({(r.get('session'), r.get('time')): r for r in rows
                 if r.get('session') and r.get('time')}.values())

def binary_metrics(actual, predicted):
    tp = sum(a and p for a, p in zip(actual, predicted))
    fp = sum(not a and p for a, p in zip(actual, predicted))
    fn = sum(a and not p for a, p in zip(actual, predicted))
    tn = len(actual) - tp - fp - fn
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    return dict(n=len(actual), positives=tp+fn, negatives=tn+fp,
                tp=tp, fp=fp, fn=fn, tn=tn, precision=precision,
                recall=recall, f1=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0.0)

def level_metrics(actual, predicted):
    by_level = {level: binary_metrics([x == level for x in actual], [x == level for x in predicted]) for level in LEVELS}
    present = [m['f1'] for m in by_level.values() if m['positives']]
    return dict(n=len(actual), accuracy=sum(a == b for a,b in zip(actual,predicted))/len(actual),
                macro_f1=sum(present)/len(present), per_level=by_level,
                confusion={a: {b: sum(x == a and y == b for x,y in zip(actual,predicted)) for b in LEVELS} for a in LEVELS})

def hybrid(row, t):
    rms = number(row, 'rms_value')
    s = {c: number(row, c+'_score') for c in CATEGORIES}
    if rms >= t['rmsVeryHigh'] or s['disturbance'] >= t['disruptiveHigh'] or (
        s['conversation'] >= t['speechHigh'] and rms >= t['rmsModerate']) or (
        max(s['music'], s['traffic']) >= t['musicTraffic'] and rms >= t['elevatedRms']):
        return 'busy'
    if rms >= t['rmsModerate'] or s['conversation'] >= t['speechModerate'] or max(
        s['music'],s['traffic'],s['disturbance']) >= t['speechModerate']:
        return 'moderate'
    return 'quiet'

def fit_levels(train, test, predict, choices, default):
    labels = [r['reference_label'] for r in train]
    if set(labels) != set(LEVELS) or not test:
        return None
    def metric(params, rows):
        return level_metrics([r['reference_label'] for r in rows], [predict(r, params) for r in rows])
    best = max(choices, key=lambda p: metric(p, train)['macro_f1'])
    return dict(parameters=best, train=metric(best, train), test=metric(best, test),
                default_test=metric(default, test))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('csv', nargs='+', type=Path)
    parser.add_argument('--test-session', action='append', default=[], help='Repeat for each held-out session')
    parser.add_argument('--list-sessions', action='store_true')
    parser.add_argument('--output', type=Path, default=Path('calibration-results.json'))
    args = parser.parse_args()
    rows = read_csv(args.csv)
    sessions = sorted({r['session'] for r in rows})
    for session in sessions:
        subset = [r for r in rows if r['session'] == session]
        print(f"{session}: {len(subset)} windows; overall labels={sum(r.get('reference_label') in LEVELS for r in subset)}, sound labels={sum(r.get('sound_labels_enabled') == '1' for r in subset)}")
    if args.list_sessions:
        return
    held = set(args.test_session)
    if not held or not held <= set(sessions) or held == set(sessions):
        raise SystemExit('Select one or more held-out sessions and leave separate calibration sessions.')
    train = [r for r in rows if r['session'] not in held]
    test = [r for r in rows if r['session'] in held]
    report = dict(calibration_sessions=sorted(set(sessions)-held), test_sessions=sorted(held), categories={}, classifiers={})
    for c in CATEGORIES:
        def pairs(rows):
            return [(number(r,c+'_score'), c in r.get('reference_sounds','').split(';'))
                    for r in rows if r.get('sound_labels_enabled') == '1' and number(r,c+'_score') is not None]
        tr, te = pairs(train), pairs(test)
        if not tr or not te or len({label for _,label in tr}) < 2:
            print(f'{c}: skipped; need labeled positives and negatives in calibration and labeled test windows')
            continue
        def metric(data, cutoff):
            return binary_metrics([label for _,label in data], [score >= cutoff for score,_ in data])
        cutoff = max(GRID, key=lambda x: (metric(tr,x)['f1'], -abs(x-0.30)))
        report['categories'][c] = dict(threshold=cutoff, train=metric(tr,cutoff), test=metric(te,cutoff),
                                      default_test=metric(te,0.30))
        m = report['categories'][c]['test']
        print(f"{c}: threshold={cutoff:.2f}; held-out F1={m['f1']:.3f}, positives={m['positives']}, negatives={m['negatives']}" + (' (incomplete test class coverage)' if not m['positives'] or not m['negatives'] else ''))
    specs = {
        'rms': ('rms_value', (0.035,0.12), (0.005,0.01,0.02,0.035,0.05,0.08,0.12,0.18)),
        'peak': ('peak_value', (0.25,0.8), (0.05,0.10,0.20,0.25,0.40,0.60,0.80,0.95)),
        'speech': ('speech_score', (0.30,0.65), GRID),
    }
    for name,(feature,default,grid) in specs.items():
        tr,te = [[r for r in subset if r.get('reference_label') in LEVELS and number(r,feature) is not None] for subset in (train,test)]
        def predict(r,p):
            x = number(r,feature)
            return 'busy' if x >= p[1] else 'moderate' if x >= p[0] else 'quiet'
        fitted = fit_levels(tr,te,predict,itertools.combinations(grid,2),default)
        if fitted: report['classifiers'][name] = fitted
    tr,te = [[r for r in subset if r.get('reference_label') in LEVELS and all(number(r,f) is not None for f in ('speech_score','loud_score'))] for subset in (train,test)]
    def events(r,p):
        return 'busy' if number(r,'loud_score') >= p[1] else 'moderate' if number(r,'speech_score') >= p[0] else 'quiet'
    fitted = fit_levels(tr,te,events,itertools.product(GRID,repeat=2),(0.30,0.40))
    if fitted: report['classifiers']['events'] = fitted
    features = ('rms_value',) + tuple(c+'_score' for c in CATEGORIES)
    tr,te = [[r for r in subset if r.get('reference_label') in LEVELS and all(number(r,f) is not None for f in features)] for subset in (train,test)]
    # Compact search over joint amplitude thresholds and disruption/speech cutoffs.
    # Other hybrid parameters remain fixed, so this is not exhaustive optimization.
    options = [HYBRID]
    for lo,hi,disruption,speech in itertools.product((0.015,0.035,0.06),(0.08,0.12,0.20),(0.30,0.40,0.60),(0.50,0.65,0.80)):
        options.append(dict(HYBRID,rmsModerate=lo,rmsVeryHigh=hi,disruptiveHigh=disruption,speechHigh=speech))
    fitted = fit_levels(tr,te,hybrid,options,HYBRID)
    if fitted: report['classifiers']['hybrid'] = fitted
    for name,result in report['classifiers'].items():
        m = result['test']
        print(f"{name}: {result['parameters']}; held-out accuracy={m['accuracy']:.3f}, macro F1={m['macro_f1']:.3f} (n={m['n']})")
    if not report['categories'] and not report['classifiers']:
        raise SystemExit('Insufficient labeled data. Use separate sessions with diverse labeled conditions.')
    args.output.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(f'Saved {args.output}. Thresholds are suggestions only; no app settings were modified.')
    print('Macro F1 for overall labels averages classes represented in the reference set; see per-level support. A small holdout is not generalization evidence.')

if __name__ == '__main__':
    main()
