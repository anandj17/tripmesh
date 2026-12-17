# TripMesh

Your group's trip, on everyone's phone: shared photos, with split expenses coming soon. No cloud, no internet, no accounts.
Phones in the same trip find each other and sync directly, over shared Wi-Fi,
over an **offline network one Android phone hosts**, or **iPhone to iPhone with no network at all**.

- **Trips:** create a trip, show its **Invite** QR code, and friends tap **Join** and scan it. After that they are trusted members.
- **Photos:** anyone can add photos from their gallery. Thumbnails sync first, then full-resolution files. Only a photo's author can delete it.
- **Videos:** added the same way (the gallery picker shows both). Before sharing, a video is shrunk to 720p H.264 MP4 (about 2.5 Mbps): iOS through the picker's export preset, Android with Media3 Transformer in `modules/tripmesh-native` (`TripmeshVideoModule`). **Settings › Videos** switches this phone to **Original quality**: iPhones hand over the file as recorded (HEVC .MOV) and Android skips compression. Up to 2 GB per video either way. A frame becomes the preview, so the grid fills in first; tiles show a play badge and length, and the viewer plays them with `expo-video`. In the engine a video is a photo record with `media: 'video'` and `duration`, so dedupe, relay, deletion and saving work unchanged; the full file is stored as `<id>.mp4` or `<id>.mov`. Phones on builds from before video support see the preview but can't play the clip.
- **Big files stream:** full files are never held in memory whole. Adding a video fingerprints it natively from storage (`File.digest('SHA-256')`) and moves it into the trip; sending reads 1 MB blocks; receiving appends to `full/<id>.part` every 2 MB, checks the hash natively, then renames it. The wire protocol is unchanged. Builds from before streaming cap files at 200 MB and keep retrying bigger ones, so a group sharing original-quality videos should all update.
- **Expenses (coming soon):** the tab shows a preview for now. The feature is built (engine, screens and tests); to launch it, set `EXPENSES_LIVE` and point the tab back at `ExpensesTab` in `src/ui/trip/features.tsx`. When live: add what you spend (who paid, and how to split it, equally or by exact amounts). Everyone sees the same balances per currency. **Settle up** suggests the fewest payments, and recorded payments sync too. Any member can edit or delete an expense, as in Splitwise.
- **Games:** the trip's **Games** tab has five party games that everyone plays on their own phone, offline: **Mr. White** (undercover word game), **Imposter** (everyone knows the location except the imposter), **Mafia** (the app runs the night, so nobody sits out as narrator), **Whose photo?** (guess who took a trip photo) and **Where was this?** (a close-up of a trip photo zooms out; spot it first). Anyone opens a lobby; others see a "Join in!" banner on the trip screen.
  - How it syncs (`src/core/games/`): game events travel in a separate `game` message, flooded to every connected member and relayed onward, never in manifests, so games don't bloat a trip. They're kept in `AlbumState.games` and expire after 12 hours.
  - The phone that opens the game is the **host** and runs the rules: players send moves (`act` events, numbered per phone), and the host applies them in order and publishes the whole game as a `state` event with a higher `rev`. If the host's phone leaves, anyone can **Take over as host** from the game menu.
  - Each state carries a `step` that goes up on every phase change, so a stale or double tap can't skip a phase.
  - Secrets (words, roles) are in the shared state, and the app only shows each person their own. It's an honor system, not cryptography.
  - Older builds ignore `game` messages, so nobody needs a protocol bump. They just can't play.
  - **One phone** (switch at the top of the Games tab): the same rules run on one phone with typed-in player names, so others don't need the app. The app says who to pass the phone to for private steps (your word or role, night moves, guesses), and votes happen out loud with one tap to record the result (`newPassGame` / `passAct` in `runtime.ts`, `PassGameScreen.tsx`). These games are kept only in memory: closing the app ends them.
- **Members and connecting:** each phone shares its type (iPhone or Android). Trip details and the **Connect** sheet show who's connected and how (Wi-Fi or iPhone to iPhone), and suggest the best way to connect for your group:
  - iPhones only: automatic
  - an Android phone in the group: same Wi-Fi, or that phone hosts a network
  - a Wi-Fi that blocks phones from reaching each other: host a network
  Hosting from inside a trip puts the trip invite into the network code, so **one scan joins the network and the trip**.
