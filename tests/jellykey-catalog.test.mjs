import test from 'node:test';
import assert from 'node:assert/strict';
import layouts from '../public/models/layouts.json' with { type: 'json' };
import {
  buildJellyBoardSelections,
  findJellyKeyVariant,
  jellyBoardPresets,
  jellyKeyCatalogStats,
  jellyKeyCollections,
  jellyKeyFamilies,
  jellyKeyVariants,
} from '../lib/jellykey-catalog.ts';
import {
  newAccessorySelection,
  parseAccessories,
} from '../lib/build-accessories.ts';

test('catalog includes all 184 verified Jelly Key collections across 14 families and 2,000+ animated keys', () => {
  assert.equal(jellyKeyCollections.length, 184);
  assert.equal(jellyKeyFamilies.length, 14);
  assert.ok(jellyKeyVariants.length >= 2208);
  assert.equal(jellyKeyCatalogStats.collections, 184);
  for (const col of jellyKeyCollections) {
    assert.ok(
      col.source.startsWith('https://www.jellykey.com/artisan-keycaps/'),
      `unexpected source URL: ${col.source}`,
    );
  }
});

test('legacy Zen Pond V IDs and new jk:* IDs resolve and round-trip through parseAccessories', () => {
  const legacy = findJellyKeyVariant('jelly-key-zen-pond-v-1u');
  assert.ok(legacy);
  assert.equal(legacy.familyId, 'zen-pond');
  assert.equal(legacy.motionEngine, 'swimming-koi-caustics');

  const sample = jellyKeyFamilies.map((fam, idx) => {
    const first = jellyKeyVariants.find(
      (v) => v.familyId === fam.id && v.sizeU === 1,
    );
    assert.ok(first, `missing 1u variant for ${fam.id}`);
    return {
      ...newAccessorySelection(first.id),
      location: { kind: 'key', keyId: `Key${String.fromCharCode(65 + idx)}` },
    };
  });
  assert.deepEqual(
    parseAccessories(JSON.parse(JSON.stringify(sample))),
    sample,
  );
});

test('all-jelly living board presets populate every matching key width within parseAccessories bounds', () => {
  for (const preset of jellyBoardPresets) {
    const picks = buildJellyBoardSelections(preset.id, layouts['60']);
    assert.ok(
      picks.length >= 50,
      `expected >= 50 keys for ${preset.id}, got ${picks.length}`,
    );
    assert.ok(picks.length <= 100);
    assert.deepEqual(
      parseAccessories(JSON.parse(JSON.stringify(picks))),
      picks,
    );
  }
});
