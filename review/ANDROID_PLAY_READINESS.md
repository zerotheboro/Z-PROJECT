# Edulience Android preparation (local only)

## What is prepared

- Capacitor 8 Android project in `android/`, package ID `space.edulience.app` (confirm this permanent Play identifier before signing). Compile and target SDK are both 36; minimum SDK is 24.
- `npm run build:android:web` creates an isolated production bundle in `dist-android/`. `npm run android:sync` refreshes the native assets and plugins. The Android entry uses the existing React app and omits web ad/analytics scripts. Vite development flags and local API overrides are cleared by the Android build script.
- The Android package withholds Paddle purchase promotions and prevents checkout transactions. Existing Premium entitlements remain readable. No Android payment method has been added.
- Android Google sign-in uses native Google authentication and signs the existing Firebase JavaScript client in with the returned credential. The browser's popup flow remains the website path. WebView OAuth popup is unsuitable for Android.
- Android Back follows the app's hash routes. Keyboard resize is configured, and the native manifest disables backup and cleartext traffic.
- The private experiment and development-only routes are not part of the Android production entry.

## Local build and device check

This workstation currently has **no Java, Android Studio, Android SDK, adb, or Gradle on PATH**, so no APK/AAB or device result has been produced here. Install Android Studio 2025.2.1 or newer and API 36 SDK/platform tools. Use a supported Node 22–24 runtime, then:

```powershell
npm ci
npm run android:sync
cd android
.\gradlew.bat assembleDebug
```

The debug APK will be at `android/app/build/outputs/apk/debug/app-debug.apk`. Install it with `adb install -r <that path>` or Android Studio's Run action. Test Google sign-in, account switching, Firestore reads/writes, Render requests, quota display, Training and saved sessions, keyboard resizing, Back from nested routes, screen sizes and landscape, video at 2×, and AI consent. These behaviors have **not** been verified on an Android device.

For Google sign-in, register `space.edulience.app` as an Android app in the **existing** Firebase project, add the debug SHA-1 and SHA-256 fingerprints, and put the project's Android `google-services.json` at `android/app/google-services.json` (Git ignored). After Play App Signing is enabled, register its signing certificate fingerprints too and refresh the file. Do not use a different Firebase project. The production Render service must accept authenticated requests from the app; verify this on device.

## Signed production bundle

After choosing and locking the package ID and resolving the Play blockers below:

1. Run `npm ci` and `npm run android:sync` from the repository root with a clean production configuration.
2. Open `android/` in Android Studio. Confirm target SDK 36 and update `versionCode`/`versionName` in `android/app/build.gradle`.
3. Choose **Build → Generate Signed Bundle / APK → Android App Bundle**. Create or select an upload keystore stored outside this repository and backed up securely. Select `release`.
4. Verify the resulting AAB's package ID, signing certificate, version, permissions and embedded assets. Enroll in Play App Signing and add its certificate fingerprints to the existing Firebase Android app.
5. Upload only after owner approval; this preparation does not publish anything.

## Play release blockers and decisions

1. **Account deletion:** `public/privacy-policy.html` describes emailing for deletion, but there is no clear in-app account deletion request path and no dedicated public web deletion request page. Implement and verify both, including associated Firebase/Firestore data handling, before Play submission. [Play account deletion requirement](https://support.google.com/googleplay/android-developer/answer/13327111).
2. **AI response reporting:** Profile Chat/Suggestion have response validation, but no verified in-app offensive-content report action and developer triage path. Add a report control and handling workflow before release. [Play AI-generated content policy](https://support.google.com/googleplay/android-developer/answer/13985936).
3. **Premium billing:** The site uses Paddle for digital Premium. The Android build currently withholds purchase calls. Decide whether Play Billing or an eligible enrolled alternative program applies; do not expose Paddle checkout in the Play app. Existing subscription entitlements can still be read. [Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738).
4. **Teenagers and Data Safety:** Declare the actual target age groups, confirm age-appropriate AI safeguards and purchasing, reconcile the privacy policy with the Android bundle, and complete Data Safety based on measured Firebase, Render, OpenAI and SDK traffic. The Android entry omits website ad/analytics scripts, but that alone does not prove no collection. [Target audience guidance](https://support.google.com/googleplay/android-developer/answer/9867159), [User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311).
5. **Native acceptance:** Validate sign-in and all learning flows on an API 36 emulator and at least one phone, including keyboard, system bars, Back, responsiveness, WebView video, network loss/recovery and offline drafts. Current Java/SDK absence blocks this verification and the installable APK.

Existing production web deployment, backend, quotas, evidence and private experiment are unchanged.
