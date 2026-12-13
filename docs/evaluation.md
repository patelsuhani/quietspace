# QuietSpace evaluation and reproducibility

CIS 3990 · Fall 2026 · Suhani Patel and Anika Basu

## Evidence available as of December 13

| Check | Evidence/status |
| --- | --- |
| Six classifier logic tests; TypeScript and lint | Passed in prior development checks; rerun the commands below on the release checkout. |
| Expo Doctor | 19/20 previously; the remaining warning concerned TFLite library metadata for New Architecture. |
| Anonymous authentication and manual reporting | Team member verified two browser sessions, room consensus, changes and withdrawal, and corresponding Firestore data. |
| Native iPhone inference | Team member observed speech detection frequency increase while speaking. |
| iPhone-to-laptop sharing | Team member observed live Explore updates on a Windows laptop from iPhone sensing. |
| Foreground behavior | Team member observed capture stop when switching to Home or another app. Keep experimental background opt-in disabled. |
| Mobile quantitative experiments | Protocol below; no exported CSV or battery readings provided for this documentation. No accuracy, latency, battery or optimization result is asserted. |
| Android, adversarial rules testing, server-side deletion | Not validated. |

The earlier laptop study used a -55 dBFS threshold, 200 ms updates, a five-second window and a 60% noisy-window criterion. The earlier analysis reported 51 trials with both alert counts out of 54 planned, 300 instantaneous versus 3 aggregated alerts in 27 quiet-target trials (99% fewer alert counts), and median detection delays of 0.25 s versus 3.60 s (14 usable timings per method). These figures are from the earlier project analysis, not newly recomputed here; verify against the original workbook before citing in a submission. Alert counts are not classification accuracy; the mobile system is a separate experiment.

## Controlled mobile protocol

In a private controlled environment, use the same phone placement, source distances, network and volume settings within matched trials. Obtain consent as appropriate. Select Hybrid, turn local research logging and sound labeling on, leave background off, and leave thresholds unchanged. For each trial stop sensing, set labels, start a new session, produce the condition for 45 seconds, stop, and record the session ID or start time. Label actual audible categories, including any background source. Overall labels are subjective observer judgments, not ground truth about universal study suitability.

| Trial | Condition | Reference sound group(s) | Suggested overall label |
| --- | --- | --- | --- |
| 1 | Silence | None, if actually absent | quiet |
| 2 | Fan/AC | ventilation | quiet |
| 3 | Normal typing | study | quiet |
| 4 | Loud typing | study | moderate |
| 5 | Soft speech | conversation | moderate |
| 6 | Loud speech | conversation | busy |
| 7 | Soft music | music | moderate |
| 8 | Loud music | music | busy |
| 9 | Traffic playback | traffic | moderate |
| 10 | Repeated claps | disturbance | busy |
| 11 | Speech and fan | conversation, ventilation | moderate |
| 12 | Typing and music | study, music | moderate |

Repeat all 12 conditions for a second round (24 planned trials, 18 minutes active sensing, approximately 216 windows at nominal cadence, actual counts from CSV). Keep Round 2 separate as a held-out test; distinguish playback from natural sources. Do not tune using held-out results.

Temporal response: one separate session of 30 s silence, 30 s speech, 30 s silence, 30 s speech, 30 s silence. Change labels at each boundary and note event times. Distinguish local profile response from network publication cadence. Do not include this session in the controlled calibration/test comparison.

Battery: record start/end battery percentage for two matched 30-minute, unplugged, foreground sessions (app open with sensing off, app open with sensing on). Hold brightness and network constant; record device, battery state, duration and logging setting. Calculate percentage-point change, not energy. Battery level is coarse. No background sensing study is required for the project scope.

## Analysis

From app/:
```sh
node --test tests/classifiers.test.mjs
npx tsc --noEmit
npm run lint
npx expo-doctor
python scripts/calibrate.py controlled-trials.csv --list-sessions
python scripts/calibrate.py controlled-trials.csv --test-session ROUND2_ID_1 --test-session ROUND2_ID_2 --output calibration-results.json
python scripts/research_summary.py quietspace-research.csv --output quietspace-results.svg --json quietspace-summary.json
```

Use every actual Round 2 session ID, not just the two example flags. For calibration, prepare a CSV containing only the 24 controlled sessions (retain the original export privately); exclude temporal and battery sessions. Report class support, per-category precision/recall/F1 and confusion counts, overall classifier accuracy and macro F1, original versus calibrated thresholds, and held-out performance. Report median and p95 model inference latency separately from decision time. All classifier variants currently run YAMNet, so the decision benchmark cannot establish battery savings for an RMS-only pipeline. Threshold suggestions are not applied automatically. If modifying code after evaluation, rerun unit/type/lint checks and repeat native smoke tests. Do not invent numbers if measurements are unavailable.

Keep research exports private; they have no raw audio or room ID but still contain timestamps and labels. Do not commit personal data or local .env configuration. UI expiry is not server-side deletion. The Spark deployment has no configured TTL policy; authenticated clients may access retained records. 
