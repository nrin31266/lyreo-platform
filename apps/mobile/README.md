# Lyreo Mobile

Expo SDK 57 + React Native 0.86 (New Architecture), Expo Development Client.

Mobile is the **learner experience**, providing dictation, shadowing, SRS vocabulary, TOEIC practice, and progress analytics.

Mobile uses Zinc, Indigo and Amber semantic tokens with Be Vietnam Pro typography.
The default Light preset is Soft Canvas with a `#FAFAFA` background and `#FFFFFF` cards.
Dark mode layers `#09090B` backgrounds, `#131317` cards and `#1C1C22` elevated surfaces.
Screens respect safe areas and keep the touch targets of compact controls accessible.
The `expo-font` plugin embeds regular through extra-bold Be Vietnam Pro, including Vietnamese
glyphs. Rebuild the development client after font, splash, icon or native dependency changes.

---

## 1. Quick Start Guide

Use Node.js 24+ and pnpm 12.3.1 through Corepack. The repository root `.nvmrc` pins the
recommended patch release used by CI, while other Node 24 patch releases remain supported.

> [!IMPORTANT]
> **Expo Go is NOT supported.** Lyreo requires native audio recording and background execution via `expo-dev-client`. You must have the **Lyreo Development Build** installed on your device or emulator before Metro is useful.
> **Metro Port**: Metro runs on port **8082** by default (to avoid port 8081 occupied by Keycloak).

### Environment Configuration

```bash
# From repository root:
cp apps/mobile/.env.example apps/mobile/.env
```

The Android emulator reaches Core at `http://10.0.2.2:8080`. For a physical Android device
connected by USB, use `adb reverse` and `http://localhost:8080`. Mobile uses Core for login,
registration and refresh. Core connects to Keycloak with the configured realm URL and issuer.

All four `EXPO_PUBLIC_*` values in `.env.example` are required. Mobile validates them at startup;
the Keycloak values are public metadata retained for browser-based flows. Keep secrets in Core.

---

## 2. Android Development (Linux CLI / No Android Studio needed)

### Prerequisites
- **JDK 17 LTS (canonical)** or 21 LTS for Android native compilation (matches EAS build image; Spring Boot 4 backend uses Java 25). `make mobile-android-install` automatically prioritizes JDK 17 when available.
- **Android Command-line Tools** (`adb`, `emulator`). If not installed yet:
  ```bash
  curl -fsSL https://dl.google.com/android/cli/latest/linux_x86_64/install.sh | bash
  ```
  Verify your environment:
  ```bash
  make android-check
  ```

### First-Time Android Setup (Run once)

```bash
# 1. Create the canonical emulator (Lyreo_Pixel8_API36)
make android-emulator-create

# 2. Start the emulator in a dedicated terminal (Terminal 1)
make android-emulator

# 3. Build & install the Lyreo Dev Build into the running emulator (Terminal 2)
make mobile-android-install

# 4. Start Metro bundler (Terminal 2)
make mobile
```

### Daily Android Workflow

1. **Terminal 1** (Start emulator):
   ```bash
   make android-emulator
   ```
2. **Terminal 2** (Start Metro):
   ```bash
   make mobile
   ```
   Press `a` in the Metro terminal or tap the **Lyreo** app on the emulator. Metro hot-reloads all TSX, components, and Tailwind styling instantly.

### Physical Android via USB (no emulator)

With USB debugging enabled and the device authorized, confirm `adb devices -l` lists it. Set
`EXPO_PUBLIC_API_BASE_URL=http://localhost:8080` in the ignored `apps/mobile/.env`, then run:

```bash
adb reverse tcp:8080 tcp:8080   # Core
adb reverse tcp:8082 tcp:8082   # Metro
make mobile-android-install      # First install or native dependency change
make mobile                      # Start Metro; open Lyreo on the phone
```

Start PostgreSQL, Keycloak, and Core using the root development workflow before testing login.
Re-run `adb reverse` after reconnecting the phone. If multiple devices are listed, select the
physical device explicitly with `adb -s <serial>` (and `ANDROID_SERIAL=<serial>` for the install).

---

## 3. iOS Development (EAS Cloud / No macOS or Xcode needed on Linux)

### First-Time iOS Setup (Run once per physical iPhone)

```bash
# 1. Register your iPhone UDID (interactive EAS cloud flow)
make mobile-ios-device-register

# 2. Build the Development Build in EAS Cloud
make mobile-ios-build

# 3. Open the install URL printed by EAS in Safari on your iPhone and tap "Install"

# 4. Start Metro bundler on your PC
make mobile
```

### Daily iOS Workflow

