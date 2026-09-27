import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

test('网页与 PWA 使用覃安EHS和 QinSafe EHS 品牌名', async () => {
  const html = await readFile(resolve(projectRoot, 'public', 'index.html'), 'utf8');
  const manifest = JSON.parse(await readFile(resolve(projectRoot, 'public', 'manifest.webmanifest'), 'utf8'));

  assert.match(html, /<title>覃安EHS · QinSafe EHS<\/title>/);
  assert.match(html, /<strong>覃安EHS<\/strong>/);
  assert.match(html, /<small>QinSafe EHS<\/small>/);
  assert.equal(manifest.name, '覃安EHS · QinSafe EHS');
  assert.equal(manifest.short_name, '覃安EHS');
});

test('Android 使用新包名、显示名和 0.3.1 版本', async () => {
  const gradle = await readFile(resolve(projectRoot, 'android', 'app', 'build.gradle.kts'), 'utf8');
  const strings = await readFile(resolve(projectRoot, 'android', 'app', 'src', 'main', 'res', 'values', 'strings.xml'), 'utf8');
  const activity = await readFile(resolve(projectRoot, 'android', 'app', 'src', 'main', 'java', 'com', 'qinsafe', 'ehs', 'MainActivity.java'), 'utf8');

  assert.match(gradle, /applicationId = "com\.qinsafe\.ehs"/);
  assert.match(gradle, /versionCode = 4/);
  assert.match(gradle, /versionName = "0\.3\.1"/);
  assert.match(strings, />覃安EHS<\/string>/);
  assert.match(activity, /^package com\.qinsafe\.ehs;/);
});
