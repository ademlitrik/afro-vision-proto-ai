import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const imgDir = path.resolve(rootDir, 'node_modules', '@img');

if (!fs.existsSync(imgDir)) {
  fs.mkdirSync(imgDir, { recursive: true });
}

const packages = [
  { name: '@img/sharp-darwin-x64', version: '0.33.5', folder: 'sharp-darwin-x64' },
  { name: '@img/sharp-libvips-darwin-x64', version: '1.0.4', folder: 'sharp-libvips-darwin-x64' },
  { name: '@img/sharp-darwin-arm64', version: '0.33.5', folder: 'sharp-darwin-arm64' },
  { name: '@img/sharp-libvips-darwin-arm64', version: '1.0.4', folder: 'sharp-libvips-darwin-arm64' }
];

console.log('[SHARP-PREBUILD] Ensuring all macOS Sharp prebuilt libraries exist...');

const tmpDir = path.resolve(rootDir, '.tmp_npm_pack');
if (!fs.existsSync(tmpDir)) {
  fs.mkdirSync(tmpDir, { recursive: true });
}

for (const pkg of packages) {
  const targetDir = path.join(imgDir, pkg.folder);
  console.log(`[SHARP-PREBUILD] Downloading ${pkg.name}@${pkg.version}...`);
  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    execSync(`npm pack ${pkg.name}@${pkg.version}`, { cwd: tmpDir, stdio: 'inherit' });
    const tarballs = fs.readdirSync(tmpDir).filter(f => f.endsWith('.tgz'));
    for (const tgz of tarballs) {
      const tgzPath = path.join(tmpDir, tgz);
      execSync(`tar -xzf "${tgzPath}" -C "${targetDir}" --strip-components=1`, { stdio: 'inherit' });
      fs.unlinkSync(tgzPath);
    }
    console.log(`[SHARP-PREBUILD] Successfully installed ${pkg.folder}`);
  } catch (err) {
    console.error(`[SHARP-PREBUILD ERROR] Failed for ${pkg.name}:`, err);
  }
}

if (fs.existsSync(tmpDir)) {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {}
}

console.log('[SHARP-PREBUILD] Done. Checking installed folders in node_modules/@img:');
try {
  console.log(fs.readdirSync(imgDir));
} catch {}