1. Start Metro on your PC:
   ```bash
   make mobile
   ```
2. Open the **Lyreo** app on your iPhone (ensure your phone is on the same Wi-Fi network).

---

## 4. When to Rebuild vs When Metro Hot-Reloads

| Change Type | Action Needed |
|---|---|
| Editing `.tsx` screens, components, UI, styles | **Hot-reload** (`make mobile` is enough) |
| Updating translation strings in `@lyreo/i18n` | **Hot-reload** (`make mobile` is enough) |
| Changing `EXPO_PUBLIC_*` in `.env` | Restart Metro (`make mobile`) |
| Adding/removing npm packages with native code | Rebuild (`make mobile-android-install` or `make mobile-ios-build`) |
| Modifying Expo config plugins in `app.json` | Rebuild native app |
| Upgrading Expo SDK version | Rebuild native app |

---

## 5. Architecture & Native Code Policy

- **Continuous Native Generation (CNG)**: `apps/mobile/android/` and `apps/mobile/ios/` are **generated build artifacts** derived from `app.json` and `package.json`. They are intentionally git-ignored. Do not commit manual edits inside those folders; declare native changes via Expo config plugins instead.
- **UI Foundation**: Uses NativeWind v4 (Tailwind v3.4), consuming semantic light/dark tokens from its local `src/theme`.
- **Internationalization**: Uses `@lyreo/i18n` for shared EN/VI resources.
- **Navigation**: Expo Router route groups separate public and authenticated screens. Root
  `Stack.Protected` guards derive only from `SessionProvider` status.
- **Security & Storage**: The access token stays in memory. Mobile stores the refresh token in
  `expo-secure-store` and gets a fresh token pair from Core at session bootstrap. Logout ends the
  local session and asks Core to revoke the Keycloak refresh token. Theme and locale use `AsyncStorage`.
- **API**: Feature code uses the shared authenticated client in `src/api`. It refreshes once and
  retries once on `401`, then invalidates the session. Core RFC 9457 errors are normalized with
  their stable code, field violations and correlation ID.
- **Native authentication**: Sign in with an email or existing username. New learners enter an
  email, password and display name, then start three-step onboarding. The
  [Core auth contract](../../docs/architecture/http-api-contract.md#mobile-native-authentication)
  and [Keycloak setup](../../infra/keycloak/README.md#3-local-setup) cover the server-side flow.
- **Typecheck**:
  ```bash
  pnpm --filter @lyreo/mobile typecheck
  ```
- **Foundation tests**:
  ```bash
  pnpm --filter @lyreo/mobile test
  ```

---

## 6. Common Troubleshooting

| Issue | Cause & Solution |
|---|---|
| **`/dev/kvm: Permission denied`** | Add your user to the KVM group: `sudo usermod -aG kvm $(whoami)`, then log out and back in. |
| **Port 8081 already in use** | Keycloak runs on 8081. Mobile Metro runs on port **8082** by default to avoid conflicts. `make mobile` automatically uses 8082. |
| **Android native build fails on Java 25** | Android Gradle Plugin (AGP) requires JDK 17 (or 21 LTS). Install JDK 17 via SDKMAN (`sdk install java 17.0.14-tem`). `make mobile-android-install` automatically prioritizes JDK 17. |
| **Emulator cannot reach backend services** | In the Android emulator, `localhost` refers to the emulator itself. Use `10.0.2.2` to access host services (e.g. `http://10.0.2.2:8080` for Core). |


## UI theme ownership

Mobile owns its presentation foundation in `src/theme`:

- `primitives.ts` owns the primitive palette, brand metadata and foundation exports.
- `foundation.json` owns spacing, radius, motion and typography; NativeWind reads it directly.
- `semantic.ts` owns native-compatible Light and Dark roles. The theme provider publishes the solid
  colors as RGB channels for NativeWind opacity modifiers and keeps native color values available to components.
- `assets/brand` uses the Lyrebird head for the app icon, splash and authentication header. The
  transparent expressions in `assets/mascot` share a 320×320 frame across Light and Dark.

Feature code uses semantic roles for both Light and Dark. Repository validation restricts raw
colors and direct primitive access to the token owners. Profile offers quick theme and language
controls and, in development, links to the UI Kit Gallery and Media Lab. The gallery previews both
Light presets, app primitives and all 26 mascot expressions. Media Lab exercises playback,
recording, video and offline states. Learning Settings saves changes as learners make them.
The tab bar uses native blur on iOS and Android 12+ with a translucent fallback on older Android.
Admin owns its theme CSS and status colors. Mobile and Admin share translations through `@lyreo/i18n`.
