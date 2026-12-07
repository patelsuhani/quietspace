# QuietSpace

A cross-platform quiet study space indicator. The current app lets people join a room code, anonymously share a **manual** quiet/moderate/busy assessment, and see a live room consensus. An experimental opt-in native sensing mode also classifies microphone audio on device.

## Setup

1. Use Node 24.12 or newer in a version supported by Expo SDK 58 (Node 26 is available on this Mac at /opt/homebrew/bin/node), then run `npm ci` in `app`.
2. Create a Firebase project and register a web app. Enable Anonymous authentication and create a Cloud Firestore database.
3. Copy `app/.env.example` to `app/.env` and fill in the web app's Firebase configuration. Expo public variables are bundled into the client; these values are not secrets.
4. Publish the rules in `app/firestore.rules` to the Firestore database before using shared data. Every authenticated user who knows a room code can read its reports; room codes are not access controls. The rules limit writes to the authenticated user's own report and validate the payload.
5. Run `npx expo start` in `app`. Open in Expo Go or use `npx expo run:ios` on a Mac with Xcode and an available simulator. Physical iOS builds require appropriate Apple signing and a connected device.

Each anonymous user has one current report per room. The live consensus uses reports from the last 30 minutes, with ties shown as mixed. Explore also displays all-time contribution totals: each manual response and each completed sensing session with an agreed result counts once. The last existing report per user is retained as a legacy contribution; older reports that were overwritten cannot be recovered. History stores the condition, timestamp and anonymous user identifier, and is retained until removed by an administrator. Anonymous accounts are session-scoped on native platforms in this initial implementation. Deploy the updated `app/firestore.rules` before using the history feature, and verify Firebase configuration and multi-device behavior against the team's project.

## Experimental sensing and research

The native app has opt-in microphone capture and the TensorFlow Lite YAMNet audio-event model. Raw audio stays in memory and is not saved or uploaded. Each sampled window produces results for four experimental baselines: RMS amplitude, peak amplitude, YAMNet speech score, and YAMNet event score. The selected result is sampled about every five seconds. A report is shared at most every 30 seconds when at least three recent samples are available and at least 60% agree; samples older than 35 seconds are discarded. This experimental temporal consensus is distinct from the older laptop experiment’s five-second window. These are exploratory heuristics, not calibrated decibel measurements or validated predictions of study-space comfort. All four baselines share the same input window; the YAMNet inference time is common to them, the CSV records the total classification duration and each baseline’s separate decision time. The two YAMNet baselines additionally share the separately recorded model inference cost; RMS and peak do not inherently require YAMNet.

Research Mode can save observations locally when explicitly enabled. Each row includes the four outputs, the selected baseline’s temporal consensus (blank if there is no agreement), an optional observer label, inference, combined and individual classification times, amplitude and YAMNet summary features, battery level and state, app state, and input sample rate. No audio, room code, or account ID is logged. CSV exports are created in the app cache and shared only when the user chooses an action in the share sheet; local research observations remain in the app's document storage until the app data is removed. Battery percentages are coarse and cannot by themselves measure energy use or isolate the app's impact.

On iOS, Research Mode offers an opt-in experimental background setting that must be selected before starting the microphone. The iOS background recording capability is configured; actual streaming, JavaScript inference and network delivery in the background are subject to operating-system interruptions and require physical-device validation. Android background sensing is not enabled by the interface. Without the opt-in, sensing stops when the app leaves the foreground. Close the room or tap Stop sensing to end capture.

### Build and run

This feature requires a native development build: Expo Go does not include the TensorFlow Lite module. After installing dependencies, regenerate the iOS native project if needed and run `npx expo run:ios --device` with Xcode signing configured. Native dependencies changed, so an existing development build must be rebuilt. Run `npx expo start --dev-client` for subsequent sessions. The YAMNet model and labels are from the [TensorFlow Lite Support repository](https://github.com/tensorflow/tflite-support/tree/master/tensorflow_lite_support/metadata/python/tests/testdata/audio_classifier), under the Apache 2.0 license.

### Suggested experiment

1. On each physical phone, join the same room. In Research Mode select a baseline, enable observation logging, and optionally set an observer label. Start sensing in Explore or Contribute. Change the observer label when the environment changes. Confirm that another device sees the selected result; note when it appears.
2. Capture multiple labeled windows in quiet, moderate and busy settings. Repeat conditions and devices, record the environment and any interruptions separately, and export CSV files through Research Mode. Use representative data to calibrate thresholds; observer labels are subjective and should not be treated as ground truth without an agreed protocol.
3. For background testing on iOS, enable the background option before starting, lock the device for a measured interval, then return and export. Inspect timestamps, `app_state`, and the other phone's updates for gaps. The setting requests background capture; it does not guarantee uninterrupted inference or delivery.
4. For a battery comparison, collect long sessions with logging enabled under matched conditions, once with sensing and once with an appropriate idle baseline. Note start and end times, battery state, charging, screen brightness, network conditions and device model. The current logger only records while sensing; record idle control readings separately. Battery readings are approximate and should not be presented as power measurements.
5. On a Mac, summarize each exported CSV and create an SVG chart:

   ```sh
   cd app
   python3 scripts/research_summary.py /path/to/quietspace-research.csv --output results.svg
   ```

The script reports counts, median YAMNet and individual classifier times when available, and compares outputs with any observer labels. For new labeled exports, `python3 scripts/calibrate.py /path/to/quietspace-research.csv --test-session SESSION_ID` proposes thresholds for all four baselines using one session as a holdout; do not deploy them without independent device and environment validation. It does not produce experimental conclusions until real device data is collected. For battery experiments, compare readings within the same session and use externally recorded idle controls. No multi-device, battery, or background experiment results are included in this repository.

### Summarize the existing baseline trial log

The team's laptop baseline workbook export has a different format from the app's research CSV. Its descriptive results and data-quality flags can be reproduced with:

```sh
cd app
python3 scripts/baseline_summary.py "/path/to/Baseline Trials.csv"
```

Those laptop trial summaries cannot calibrate the current iPhone/YAMNet classifiers because they do not contain the necessary per-window features. Calibration suggestions from new app exports are not applied automatically.
