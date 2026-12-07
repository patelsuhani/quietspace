# QuietSpace

A cross-platform quiet study space indicator. The current app lets people join a room code, anonymously share a **manual** quiet/moderate/busy assessment, and see a live room consensus. It does not capture audio or perform on-device classification yet.

## Setup

1. Use Node 24.12 or newer in a version supported by Expo SDK 58 (Node 26 is available on this Mac at /opt/homebrew/bin/node), then run `npm ci` in `app`.
2. Create a Firebase project and register a web app. Enable Anonymous authentication and create a Cloud Firestore database.
3. Copy `app/.env.example` to `app/.env` and fill in the web app's Firebase configuration. Expo public variables are bundled into the client; these values are not secrets.
4. Publish the rules in `app/firestore.rules` to the Firestore database before using shared data. Every authenticated user who knows a room code can read its reports; room codes are not access controls. The rules limit writes to the authenticated user's own report and validate the payload.
5. Run `npx expo start` in `app`. Open in Expo Go or use `npx expo run:ios` on a Mac with Xcode and an available simulator. Physical iOS builds require appropriate Apple signing and a connected device.

Each anonymous user has one report per room. Reports are counted for 30 minutes, with ties shown as mixed. Old reports remain stored but are excluded from the display; configure Firestore TTL or a server cleanup policy for production. Anonymous accounts are session-scoped on native platforms in this initial implementation. Firebase configuration, deployed rules, and multi-device behavior must be verified against the team's actual project.
