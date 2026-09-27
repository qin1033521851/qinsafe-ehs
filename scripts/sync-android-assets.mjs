import { cp, mkdir, rm, copyFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicRoot = resolve(projectRoot, 'public');
const assetsRoot = resolve(projectRoot, 'android', 'app', 'src', 'main', 'assets');
const expectedPrefix = `${resolve(projectRoot, 'android', 'app', 'src', 'main')}${sep}`;

if (!assetsRoot.startsWith(expectedPrefix) || !assetsRoot.endsWith(`${sep}assets`)) {
  throw new Error(`拒绝清理非预期目录：${assetsRoot}`);
}

await rm(assetsRoot, { recursive: true, force: true });
await mkdir(resolve(assetsRoot, 'data'), { recursive: true });
await cp(publicRoot, assetsRoot, { recursive: true });
await copyFile(resolve(projectRoot, 'data', 'catalog.json'), resolve(assetsRoot, 'data', 'catalog.json'));
await copyFile(resolve(projectRoot, 'src', 'lib', 'catalog.mjs'), resolve(assetsRoot, 'catalog-core.mjs'));
await copyFile(resolve(projectRoot, 'android', 'local-api.mjs'), resolve(assetsRoot, 'local-api.mjs'));

console.log(`Android 资源已同步：${assetsRoot}`);
