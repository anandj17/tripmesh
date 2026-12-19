# App Store listing

Source of truth for the App Store Connect copy, kept here so it can be reviewed
in a pull request. "AirDrop" is Apple's trademark and is not used in the metadata.

**Android in App Store metadata.** Guideline 2.3.10 forbids other platforms' names or
imagery in metadata "unless there is specific, approved interactive functionality".
Syncing with Android phones in the same trip is exactly that, so the copy names Android
only where it describes that feature, and the artwork uses the word, never the Android
logo. If a reviewer objects anyway, swap "Android" for "any phone" in the promotional
text and first screenshot caption; the description's cross-platform section can stay.

---

## App Information

| Field | Value |
| --- | --- |
| Name (30) | `TripMesh: Group Trip Photos` (27) |

The name and subtitle lead with the group album, offline, on any phone: what AirDrop and
Quick Share (which now interoperate on more and more phones) don't do. Expenses sell through
the screenshots, description and keywords; "split" searches are dominated by established
apps. Revisit with App Store Connect search data about a month after 1.1: if many people
find the app through expense searches, consider putting "Split" in the name.
| Subtitle (30) | `Share offline, with any phone` (29) |
| Primary category | Travel |
| Secondary category | Photo & Video |
| Content rights | No third-party content |
| Age rating | 4+ (no objectionable content; photos are shared only with people the user invites) |

## Promotional text (170)

_159 used. Can be changed without a new build._

```
Share trip photos, videos and expenses with your whole group, iPhone and Android alike, even with no signal. Phones sync directly with each other. No accounts.
```

## Keywords (100)

_92 used. Words already in the name and subtitle are indexed anyway, so they
aren't repeated. No competitor names (guideline 2.3.7)._

```
travel,album,vacation,holiday,friends,split,bill,expense,cost,video,sync,nearby,hotspot,wifi
```

## Description

_4000 characters max (2648 used)._

```
TripMesh puts your group's trip photos, videos and expenses on everyone's phone, including your friends on Android. No internet, no accounts, no cloud: phones sync directly with each other whenever you're together.

IPHONE AND ANDROID, ONE TRIP
Phone-to-phone sharing usually only works between phones of the same kind. TripMesh works across both: iPhones and Android phones join the same trip and get the same photos, videos and expenses. iPhones sync with each other directly, with no network at all. With Android friends, use any shared Wi-Fi or a personal hotspot, or join the private network an Android phone hosts.

MADE FOR TRIPS
Mountains, beaches and road trips rarely have good signal. TripMesh doesn't need any.

HOW IT WORKS
• Create a trip and show its invite code. Friends tap Join and scan it, like a boarding pass.
• Add photos and videos from your library. Everyone in the trip gets them when your phones are near each other.
• Previews arrive first, then full-size files, with progress and speed shown as they sync.
• Videos are shrunk to share quickly, or sent in original quality if you choose.
• Photos relay: if you sync with Kabir, and Kabir later meets Meera, Meera gets your photos too.
• Save one photo, a selection or the whole trip to your library.

SPLIT EXPENSES
• Add what you spend, in any currency, and split it equally, by exact amounts or by percentage.
• Everyone sees the same balances, even offline: the books sync along with the photos.
• Simplify debts: settle the whole trip in the fewest payments. Or switch it off and pay back exactly who you borrowed from.
• Record payments as they happen, and see who still owes what.

GAMES FOR THE GROUP
Play Mr. White, Imposter and Mafia, each on their own phone or by passing one phone around. Whose photo? and Where was this? turn your trip photos into a quiz. No internet needed.

ALWAYS IN SYNC
• See who's nearby, who's connected and how, right in the trip.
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

## What's New (1.1.0)

_4000 characters max (408 used)._

```
New in 1.1:
• Expenses are here. Split costs equally, by exact amounts or by percentage, in any currency.
• Simplify debts: settle the whole trip in the fewest payments, or pay back exactly who you borrowed from.
• Share videos, compressed or in original quality.
• Group games: Mr. White, Imposter, Mafia, Whose photo? and Where was this?
As always, it all works offline, between Android phones and iPhones.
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
photos, videos, display names, expenses and trip data go directly between members' phones,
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

Expenses work on one device too: open a trip, Expenses tab, + Expense. Splitting with other people needs them to have joined the trip.

Games: Games tab. "One phone" mode works on a single device; "Everyone's phone" needs other members nearby.
```

## Assets

| Asset | File |
| --- | --- |
| iPhone 6.3″ | `screenshots/ios-6.3/` (1206×2622, 9 shots) |
| iPhone 6.1″ | `screenshots/ios-6.1/` (1179×2556, 9 shots) |
| iPad 13″ (required: the app supports iPad) | `screenshots/ipad-13/` (2064×2752, 7 shots) |

Screenshot order: trips ("Android and iPhone, one shared trip"), photos, invite, trip
details (3 iPhones, 3 Android), expenses, percent split, settle up, games, welcome.
| Header artwork (21:9) | `app-store-header.png` (3840×1646) |
| Search artwork (3:2) | `app-store-search.png` (3840×2560) |
| Universal artwork (16:9) | `app-store-universal.png` (5244×2950); text stays inside the 21:9 and 3:2 centre crops |

The app icon comes from the build (`assets/icon.png`, 1024×1024), not from
App Store Connect.