- **One active trip:** only one trip syncs at a time (engine option `oneActiveTrip`, on in the app). Creating or joining a trip, scanning its code again, or tapping **Make active** (trip screen, Connect sheet, or Trip details › **Active trip**) makes it the active trip and pauses all others. A paused trip stops syncing on this phone: open connections close, and the phone stops advertising, dialing, accepting and broadcasting Bluetooth beacons for it, so others see no "can't connect" warnings. Changes made meanwhile are kept and sync once it's active again. **Pause this trip** leaves no trip active. Stored as `local.disconnected`; never synced. On upgrade, the newest connected trip stays active.
- **Saving:** in Photos, press and hold to select, or tap **Select**. You can save the selection, or everything (the download icon), into a gallery album named after the trip.
- **Sync progress:** previews first, then full-size photos, with a percentage, transfer speed, and "N waiting, they download when someone who has them is nearby".
- **Storage is each person's choice** (Settings › Storage, or Trip details › Storage):
  - remove full-size copies and keep previews (download any photo again by opening it)
  - hide photos from this phone
  - turn off automatic full-size downloads
  - leave a trip and delete it from this phone
  - clear temporary files
  None of this affects other members. These choices live in the trip's local `local` field, which is never synced.
- **Relay:** if A syncs with B and later B meets C, C gets A's photos and expenses without ever meeting A.
- **Connection health:** the Trips and Trip screens show what's wrong in plain language, with a fix:
  - Local Network permission off
  - not on Wi-Fi
  - a phone that can't be reached
  - a phone on a different app version
  - the offline network stopped

Internally a trip is still called an "album" (`AlbumState`, `createAlbum`). The UI says "trip".

### Renamed from TripSync

- The app was called TripSync. Its data folder on each phone is renamed automatically on first launch (`src/rn/migrate.ts`). Old `tripsync:1:` / `tripsync-net:1:` codes still scan.
- The Expo **slug** stays `tripsync` because the EAS project (`extra.eas.projectId`) is linked to it. Users never see it.
- Protocol version 3: phones on a pre-rename build show "has an older TripMesh" and must update.

## Requirements: a development build (not Expo Go)

TripMesh uses native modules that Expo Go doesn't include (`react-native-tcp-socket` for raw TCP and `react-native-zeroconf` for Bonjour/mDNS). **Expo Go cannot run this app.** You need a development build, made locally or with EAS.

Built on Expo SDK 58 (React Native 0.88). `android/` and `ios/` are generated by `npx expo prebuild` and are git-ignored. Configure native settings in `app.json`, not in those folders.

```bash
npm install
```

### Android: local build

Requirements: Android Studio, an SDK, and a device with USB debugging on (or `adb` over Wi-Fi).

```bash
npx expo run:android            # runs prebuild, builds a debug APK, installs it, starts Metro
npx expo run:android --device   # pick a specific connected phone
```

To install on several phones, run it once per phone with `--device`, or build an APK and side-load it:

```bash
npx expo prebuild -p android
cd android && ./gradlew assembleDebug   # app/build/outputs/apk/debug/app-debug.apk
```

### iOS: local build

Requirements: a Mac with Xcode and CocoaPods. Real devices need a (free or paid) Apple developer team selected for signing.

```bash
npx expo run:ios --device
```

Before the first build, change `ios.bundleIdentifier` and `android.package` in `app.json` (currently `com.techiewanderer.tripmesh`) to identifiers you own.

### EAS Build (cloud, no local toolchains)

```bash
npm i -g eas-cli          # or: npx eas-cli@latest <command>
eas login
eas build:configure
eas build --profile development --platform android   # APK you can install on any Android phone
eas build --profile development --platform ios       # register test iPhones first: eas device:create
```

Install the build on each phone, then start the bundler and open the app on every phone:

```bash
npx expo start --dev-client
```

The `preview` profile in `eas.json` makes a standalone build with the JS embedded, which is handier for a real trip because it doesn't need Metro.

## Testing with 2 to 3 phones

