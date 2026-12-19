# Store assets

Ready to upload. Website, support and privacy pages: https://codewithanand.com/tripmesh, `/support`,
`/privacy` (source: the `portfolio-polish` repo). The copy is in [`play-listing.md`](./play-listing.md) and
[`app-store-listing.md`](./app-store-listing.md).

| Asset | File | Spec |
| --- | --- | --- |
| Store icon (Play) | `icon-512.png` | 512×512 PNG, from `../assets/icon.png` |
| Feature graphic (Play) | `feature-graphic.png` | 1024×500 |
| Phone screenshots (Play) | `screenshots/play-phone/` | 1080×1920, 8 shots |
| iPhone 6.3″ | `screenshots/ios-6.3/` | 1206×2622, 9 shots |
| iPhone 6.1″ | `screenshots/ios-6.1/` | 1179×2556, 9 shots |
| iPad 13″ | `screenshots/ipad-13/` | 2064×2752, 7 shots |
| App Store header / search / universal | `app-store-*.png` | 3840×1646, 3840×2560, 5244×2950 |

## How the screenshots are made

The screenshots show the **real app screens**: [`harness/`](./harness) bundles the
app's own React components with react-native-web and renders them in headless
Chrome. It uses sample data: fictional people and four sample trips. The trip
photos are the app's own illustrated scenes, standing in for real photos. The
first trip also has sample expenses (equal, exact and percent splits, and a payment).
Native-only modules (camera, file system, networking) are stubbed. Animations
jump to their end state so nothing is caught mid-fade.

[`harness/shoot.mjs`](./harness/shoot.mjs) frames each screen in a phone with
a caption, and draws the promotional artwork, at each store's exact pixel size.

To regenerate everything after a UI change:

```sh
cd store/harness
npm install          # once; its dependencies stay separate from the app's
npm run shots        # needs google-chrome (or set CHROME=/path/to/chrome)
```

Delete `screenshots/*/*.png` first if you remove or reorder screens, so no stale
numbered files are left behind. Headless Chrome occasionally writes a truncated PNG:
open-check the output (or re-run) before uploading.

Captions, screen order and sizes are at the top of `shoot.mjs`. The sample trips
and people are in `harness/src/main.tsx`.

The App Store Connect icon comes from the build, and the Play icon is
`icon-512.png`, which is scaled down from the same artwork.
