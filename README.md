# RideRescue

Smart two-wheeler fall detection and automatic family & nearby hospital emergency alert system (React + TypeScript + Vite PWA + Firebase + Google Maps + ESP32).

## Repository Structure

- `src/` — Mobile-first React/TypeScript web application (`Home`, `Map`, `Activity`, `Profile`, `Hospital Desk`, `Admin Console`, Light/Dark theme, 3-stage fall verification & false-alarm cancellation, offline queue).
- `public/` — PWA icons, SVG icon, and Firebase Cloud Messaging background service worker (`firebase-messaging-sw.js`).
- `functions/src/index.ts` — Firebase Cloud Functions backend blueprint (idempotent incident creation, race-safe false-alarm cancellation, hospital decline & reroute, FCM/SMS hook, ESP32 HTTPS webhook).
- `esp32/` — Reference ESP32 firmware (`riderescue_imu_gps.ino`, `config.example.h`, `README.md`) for MPU6050 IMU + NEO-6M GPS matching the app's Web Serial / webhook JSON protocol (`RR-IMU-v1.0`).
- `firebase.json` — Firebase CLI configuration (`firestore.rules`, `functions/`, `dist/` hosting).
- `firestore.rules` & `firestore.rules.test.ts` — Cloud Firestore role-based security rules and tests.
- `firebase-blueprint.json` & `security_spec.md` — Firestore schema blueprint and security specification.
- `firebase-applet-config.example.json` — Sanitized Firebase config template (no real keys).
- `.env.example` — Environment variable template (no real keys).

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Google Maps API key (and optional FCM/App Check/Functions values).
3. Copy `firebase-applet-config.example.json` to `firebase-applet-config.json` and fill in your Firebase project settings.
4. Start development server:
   ```bash
   npm run dev
   ```
5. Build for production:
   ```bash
   npm run build
   ```

## Security Note Before Submitting Publicly

Both `firebase-applet-config.json` and `esp32/config.h` are listed in `.gitignore`. Keep real API keys and secrets out of public repositories—commit only `.env.example`, `firebase-applet-config.example.json`, and `esp32/config.example.h`.
