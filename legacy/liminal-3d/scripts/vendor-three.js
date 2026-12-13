// Copies the three.js addons the renderer uses into src/renderer/vendor/three/ (same relative layout).
// electron-builder drops node_modules/*/examples from the installer, so the addons cannot be loaded
// from there in the packaged app. Run after upgrading three: npm run vendor
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const from = path.join(root, 'node_modules', 'three', 'examples', 'jsm');
const to = path.join(root, 'src', 'renderer', 'vendor', 'three');
for (const rel of ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js']) {
  fs.mkdirSync(path.dirname(path.join(to, rel)), { recursive: true });
  fs.copyFileSync(path.join(from, rel), path.join(to, rel));
}
fs.copyFileSync(path.join(root, 'node_modules', 'three', 'LICENSE'), path.join(to, 'LICENSE'));
console.log('vendored three addons into', path.relative(root, to));
