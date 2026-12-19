# Google Play listing

Source of truth for the Play Console copy, kept here so it can be reviewed in a pull request.

Lead with what no other phone-to-phone sharing does: **Android and iPhone in the same
trip**. It's in the short description, the first section of the full description, the
first screenshot and the feature graphic.

---

## Title

_30 characters max (29 used)._

```
TripMesh: Offline Trip Photos
```

## Short description

_80 characters max (75 used). Shown under the title in search results._

```
Share trip photos & split costs, Android to iPhone. No internet or sign-up.
```

## Full description

_4000 characters max (2955 used)._

```
TripMesh puts your group's trip photos, videos and expenses on everyone's phone, Android and iPhone alike. No internet, no accounts, no cloud: phones sync directly with each other whenever you're together.

ANDROID AND IPHONE, ONE TRIP
Phone-to-phone sharing usually only works between phones of the same kind. TripMesh works across both: Android phones and iPhones join the same trip and get the same photos, videos and expenses. Connect over any shared Wi-Fi or a phone's personal hotspot, or let one Android phone host a private network that everyone joins, iPhones included.

MADE FOR TRIPS
Mountains, beaches and road trips rarely have good signal. TripMesh doesn't need any.

HOW IT WORKS
• Create a trip and show its invite code. Friends tap Join and scan it, like a boarding pass.
• Add photos and videos from your gallery. Everyone in the trip gets them when your phones are near each other.
• Previews arrive first, then full-size files, with progress and speed shown as they sync.
• Videos are shrunk to share quickly, or sent in original quality if you choose.
• Photos relay: if you sync with Kabir, and Kabir later meets Meera, Meera gets your photos too.
• Save one photo, a selection or the whole trip to your gallery.

SPLIT EXPENSES
• Add what you spend, in any currency, and split it equally, by exact amounts or by percentage.
• Everyone sees the same balances, even offline: the books sync along with the photos.
• Simplify debts: settle the whole trip in the fewest payments. Or switch it off and pay back exactly who you borrowed from.
• Record payments as they happen, and see who still owes what.

GAMES FOR THE GROUP
Play Mr. White, Imposter and Mafia, each on their own phone or by passing one phone around. Whose photo? and Where was this? turn your trip photos into a quiz. No internet needed.

NO WI-FI? ONE PHONE HOSTS
On a trek, a train or a beach, one Android phone creates a private Wi-Fi network. Everyone else, on Android or iPhone, scans its code and joins the network and the trip in one go. No mobile data is used.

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
There are no accounts and no servers. Your photos and expenses never pass through us: they go straight from phone to phone, encrypted with the trip's own key. Only people who scan your trip's code can join.

Free, with no ads.
```

---

## Assets

| Asset | File | Spec |
| --- | --- | --- |
| App icon | `icon-512.png` | 512×512, 32-bit PNG |
| Feature graphic | `feature-graphic.png` | 1024×500 |
| Phone screenshots | `screenshots/play-phone/` (8, Play's maximum) | 1080×1920 (9:16) |

Tablet screenshots are optional on Play; the iPad set (`screenshots/ipad-13/`,
2064×2752) can be uploaded as 10-inch tablet screenshots if you want the tablet badge.

Screenshot order: the first three are what most people see.

1. Trips list: "Android and iPhone, one shared trip"
2. Trip photos: "Share photos with no internet"
3. Invite boarding pass: "One scan and they're in"
4. Offline network host: "No Wi-Fi? One phone hosts"
5. Trip details (3 iPhones, 3 Android): "iPhone or Android, everyone syncs"
6. Percent split: "Split equally, exactly or by %"
7. Settle up: "Simplify debts, fewer payments"
8. Games: "Games for the whole group"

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
- **Data safety**: TripMesh has no servers. Photos, videos, names, expenses and trip data move only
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

## Release notes (1.1.0)

_500 characters max (408 used)._

```
New in 1.1:
• Expenses are here. Split costs equally, by exact amounts or by percentage, in any currency.
• Simplify debts: settle the whole trip in the fewest payments, or pay back exactly who you borrowed from.
• Share videos, compressed or in original quality.
• Group games: Mr. White, Imposter, Mafia, Whose photo? and Where was this?
As always, it all works offline, between Android phones and iPhones.
```

## Release notes (1.0.0)

```
Welcome to TripMesh! Create a trip, invite your group with a QR code, and share photos phone to phone, with no internet needed.
```
