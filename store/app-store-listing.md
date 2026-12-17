# App Store listing

Source of truth for the App Store Connect copy, kept here so it can be reviewed
in a pull request. Same rule as [`play-listing.md`](./play-listing.md):
expenses stay out of the copy until they launch. "AirDrop" is Apple's
trademark and is not used in the metadata.

---

## App Information

| Field | Value |
| --- | --- |
| Name (30) | `TripMesh: Group Trip Photos` (27) |
| Subtitle (30) | `Share trip photos, offline` (26) |
| Primary category | Travel |
| Secondary category | Photo & Video |
| Content rights | No third-party content |
| Age rating | 4+ (no objectionable content; photos are shared only with people the user invites) |

## Promotional text (170)

_160 used. Can be changed without a new build._

```
Share every trip photo with your whole group, even with no signal. Phones sync directly over Wi-Fi, a hotspot one phone hosts, or iPhone to iPhone. No accounts.
```

## Keywords (100)

_95 used. Words already in the name and subtitle (trip, photos, group, share,
offline) are indexed anyway, so they aren't repeated._

```
travel,album,vacation,holiday,friends,family,sync,nearby,hotspot,wifi,bluetooth,qr,trek,camping
```

## Description

```
TripMesh puts your group's trip photos on everyone's phone. No internet, no accounts, no cloud: phones sync directly with each other whenever you're together.

MADE FOR TRIPS
Mountains, beaches and road trips rarely have good signal. TripMesh doesn't need any. iPhones sync with each other directly, with no network at all. With Android friends, use the same Wi-Fi, or join the private network an Android phone hosts.

HOW IT WORKS
• Create a trip and show its invite code. Friends tap Join and scan it, like a boarding pass.
• Add photos from your library. Everyone in the trip gets them when your phones are near each other.
• Previews arrive first, then full-size photos, with progress and speed shown as they sync.
• Photos relay: if you sync with Kabir, and Kabir later meets Meera, Meera gets your photos too.
• Save one photo, a selection or the whole trip to your library.

ALWAYS IN SYNC
• See who's nearby, who's connected and how, right in the trip.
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

## What's New (1.0.0)

```
Welcome to TripMesh! Create a trip, invite your group with a QR code, and share photos phone to phone, with no internet needed.
```

## URLs

| Field | Value |
| --- | --- |
| Support URL | `https://codewithanand.com/tripmesh/support` |
| Marketing URL | `https://codewithanand.com/tripmesh` |
| Privacy policy URL | `https://codewithanand.com/tripmesh/privacy` |

## App Privacy (nutrition label)

**Data Not Collected.** Apple counts data as collected only if it leaves the
device in a way that you or a third party can access. TripMesh has no servers:
photos, display names and trip data go directly between members' phones,
encrypted with a key only the trip members have. You can't access any of it.

The [privacy policy](https://codewithanand.com/tripmesh/privacy) says the same in plain words. It also
discloses the one request that leaves the device: the EAS Update check, which
sends Expo the app version, platform and a random installation ID, and no user
content. Expo handles that ID only to deliver updates, so it doesn't change the
"Data Not Collected" answer.

## Review notes

```
TripMesh shares photos between group members' phones directly. There is no server and no account, so no login is needed.

On ONE device you can: create a trip (New trip), add photos from the library, view the invite QR code (person+ icon in the trip), and open Settings and Trip details.

Syncing needs a SECOND device with TripMesh: on it, tap Join and scan the first device's invite code. Keep both iPhones close with Wi-Fi and Bluetooth on (no network needed: they connect with MultipeerConnectivity). Photos appear on the second device within seconds.

Permissions:
- Local Network: to find trip members' phones on the same Wi-Fi.
- Camera: only to scan invite and network QR codes.
- Photos: to add photos to a trip, and to save trip photos when the user asks.
- Bluetooth: optional "nearby" alerts between trip members; it never tracks location.
- Hotspot Configuration: to join the private Wi-Fi network another member's Android phone hosts, after scanning its code.

The Expenses tab is marked "Soon" and shows what is planned; it has no functionality yet.
```

## Assets

| Asset | File |
| --- | --- |
| iPhone 6.3″ | `screenshots/ios-6.3/` (1206×2622, 5 shots) |
| iPhone 6.1″ | `screenshots/ios-6.1/` (1179×2556, 5 shots) |
| iPad 13″ (required: the app supports iPad) | `screenshots/ipad-13/` (2064×2752, 4 shots) |
| Header artwork (21:9) | `app-store-header.png` (3840×1646) |
| Search artwork (3:2) | `app-store-search.png` (3840×2560) |
| Universal artwork (16:9) | `app-store-universal.png` (5244×2950); text stays inside the 21:9 and 3:2 centre crops |

The app icon comes from the build (`assets/icon.png`, 1024×1024), not from
App Store Connect.
