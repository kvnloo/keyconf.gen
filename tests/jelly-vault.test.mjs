import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  jellyKeyFamilies,
  jellyKeyVariants,
  findJellyKeyVariant,
  buildJellyBoardSelections,
} from '../lib/jellykey-catalog.ts';
import { evaluateTypingWave } from '../lib/jellykey-living.ts';
import { parseAccessories } from '../lib/build-accessories.ts';
import layouts from '../public/models/layouts.json' with { type: 'json' };

test('vault pages partition the complete catalog without duplicate IDs', () => {
  assert.equal(new Set(jellyKeyVariants.map((v) => v.id)).size, 4416);
  for (const v of jellyKeyVariants) {
    for (const p of jellyKeyFamilies[0].profiles) {
      const id = v.id + '::' + p;
      assert.equal(findJellyKeyVariant(id).profile, p);
      assert.ok(id.length <= 120);
    }
  }
  assert.equal(findJellyKeyVariant(jellyKeyVariants[0].id + '::invalid'), null);
});
test('each kit has Draco, UVs, a resin mesh and Cycles WebP layers', () => {
  for (const { archetypeGlb } of jellyKeyFamilies) {
    const path = 'public/' + archetypeGlb;
    const glb = readFileSync(path);
    assert.equal(glb.readUInt32LE(8), glb.length);
    const json = JSON.parse(
      glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)),
    );
    assert.ok(json.extensionsUsed.includes('KHR_draco_mesh_compression'));
    assert.ok(json.nodes.some((n) => n.name.includes('ResinShell')));
    assert.ok(
      json.meshes.every((m) =>
        m.primitives.every((p) => 'TEXCOORD_0' in p.attributes),
      ),
    );
    assert.match(json.asset.generator, /Blender.*v5\./);
    for (const suffix of [
      '.webp',
      '-passes.webp',
      '-surface.webp',
      '-light.webp',
      '-albedo.webp',
      '-normal.webp',
    ])
      assert.equal(
        readFileSync(path.replace('.glb', suffix)).toString('ascii', 8, 12),
        'WEBP',
      );
  }
});
test('all-board placement and profile override round trip through strict parser', () => {
  for (const keys of Object.values(layouts)) {
    const caps = buildJellyBoardSelections('all-14-families', keys);
    assert.equal(caps.length, keys.length);
    caps[0].productId += '::Cubic';
    assert.deepEqual(parseAccessories(caps), caps);
    assert.equal(
      new Set(caps.map((c) => findJellyKeyVariant(c.productId).familyId)).size,
      14,
    );
  }
});
test('wave arrives after travel and expires', () => {
  const waves = [{ x: 0, z: 0, time: 1, strength: 1 }];
  assert.equal(evaluateTypingWave(0, 0, 1, waves), 1);
  assert.ok(
    evaluateTypingWave(3, 0, 1 + 3 / 9, waves) >
      evaluateTypingWave(3, 0, 1, waves),
  );
  assert.equal(evaluateTypingWave(3, 0, 4, waves), 0);
});
