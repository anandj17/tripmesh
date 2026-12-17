# Google Play listing

Source of truth for the Play Console copy, kept here so it can be reviewed in a pull request.

Expenses are built but shown in the app as "coming soon", so the listing doesn't
advertise them. Add them to the copy when the feature launches.

---

## Title

_30 characters max (29 used)._

```
TripMesh: Offline Trip Photos
```

## Short description

_80 characters max (74 used). Shown under the title in search results._

```
Share trip photos with your group, phone to phone. No internet or sign-up.
```

## Full description

_4000 characters max._

```
TripMesh puts your group's trip photos on everyone's phone. No internet, no accounts, no cloud: phones sync directly with each other whenever you're together.

MADE FOR TRIPS
Mountains, beaches and road trips rarely have good signal. TripMesh doesn't need any. Photos travel from phone to phone over the same Wi-Fi, over a private network one Android phone hosts, or directly between iPhones.

HOW IT WORKS
• Create a trip and show its invite code. Friends tap Join and scan it, like a boarding pass.
• Add photos from your gallery. Everyone in the trip gets them when your phones are near each other.
• Previews arrive first, then full-size photos, with progress and speed shown as they sync.
• Photos relay: if you sync with Kabir, and Kabir later meets Meera, Meera gets your photos too.
• Save one photo, a selection or the whole trip to your gallery.

NO WI-FI? ONE PHONE HOSTS
On a trek, a train or a beach, one Android phone creates a private Wi-Fi network. Everyone else scans its code and joins the network and the trip in one go. No mobile data is used.

ALWAYS IN SYNC
• See who's nearby, who's connected and how, right in the trip.
• Android phones can keep syncing in the background, so friends sync with you even when your phone is in your pocket.
• Optional nearby alerts tell you when someone from the trip is close by.
• Clear, plain-language help when a network blocks phones from talking to each other.

YOUR PHONE, YOUR CHOICE
• Keep only previews of some photos, hide photos, or turn off full-size downloads to save space. Nobody else is affected.
• One trip is active at a time, so only the trip you're on syncs. Switch trips any time; nothing is lost.
• Leave a trip to delete it from your phone.

PRIVATE BY DESIGN
There are no accounts and no servers. Your photos never pass through us: they go straight from phone to phone, encrypted with the trip's own key. Only people who scan your trip's code can join.

Free, with no ads.
```

---

## Assets

| Asset | File | Spec |
| --- | --- | --- |
| App icon | `icon-512.png` | 512×512, 32-bit PNG |
| Feature graphic | `feature-graphic.png` | 1024×500 |
| Phone screenshots | `screenshots/play-phone/` (6) | 1080×1920 (9:16) |

Tablet screenshots are optional on Play; the iPad set (`screenshots/ipad-13/`,
2064×2752) can be uploaded as 10-inch tablet screenshots if you want the tablet badge.

Screenshot order: the first three are what most people see.

1. Trips list: "Every trip, on everyone's phone"
2. Trip photos: "Share photos with no internet"
3. Invite boarding pass: "One scan and they're in"
4. Offline network host: "No Wi-Fi? One phone hosts"
5. Trip details: "See who's nearby and synced"
6. Welcome: "Private by design. No accounts."

## Store settings

| Field | Value |
| --- | --- |
| App category | Travel & Local |
| Tags | Photo sharing, Travel |
| Contact email | `hello@codewithanand.com` |
| Website | `https://codewithanand.com/tripmesh` |
| Privacy policy | `https://codewithanand.com/tripmesh/privacy` |

## Console answers

Taken from what the code does. Re-check them if the app changes.

- **App access**: all functionality is available without an account or login.
  Reviewers need a second phone to see photos sync; everything else (create a
  trip, add photos, invite code, offline network) works on one device.
- **Ads**: no.
- **Content rating (IARC)**: no violence, sexual content or gambling. Users
  can share photos with people they invite ("Users Interact"). Expected rating:
  Everyone / PEGI 3.
- **Target audience**: 13+. Don't select under-13 age groups; that would bring
  the app under the Families policy.
- **Data safety**: TripMesh has no servers. Photos, names and trip data move only
  between members' phones, directly (Wi-Fi, hotspot, Bluetooth discovery) and
  encrypted with the trip key. The developer never receives them.
  - Recommended answer: **No data collected, no data shared.**
  - Play's definition of "collected" is data sent off the device. If you'd rather
    answer conservatively, declare **Photos** and **Name** (the display name) as
    collected, for app functionality, encrypted in transit, not shared, and
    deletable by leaving the trip. Either way, don't declare location: it is
    never read (see below).
- **Encrypted in transit**: yes (every session is sealed with the trip key).
- **Data deletion**: users delete a trip from their phone with Leave trip.
  There is no account, so there's nothing to delete on a server.

### Permission declarations

| Permission | Why | Play form |
| --- | --- | --- |
| `FOREGROUND_SERVICE_CONNECTED_DEVICE` | Background sync keeps connections open to nearby trip members' phones while the user has it switched on. | See **Foreground service declaration** below. |
| `ACCESS_FINE_LOCATION` (Android 8–12 only, `maxSdkVersion 32`) | Android requires it on those versions to host a local-only hotspot and to scan for Bluetooth beacons. Location is never read. | No background-location form needed (no `ACCESS_BACKGROUND_LOCATION`). |
| `NEARBY_WIFI_DEVICES`, `BLUETOOTH_SCAN` (both `neverForLocation`), `BLUETOOTH_ADVERTISE` | Hosting and joining the offline network; nearby alerts. | — |
| `CAMERA` | Scanning invite and network QR codes. | — |
| `READ_MEDIA_IMAGES` / `READ_MEDIA_VISUAL_USER_SELECTED` | Adding photos from the gallery. | Photo & video permissions declaration: TripMesh's core purpose is sharing photos, so it qualifies. |
| `POST_NOTIFICATIONS` | Nearby alerts and the background-sync notification. | — |

### Foreground service declaration

App content › Foreground service permissions › Connected device:

- **Task:** tick *Continuous data transfer to an external device*. Don't tick *Other*.
- **Video link:** an unlisted YouTube video, 30–60 s, recorded on an Android phone. Show:
  1. Settings › Background & nearby › "Keep syncing in the background" turned on.
  2. The TripMesh notification (with its Stop button) appearing.
  3. Pressing Home.
  4. A second phone adding a photo, while the notification shows it syncing.
  5. Reopening the app with the photo there.
  6. Optionally, tapping Stop.
- **Description:**

```
TripMesh shares a group's trip photos directly between members' phones over local Wi-Fi or a hotspot, with no internet or server. When the user turns on "Keep syncing in the background", a foreground service keeps network connections open to nearby trip members' phones and transfers photos with them while the app isn't on screen, for example when phones are in pockets during a trip.

The transfer must start immediately and continue uninterrupted because the other phones are only nearby briefly. If the transfer is paused or deferred, the chance to sync is lost once they move apart. A large photo that's cut off part-way also has to be sent again.

The service shows a persistent notification with sync progress and a Stop button. It stops by itself after a user-chosen time with nobody nearby, and whenever the user turns the setting off.
```

## Release notes (1.0.0)

```
Welcome to TripMesh! Create a trip, invite your group with a QR code, and share photos phone to phone, with no internet needed.
```
