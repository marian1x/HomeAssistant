// Cross-layer contract parity test: server (Python) <-> web (TypeScript) <-> Android (Kotlin).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bindings } from '../src/model.ts';
import { GROUPS } from '../src/arrange.ts';

const [appPy, policyPy, modelKt, homeTsx] = await Promise.all([
  readFile('server/app.py', 'utf8'),
  readFile('server/policy.py', 'utf8'),
  readFile('android/app/src/main/java/ro/salavat/casa/data/Model.kt', 'utf8'),
  readFile('src/HomeDashboard.tsx', 'utf8'),
]);

// 1. Core bindings parity between server/policy.py, src/model.ts and Model.kt
const ktBindings = Object.fromEntries(
  [...modelKt.matchAll(/"([a-zA-Z0-9_]+)"\s+to\s+"([^"]+)"/g)].map((m) => [m[1], m[2]]),
);
for (const [key, entity] of Object.entries(bindings)) {
  assert.equal(ktBindings[key], entity, `Model.kt DEFAULT_BINDINGS mismatch for "${key}"`);
  assert.ok(policyPy.includes(`'${key}':`), `server/policy.py BINDINGS missing "${key}"`);
}

// 2. Device category groups parity across arrange.ts, server/app.py and Model.kt
const ktGroups = [...modelKt.matchAll(/[A-Z]+\("([a-z]+)",/g)].map((m) => m[1]);
assert.deepEqual(ktGroups, GROUPS, 'Android Category enum must match web GROUPS order');
for (const g of GROUPS) {
  assert.ok(appPy.includes(`'${g}'`), `server/app.py Layout.groups missing "${g}"`);
}

// 3. Custom view icons parity between server/app.py and src/HomeDashboard.tsx
const pyIconsLine = appPy.match(/VIEW_ICONS\s*=\s*Literal\[([^\]]+)\]/);
assert.ok(pyIconsLine, 'VIEW_ICONS missing in server/app.py');
const pyIcons = [...pyIconsLine[1].matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);
const webIconsBlock = homeTsx.match(/const VIEW_ICONS\s*=\s*\[([\s\S]*?)\]\s*as const/);
assert.ok(webIconsBlock, 'VIEW_ICONS missing in src/HomeDashboard.tsx');
const webIcons = [...webIconsBlock[1].matchAll(/\['([a-z0-9-]+)'/g)].map((m) => m[1]);
assert.deepEqual(webIcons, pyIcons, 'Web VIEW_ICONS must match server/app.py VIEW_ICONS');

console.log(`CONTRACT OK (${Object.keys(bindings).length} bindings, ${GROUPS.length} groups, ${pyIcons.length} view icons)`);
