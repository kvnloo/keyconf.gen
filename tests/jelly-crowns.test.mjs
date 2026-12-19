import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { jellyKeyVariants, jellyKeyFamilies } from '../lib/jellykey-catalog.ts';

test('every profile and pitch resolves to a separate UV-mapped Blender 5 crown in metres', () => {
  const file = readFileSync('public/models/jellykeys/crowns.glb');
  assert.equal(file.readUInt32LE(8), file.length);
  const g = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
  assert.match(g.asset.generator, /Blender/);
  const expected = new Set(
    jellyKeyVariants.flatMap((v) =>
      jellyKeyFamilies[0].profiles.map((p) => `${p}_${v.sizeU}`),
    ),
  );
  assert.equal(expected.size, 40);
  assert.deepEqual(new Set(g.nodes.map((n) => n.name)), expected);
  assert.equal(new Set(g.nodes.map((n) => n.mesh)).size, 40);
  for (const n of g.nodes) {
    const p = g.meshes[n.mesh].primitives[0];
    assert.ok(p.extensions.KHR_draco_mesh_compression);
    assert.ok('TEXCOORD_0' in p.attributes);
    const { min, max } = g.accessors[p.attributes.POSITION];
    const width = Number(n.name.split('_')[1]);
    assert.ok(
      Math.abs(max[0] - min[0] - (width * 0.01905 - 0.00105)) < 0.0004,
      n.name,
    );
    assert.ok(Math.abs(min[1] - 0.0028) < 0.0002, n.name);
  }
});