1. Put all phones on the **same Wi-Fi network**. A phone's personal hotspot works well (see Known limits).
2. Open TripMesh on each phone and enter a name.
3. **Phone A:** **New trip**, then the invite icon (top right of the trip). A QR code appears.
4. **Phones B and C:** **Join**, then scan A's QR. (There's also a field to paste an invite link, e.g. one sent over a chat app.)
5. On iOS, accept the **Local Network** prompt. Without it, discovery silently finds nothing.
6. A adds a few photos. With A and B in the app, B's status chip shows "1 member nearby, syncing", thumbnails appear, and then full photos load (open one: the viewer says "Waiting for full photo" until it arrives).
7. **Relay test**: close the app on A (or turn off A's Wi-Fi). Open the app on C next to B. C receives A's photos from B.
8. **Delete test**: on A, open one of A's photos and tap Delete. It disappears from B, and later from C through B.

Logs: in development builds the engine logs `[sync] …` lines (sessions, duplicate resolution, transfers) to the Metro console.

## Offline mode: no Wi-Fi, no mobile signal

TripMesh connects phones three ways. All three run at once, and relaying works across them: a photo can go from an iPhone to another iPhone peer-to-peer, then over a hotspot to an Android phone.

| Situation | How phones connect | What users do |
|---|---|---|
| Everyone on the same Wi-Fi | Bonjour discovery + TCP | Nothing: it's automatic |
| No Wi-Fi, at least one Android phone | That phone hosts a **local-only hotspot** (no internet and no mobile data used); others join by QR | Android: **Offline network › Host offline network**. Everyone else: **Scan QR** and scan the code it shows. |
| Only iPhones | **MultipeerConnectivity** (Apple peer-to-peer Wi-Fi + Bluetooth) | Nothing: keep Wi-Fi and Bluetooth **switched on** (not connected to anything) and the app open |

How the hotspot QR works: `tripmesh-net:1:<base64url JSON>` carries the network name and password, the host's IP addresses and TCP port (47300 when free), its deviceId, and its album tags. The joining phone:
- **iPhone:** joins via `NEHotspotConfiguration`, after one system prompt.
- **Android:** joins via `WifiNetworkSpecifier` (one system prompt) and binds the app's sockets to that network.

It then probes the host's addresses and adds the host as a peer directly, so it doesn't depend on Bonjour working on the hotspot. Phones that joined the hotspot also find each other via Bonjour when the hotspot allows it. If not, they still sync through the host.

Permissions and capabilities:
- **Android:** "Nearby devices" (Android 13+), or Location with Location turned on (Android 8 to 12), asked for when hosting. The hosting phone's normal Wi-Fi connection is off while it hosts.
- **iOS:**
  - The **Hotspot Configuration** entitlement, set in `app.json`. EAS enables the matching App ID capability automatically when it manages your credentials. Otherwise tick it on the App ID at developer.apple.com.
  - `NSBonjourServices` includes `_tripmesh-mpc._tcp` and `_tripmesh-mpc._udp` for Multipeer.

### Testing offline mode

1. Turn off any shared Wi-Fi, or use phones without a SIM.
2. **Android host:** Offline network › **Host offline network**, and allow the permission. A QR appears.
3. **Other phones:** **Scan QR** on the home screen, then scan the host's QR. Accept the "Join network" prompt. You land on the Offline network screen showing "Connected to …".
4. Make sure all phones share an album (scan its **Invite** QR as usual; that works offline too). Photos sync.
5. **iPhone-only test:** with two iPhones, turn off Wi-Fi *networks* (forget them, or go out of range) but keep Wi-Fi and Bluetooth switched on. Open the same album on both. The status chip shows "1 member nearby". Diagnostics lists the peer as "peer-to-peer".

## Background sync and nearby alerts

Settings › **Background & nearby**. Everything is off by default, and each member's choices are **shared with the group**: Trip details shows "Syncs in the background · Nearby alerts" under each person, and the Connect advice uses it.

| Setting | Android | iPhone |
|---|---|---|
| **Keep syncing in the background** | A foreground service (type `connectedDevice`, with a notification and a **Stop** button) keeps the sync engine, hotspot hosting and Wi-Fi active. It holds a wake lock only while files move. It stops after the chosen time with nobody nearby (30 min / 1 h / 3 h / never) and restarts when you open the app. | Not possible: iOS suspends apps you leave. TripMesh uses the ~30 s iOS grants to **finish transfers in progress**, then pauses. |
| **Let trip members know I'm nearby** | Broadcasts Bluetooth LE beacons (one per trip, up to 4). | Same; keeps broadcasting in the background (`bluetooth-peripheral` background mode). |
| **Notify me when a trip member is nearby** | A system-level Bluetooth scan (PendingIntent) that works even if the app was killed. A match posts a notification natively. | Background Bluetooth scanning (`bluetooth-central`) with state restoration; a match posts a local notification natively. |

How the notification works without any connection:
- **Beacon code:** `HMAC-SHA256(tripKey, "tripmesh-beacon|deviceId|UTC day")`, shaped as a 128-bit UUID. Only trip members can compute or recognise it, and it changes daily. (iOS can only match exact service UUIDs in the background, so faster rotation isn't possible.)
- **What's watched:** each phone watches for the codes of other members of non-muted trips, for yesterday, today and tomorrow (clock skew). It keeps the 60 most recently seen.
- **When a code is heard:** native code posts a local notification such as "Rahul is nearby. From “Goa”. Open TripMesh to sync." No internet or server is involved.
- **When it stays quiet:** at most once per person every 30 minutes, never while TripMesh is open, and never for people you're already connected to.

Limits:
- **iPhone to iPhone with *both* in the background is unreliable.** iOS hides a backgrounded app's beacon in an "overflow" area that sleeping iPhones scan rarely. It usually works when one phone has the screen on.
- **Android can't see iPhones that are in the background**, for the same reason. It does see iPhones with TripMesh open.
- On Android, swiping TripMesh away from recent apps can stop background sync on some phones. Battery savers (Doze) may delay it when the phone is idle for long.
- Bluetooth range is roughly 10 to 30 m.
- New permissions:
  - Android: Nearby devices (Bluetooth), Notifications, and Location on Android 11 and older for scanning.
  - iOS: Bluetooth and Notifications.
  - App Store review: the iOS Bluetooth background modes need a short justification ("notifies trip members who are nearby so they can sync").

## Architecture

```
src/core/   platform-independent sync engine (pure TypeScript, runs in Node and Hermes)
  engine.ts     albums, sessions, want scheduling, serving, relay re-broadcast
  session.ts    one TCP connection: handshake, encryption, framing, keepalive
  framing.ts    length-prefixed frames + JSON header/binary payload messages
  crypto.ts     tags, HKDF session key, XChaCha20-Poly1305 (@noble/*)
  merge.ts      grow-only records with delete tombstones; record validation; members by max lastSeen
  expenses.ts   equal split, balances, settle-up suggestions, amount parsing
  invite.ts     tripmesh:1:<base64url JSON {a, n, k}> album invites, tripmesh-net:1:… network QR
  mux.ts        virtual connections over a message pipe (MultipeerConnectivity)
  composite.ts  several transports/discoveries at once, routed by PeerInfo.via
  types.ts      Store / Transport / Discovery interfaces
src/rn/     React Native adapters
  fileStore.ts         expo-file-system: albums/<id>/state.json (debounced, atomic), thumbs/, full/
  tcpTransport.ts      react-native-tcp-socket server (port 47300, else any) + client
  zeroconfDiscovery.ts Bonjour `_tripmesh._tcp`, TXT: d=deviceId, t0..tn=album tags
  multipeer.ts         MultipeerConnectivity link + discovery (iOS)
  offlineNetwork.ts    host / join the offline hotspot, QR, probing the host
  diagnostics.ts       in-app log shown on the Diagnostics screen
  background.ts        Android background service control; iOS "finish transfers" grace period
  nearby.ts            Bluetooth beacon plan -> native (what to broadcast / watch for)
  photos.ts            image picker (JPEG on iOS), 400 px thumbnails, save to gallery
  service.ts           creates the engine; starts it when the app is active, stops it in background
  polyfills.ts         crypto.getRandomValues via expo-crypto
  prefs.ts             per-device preferences (last used currency)
src/ui/     screens (state-based navigation, routes in nav.ts)
  theme.ts, components.tsx, format.ts, toast.tsx   design system (palette, gradient, motion helpers)
  Logo.tsx                                          the TripMesh mark and wordmark (SVG)
  art/Scenes.tsx                                    illustrated travel scenes (beach, mountains, city, desert,
                                                    forest, night) picked from the trip's name; trip cards, headers
  art/Spots.tsx                                     empty-state illustrations (map, polaroids, wallet)
  health.ts, HealthBanner.tsx                       connection problems -> banners and status chips
  trip/features.tsx                                 the tabs of a trip (Photos, Expenses, …)
scripts/make-icons.py   renders assets/*.png app icons from the logo geometry (Pillow)
modules/tripmesh-native/   Expo local module (native code)
  android/ TripmeshHotspotModule.kt   local-only hotspot host, join by WifiNetworkSpecifier
  ios/     TripmeshHotspotModule.swift   join by NEHotspotConfiguration
           TripmeshMultipeerModule.swift MultipeerConnectivity message pipe
           TripmeshBackgroundModule.swift / TripmeshBeaconModule.swift   background task, BLE beacons
  android/ TripmeshSyncService.kt, TripmeshBackgroundModule.kt          foreground service
           TripmeshBeaconModule.kt, BeaconScanReceiver.kt, NearbyNotifier.kt   BLE beacons
test/       Node harness: in-memory store, node:net transport, fake discovery
```

### Adding a feature (itinerary, notes, packing list…)

A trip is a set of **records**, each with a `kind` (`photo`, `expense`, `settlement`). To add a feature:

1. Add a record kind and its payload type in `src/core/types.ts`, and validation in `src/core/merge.ts` (`isValidRecord`).
2. Write a tab component in `src/ui/trip/` and register it in `TRIP_FEATURES` (`src/ui/trip/features.tsx`).

Phones on older versions **store and relay records of kinds they don't know** without showing them, so the new feature still spreads through the group. If records ever need a format the old code would mishandle, raise `PROTOCOL_VERSION`. Phones on different versions then refuse to sync and show "X has an older TripMesh" instead.

### Protocol summary

- **Discovery**: each phone publishes a Bonjour service named by its deviceId, with its TCP port and a TXT record listing album tags. `tag = hex(sha256(albumKey ‖ "tag")[0..8])`, so strangers can't learn album IDs. A phone dials peers that share a tag: one connection per (peer, album). Known peers are retried every 8 s.
- **Frames**: `u32 BE length ‖ body`. `body[0]` is 0 for plaintext or 1 for sealed (`24-byte nonce ‖ XChaCha20-Poly1305 ciphertext`). Inner message: `u32 JSON length ‖ JSON header ‖ binary payload`.
- **Handshake**: the client sends HELLO `{v, tag, from, nonce}`, and the server replies HELLO_ACK `{from, nonce}`. It closes on an unknown tag; on a version mismatch it replies `error {code: "version", v}` first. The current version is 2, which added record kinds. `sessionKey = HKDF-SHA256(albumKey, salt = nonceC ‖ nonceS, "tripmesh-session")`. Both sides then send a sealed `hi {name}`. A decryption failure means a wrong key, so the connection closes.
- **Duplicates**: if two connections exist for the same (peer, album), both sides keep the one initiated by the smaller deviceId.
- **Sync**: `manifest {members, records, haveThumbs, haveFull}` triggers a merge, then `want` for all missing thumbs the peer has, then full files one at a time. Files arrive as `file {kind, id, seq, last}` in 256 KB chunks. Full files are verified against their sha256 id. In-flight requests are de-duplicated across peers. Any local change (new photo, delete, finished download) re-broadcasts the manifest to the album's open sessions after a 300 ms debounce. That re-broadcast is what makes relaying work.
- **Keepalive** (an addition to the spec): a sealed `ping` every 15 s. A session that receives nothing for 45 s is closed, so a phone that walked off the Wi-Fi doesn't hold a dead connection.

## Tests

```bash
npm test            # tsx --test test/*.test.ts
npm run typecheck   # app (tsc --noEmit) + tests/core with Node types
```

The harness runs real engines over loopback TCP with a fake discovery bus. It covers:

1. A adds photos, A and B sync, A goes offline, then B and C sync. C ends up with A's thumbnails and full files (byte-identical, hash-verified) and learns that A is a member.
2. A's deletion reaches B, then C through B, and the files are removed. Non-authors can't delete.
3. A device with a wrong album key is never connected. A raw client that knows the public tag but not the key gets through HELLO and is then disconnected at the first sealed frame.
4. When both peers dial each other at once, exactly one connection survives on both sides: the one the smaller deviceId initiated.
5. Sync works over a Multipeer-style message link with no IP network (MuxTransport over an in-memory link).
6. Relay across transports: a link-only phone reaches a Wi-Fi-only phone through a phone that has both.
7. A dropped link closes the session, and it reconnects when the peer is back in range.
8. A peer added by hand (as from a hotspot QR) syncs with no discovery at all, and reconnects after a restart.
9. The offline network QR round-trips.
10. Equal splits hand out leftover cents so shares add up exactly.
11. Balances, settle-up suggestions and settlements, kept separate per currency.
12. Amount parsing (`1,234.56` → 123456 minor units; rejects invalid input).
13. Expenses sync and relay. An edit replaces the old record, and any member can delete.
14. Malformed records are dropped, and records of unknown future kinds are stored and relayed.
15. A peer on another protocol version gets an explanation and appears as a warning.
16. Renaming yourself reaches other members.
17. Members learn each other's phone type, also through relays.
18. Removing full-size copies keeps previews, isn't undone by sync, and can be reversed per photo.
19. Hidden photos disappear on this phone only, survive a restart, and can be restored.
20. With auto-download off only previews sync; progress counts what's waiting; download on demand works.
21. Leaving a trip deletes it from this phone only, and the phone stops connecting for it.
22. Sessions report their transport (Wi-Fi or iPhone peer-to-peer).
23. A network code can carry a trip invite.
24. Beacon codes are valid UUIDs, stable for a day, and distinct per member, trip and day.
25. Beacon plan: your own codes to broadcast, others' codes to watch for (neighbouring days included), muted trips skipped, limits applied.
26. Members see each other's background and nearby settings, and changes reach them.

The native code (Kotlin/Swift) can't run in these tests. It is exercised on real phones.

## Known limits

- **iOS only syncs while TripMesh is open in the foreground.** iOS suspends the app and its sockets in the background. The engine stops when the app is backgrounded and restarts when it returns, on Android too for now.
- **Public / hotel / venue Wi-Fi often blocks it.** Many such networks use *client isolation* (phones can't reach each other) or filter multicast, which breaks Bonjour discovery. Use **Offline network** instead.
- **iPhones can't host an offline network** (apps can't start a hotspot on iOS). Mixed groups need one Android phone to host. iPhone-only groups use peer-to-peer automatically.
- Multipeer links only iPhones with each other, and Android phones can't join them. An iPhone that is also on a hotspot or Wi-Fi bridges both sides.
- Multipeer is slower than a real Wi-Fi network for full-size photos, and data crosses the JS bridge as base64.
- The iOS **Local Network** permission must be allowed. If it was denied, re-enable it in Settings › Privacy & Security › Local Network.
- Everyone with a trip's invite code can read the trip, add photos and expenses, and edit or delete expenses. Members can't be removed yet. Records aren't signed, so a deletion from any member is trusted.
- Expenses use 2 decimal places for every currency, and there's no currency conversion (balances are shown per currency). New expenses are dated "now"; there's no date picker yet.
- If two people edit the same expense at the same time while apart, both edited versions survive. Delete the extra one.
- Builds from before this version (protocol v1) can't sync with this one. Update every phone.
- A phone only passes on what it still has. If you remove full-size copies, others can't get them from you; they need someone who kept them. The app warns before you remove photos you added yourself.
- Full photos are held in memory while being sent or received (fine for phone photos, not suited to videos).
- `expo-doctor` reports `react-native-tcp-socket` as "untested on New Architecture". It runs through React Native's interop layer. If you hit native issues, that library is the first suspect.
- Thumbnails can't be verified (their id is the full file's hash). A malicious member could send a wrong thumbnail, though not a wrong full photo.

## Next steps

- Combine the trip invite and the network QR into one code, for people joining a trip while offline.
- More trip features as tabs: itinerary, notes, packing list (see "Adding a feature").
- Expenses: date picker, split by shares or percent, people without the app ("guests"), receipt photos.
- Dark mode.
- **Bluetooth thumbnails**: exchange manifests and small thumbnails over BLE when phones are close but not on the same network, then move full files over Wi-Fi later.
- **Android background sync**: a foreground service (with a notification) that keeps the engine running while the app is in the background.
- Later: signed records (per-device keys) so only authors can delete, member removal with album key rotation, video support with streamed file I/O, and resumable transfers.

## Over-the-air updates (EAS Update)

JS-only changes (screens, styles, copy, `src/core` logic) ship without a store build:

```sh
npm run update:preview -- --message "what changed"     # phones on preview builds
npm run update:production -- --message "what changed"  # phones on production builds
```

- Each build profile in `eas.json` has a channel of the same name, and builds receive only updates published to their channel.
- `runtimeVersion` uses the `fingerprint` policy: it's a hash of the native project (native modules, config plugins, `app.json` native fields, icons). An update only reaches builds with the same fingerprint, so JS that needs new native code can never land on an old binary.
- **Changing anything native needs a new `eas build`**: adding or upgrading a native dependency, editing `modules/tripmesh-native`, permissions or plugins in `app.json`, app icons or the splash. Check with `npx expo-updates fingerprint:generate`.
- Phones check for an update at launch without waiting (offline launches aren't delayed), download it in the background, and apply it on the next launch.

