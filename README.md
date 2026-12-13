# QuietSpace — CIS 3990 final project

**Team:** Suhani Patel and Anika Basu · University of Pennsylvania · Fall 2026

QuietSpace helps students choose study spaces based on **what the room sounds like**, not a universal definition of quiet. The primary output is a recent acoustic profile (conversation, ventilation/hum, traffic, typing/writing, music and intermittent sounds). Quiet/moderate/busy is a secondary, subjective or heuristic summary.

## Project status (December 13, 2026)

The updated native iPhone development build was successfully run by a team member: speech increased the local conversation detection frequency, and the Explore page on a Windows laptop received the iPhone's acoustic updates through Firestore. Two independent browser sessions also passed manual contribution, consensus and withdrawal checks, including inspection of the database. These are functional observations, not accuracy or latency benchmarks. The submitted prototype is intended for foreground, explicitly initiated sensing only; background sensing is off by default. An experimental iOS opt-in remains in the code but is not supported as a validated feature. The tester observed sensing stop on leaving the app. Android has not been validated.

See [evaluation protocol and evidence status](docs/evaluation.md) for reproducible experiments, results to date and outstanding measurements.

## Install and run

1. Install a Node version supported by Expo SDK 58. From `app`, run `npm ci`.
2. Create a Firebase project, register a web app, enable Anonymous authentication and create a Firestore database. Copy `app/.env.example` to `app/.env` and populate the project's public configuration variables. Do not commit your local environment file.
3. Deploy `app/firestore.rules` to the intended Firebase project before testing sharing. These rules use a **new liveReports collection** and block the legacy reports/history paths. Use a separate test project or coordinate migration with both teammates; deploying the new rules breaks the old app's sharing.
4. Web: `npx expo start --web`. Web supports manual contributions and viewing profiles, not automatic sensing.
5. Native: on a Mac run `npx expo run:ios --device` with a signed, connected iPhone. Use `npx expo start --dev-client` for subsequent compatible development builds. Expo Go does not contain the required TensorFlow Lite runtime. Android is not yet validated. Expo Doctor may flag the TFLite library as untested on New Architecture; this is not a successful runtime test.

## Sensing and research design

Opt-in microphone capture is converted to mono and resampled to 16 kHz. Approximately every 5 seconds, a contiguous 15,600-sample (0.975 s) window is passed to the bundled pretrained YAMNet TensorFlow Lite model. No raw audio is saved or uploaded by this code. Model and labels originate from the TensorFlow Lite Support audio classifier test assets (Apache 2.0). The model has 521 output classes; no model training or fine-tuning was performed by the team.

Six sound groups use maximum scores across related labels, allowing simultaneous detections. Each initially uses a 0.30 cutoff. Across up to five recent windows (minimum three; discard after 35 seconds), the app reports the fraction of windows detecting each group. This is NOT the fraction of elapsed time, a sound source's loudness, or a calibrated probability. Missing detection is not proof of absence. Overall dBFS comes from RMS energy across windows, clipped to [-100,0]; it is relative to digital full scale, not physical dB SPL. Across devices, equal-weight mean detection frequencies and the range of dBFS are displayed.

Five exploratory overall classifiers use the same window: RMS, peak, YAMNet speech, YAMNet events, and a hybrid of RMS and selected sound group scores. The optional overall classification is temporally smoothed using 60% agreement. The acoustic profile is shared even when no overall summary agrees. These heuristics do not represent universal study preferences. The current implementation always runs YAMNet even when RMS/peak is selected, so decision timings alone do not measure intensity-only system resource usage.

## Privacy and deployment

Firebase anonymous authentication requires no personal email or name. Room codes are discovery keys, not access controls: authenticated clients can read room reports, which include pseudonymous document identifiers. Do not claim complete anonymity or resistance to tracking by a malicious viewer. Rules constrain writes to each authenticated user's report and validate allowed fields and ranges. Only the derived acoustic profile, optional overall condition, source and timestamps are shared; manual reports contain no profile.

Automatic updates are sent at most once every 30 seconds after a profile becomes available. The UI expires automatic reports after 90 seconds and manual reports after 15 minutes; the client refreshes its clock every five seconds. Stop sensing and leaving the room attempt withdrawal, with expiration as fallback. No new per-user contribution history is collected. The classroom Spark deployment does not have server-side TTL deletion configured. If billing and project policy permit in a future deployment, configure Firestore TTL on collection group `liveReports`, field `expireAt`. TTL deletion is asynchronous, not immediate; expired documents can remain stored and accessible to authenticated clients until deleted. Separately review and delete legacy `reports` and `history` documents with administrator access if appropriate. Changing rules does not erase data. Do not deploy destructive data cleanup without authorization. Client clock skew and offline writes can affect reporting; rules bound expiration. These measures reduce retention, not eliminate tracking risk.

Research logging is optional, local and includes timestamps, session IDs, labels, scores, classifier outputs, battery level/state, app state and timings. No audio, room code or account ID is logged. CSVs are exported only via the share sheet. Local logs persist until app data is removed; handle exports as research data. Obtain appropriate participant/bystander consent and use controlled settings.

## Validation

From `app`:

```sh
node --test tests/classifiers.test.mjs
npx tsc --noEmit
npm run lint
npx expo-doctor
```

Synthetic tests validate logic, not real-world accuracy. For each controlled condition, start a new sensing session, enable Research Mode logging and sound labels, choose all present sound categories (none for labeled negatives), and optionally label overall condition. Return to Explore/Contribute to start capture; Research settings are retained while switching tabs. Collect multiple sessions with quiet, fan/AC, typing, conversation, traffic playback, music, transient sounds and overlapping combinations. Stop between sessions. Keep labels consistent; use separate calibration and held-out sessions that each contain positive and negative examples for sound groups and all three overall conditions if testing the overall classifiers. Export CSV; cumulative exports are deduplicated by session and timestamp.

```sh
python scripts/calibrate.py quietspace-research.csv --list-sessions
python scripts/calibrate.py quietspace-research.csv --test-session SESSION_ID --output calibration-results.json
python scripts/research_summary.py quietspace-research.csv --output quietspace-results.svg --json quietspace-summary.json
```

Repeat `--test-session` to reserve multiple sessions. Both scripts accept multiple CSV paths. Calibration chooses thresholds using calibration data only and reports metrics on held-out data, including support and confusion counts. It does not change the app automatically. Do not use the holdout to repeatedly tune thresholds; reserve a new test set if doing so. The summary is descriptive across all exported rows; it is not independent test accuracy. No raw mobile research CSV, measured accuracy, measured inference timings, or battery results are included. Thresholds remain the original exploratory defaults until a documented calibration and independent evaluation are available.

Verify multi-device communication by joining the same room from a contributor iPhone and another viewer device; check profiles, conflicting reports, different room codes, stop/leave withdrawal and expiration. For the foreground-only project scope, leave experimental background sensing disabled and verify that capture stops on app exit. Do not present background capture as supported; a future opt-in implementation would need explicit consent, persistent indicators, withdrawal controls and device testing. Android background sensing is not enabled. For battery comparison record matched idle and sensing sessions separately with consistent brightness, charging state, device and network; export logs. Battery readings are coarse and not energy measurements.

The earlier laptop threshold/sliding-window experiments remain distinct from this mobile app. The original workbook can be analyzed using `python scripts/baseline_summary.py "Baseline Trials.csv"`. Do not use those trials to calibrate mobile YAMNet thresholds or claim mobile accuracy.
