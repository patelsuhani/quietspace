# QuietSpace

A cross-platform quiet study space indicator. The current app lets people join a room code, anonymously share a **manual** quiet/moderate/busy assessment, and see a live room consensus. An experimental opt-in native sensing mode also classifies microphone audio on device.

## Setup

1. Use Node 24.12 or newer in a version supported by Expo SDK 58 (Node 26 is available on this Mac at /opt/homebrew/bin/node), then run `npm ci` in `app`.
2. Create a Firebase project and register a web app. Enable Anonymous authentication and create a Cloud Firestore database.
3. Copy `app/.env.example` to `app/.env` and fill in the web app's Firebase configuration. Expo public variables are bundled into the client; these values are not secrets.
4. Publish the rules in `app/firestore.rules` to the Firestore database before using shared data. Every authenticated user who knows a room code can read its reports; room codes are not access controls. The rules limit writes to the authenticated user's own report and validate the payload.
5. Run `npx expo start` in `app`. Open in Expo Go or use `npx expo run:ios` on a Mac with Xcode and an available simulator. Physical iOS builds require appropriate Apple signing and a connected device.

Each anonymous user has one report per room. Reports are counted for 30 minutes, with ties shown as mixed. Old reports remain stored but are excluded from the display; configure Firestore TTL or a server cleanup policy for production. Anonymous accounts are session-scoped on native platforms in this initial implementation. Firebase configuration, deployed rules, and multi-device behavior must be verified against the team's actual project.

## Experimental sound sensing

The native app includes an opt-in foreground microphone stream and the TensorFlow Lite YAMNet audio-event model. The stream remains in memory; the app does not save or upload audio. About every 30 seconds it shares a provisional room condition derived from YAMNet event scores. The thresholds are heuristics, not validated measurements of study-space comfort. Sensing stops when the app leaves the foreground or the room is closed. The existing manual reporting option remains available.

This feature requires a new native development build: Expo Go does not contain the TensorFlow Lite native module. Generate native files and install dependencies with `npx expo prebuild --platform ios`, then use `npx expo run:ios --device` with Xcode signing configured. The iOS build and microphone inference still require verification on a physical device; background sensing has not been implemented. The bundled [YAMNet model](https://github.com/tensorflow/tflite-support/tree/master/tensorflow_lite_support/metadata/python/tests/testdata/audio_classifier) is supplied by TensorFlow under its Apache 2.0 license.
