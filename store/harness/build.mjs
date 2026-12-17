// Bundles src/main.tsx (the real app screens + sample data) for the browser, with
// react-native -> react-native-web and native-only modules stubbed. Also renders the
// illustrated stand-in photos into out/photos/.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const H = dirname(fileURLToPath(import.meta.url));
const APP = join(H, '..', '..');
const NM = join(H, 'node_modules');
mkdirSync(join(H, 'out', 'photos'), { recursive: true });
copyFileSync(join(H, 'index.html'), join(H, 'out', 'index.html'));

const stub = (filter, file) => ({ filter, file });
const stubs = [
  stub(/\/rn\/[A-Za-z]+$/, 'src/rnmock.ts'),
  stub(/^(expo-network|expo-status-bar|expo-font|expo-camera|react-native-safe-area-context)$/, 'src/expo.ts'),
  stub(/^@react-native\/assets-registry/, 'src/assets.ts'),
  stub(/fabric\/NativeSvg/, 'src/null.ts'),
  stub(/^@expo\/vector-icons$/, 'src/icons.tsx'),
];
const plugin = (list) => ({
  name: 'stubs',
  setup(b) {
    for (const s of list) b.onResolve({ filter: s.filter }, () => ({ path: join(H, s.file) }));
  },
});
const common = {
  bundle: true,
  jsx: 'automatic',
  resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
  nodePaths: [NM, join(APP, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
  loader: { '.js': 'jsx' },
  logLevel: 'error',
};

// 1. Stand-in photos: the app's own scene art, cropped like photos, as SVG files.
await build({
  ...common,
  entryPoints: [join(H, 'src', 'photos-gen.tsx')],
  outfile: join(H, 'out', 'photos-gen.cjs'),
  platform: 'node',
  format: 'cjs',
  alias: { react: join(NM, 'react'), 'react-dom': join(NM, 'react-dom') },
  plugins: [plugin([stub(/^react-native-svg$/, 'src/svg-node.tsx'), stub(/^react-native$/, 'src/rn-node.ts')])],
});
execFileSync(process.execPath, [join(H, 'out', 'photos-gen.cjs'), join(H, 'out')], { stdio: 'inherit' });

// 2. The screens.
await build({
  ...common,
  entryPoints: [join(H, 'src', 'main.tsx')],
  outfile: join(H, 'out', 'bundle.js'),
  format: 'iife',
  mainFields: ['browser', 'module', 'main'],
  define: { ...common.define, global: 'window' },
  alias: { 'react-native': 'react-native-web', react: join(NM, 'react'), 'react-dom': join(NM, 'react-dom'), 'react-native-svg': join(NM, 'react-native-svg') },
  plugins: [plugin(stubs)],
});
console.log('built out/bundle.js');

// 3. The demo video's screens (src/demo.tsx), served by out/demo.html.
await build({
  ...common,
  entryPoints: [join(H, 'src', 'demo.tsx')],
  outfile: join(H, 'out', 'demo.js'),
  format: 'iife',
  mainFields: ['browser', 'module', 'main'],
  define: { ...common.define, global: 'window' },
  alias: { 'react-native': 'react-native-web', react: join(NM, 'react'), 'react-dom': join(NM, 'react-dom'), 'react-native-svg': join(NM, 'react-native-svg') },
  plugins: [plugin(stubs)],
});
writeFileSync(join(H, 'out', 'demo.html'), readFileSync(join(H, 'index.html'), 'utf8').replace('bundle.js', 'demo.js'));
console.log('built out/demo.js');
