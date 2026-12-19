import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildJellyBoardSelections,
  findJellyKeyVariant,
  jellyBoardPresets,
  jellyKeyFamilies as families,
  jellyKeyVariants as catalog,
  type JellyKeyVariant,
} from '../lib/jellykey-catalog';
import { plate, view } from '../lib/jelly-vault';
import type { Build } from '../lib/build';
import layouts from '../public/models/layouts.json';
import './jelly-vault.css';

export default function JellyVault({
  build,
  close,
  live,
  setLive,
  apply,
}: {
  build: Build;
  close: () => void;
  live: boolean;
  setLive: (on: boolean) => void;
  apply: (items: Build['accessories']) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    wall = useRef<HTMLCanvasElement>(null),
    macro = useRef<HTMLCanvasElement>(null);
  const tray = useRef<ReturnType<typeof view> | null>(null),
    hero = useRef<ReturnType<typeof view> | null>(null);
  const [query, q] = useState(''),
    [family, f] = useState(''),
    [size, s] = useState(''),
    [profile, p] = useState(''),
    [choice, choose] = useState(
      catalog.find((v) => v.familyId === 'betta-saga') ?? catalog[0],
    ),
    [position, pos] = useState(''),
    [photo, toggle] = useState(false),
    [page, go] = useState(0);
  const [reduced, reduce] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const filtered = useMemo(
    () =>
      catalog.filter(
        (v) =>
          (!family || v.familyId === family) &&
          (!size || v.sizeU === Number(size)) &&
          `${v.collectionName} ${v.edition} ${v.familyLabel}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      ),
    [family, size, query],
  );
  const items = useMemo(
    // Interleave the two trays so late collections also appear on opening.
    () =>
      filtered.length <= 2208
        ? filtered
        : filtered.filter((_, i) => i % 2 === page),
    [filtered, page],
  );
  const current = items.includes(choice) ? choice : items[0];
  const selected = useMemo(
    () =>
      current && profile
        ? findJellyKeyVariant(`${current.id}::${profile}`)
        : current,
    [current, profile],
  );
  const keys = layouts[build.layout],
    targets = keys.filter((k) => k.width === selected?.sizeU);
  const code =
    targets.find((k) => k.code === position)?.code ?? targets[0]?.code;
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    const pref = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => reduce(pref.matches);
    pref.addEventListener('change', sync);
    tray.current = view(wall.current!, false);
    hero.current = view(macro.current!, true);
    return () => {
      pref.removeEventListener('change', sync);
      tray.current?.dispose();
      hero.current?.dispose();
      d.close();
    };
  }, []);
  useEffect(() => {
    tray.current?.grid(items);
  }, [items]);
  useEffect(() => {
    if (selected) hero.current?.inspect(selected);
  }, [selected]);
  useEffect(() => {
    tray.current?.play(live && !reduced);
    hero.current?.play(live && !reduced && !photo && !!selected);
  }, [live, reduced, photo, selected]);
  function pick(v: JellyKeyVariant) {
    choose(v);
    toggle(false);
  }
  const retained = build.accessories.filter(
    (a) => a.location.kind !== 'key' || a.location.keyId !== code,
  );
  const extras = build.accessories.filter(
    (a) => a.location.kind !== 'key' || a.location.keyId === 'unassigned',
  );
  return (
    <dialog
      className="jv"
      ref={dialog}
      aria-label="Living Key Vault"
      onCancel={close}
    >
      <div className="jv-title">
        <h2>Living Key Vault</h2>
        <button
          disabled={reduced}
          aria-pressed={live && !reduced}
          onClick={() => setLive(!live)}
        >
          {reduced
            ? 'Reduced motion'
            : live
              ? 'Living mode on'
              : 'Living mode off'}
        </button>
        <button onClick={close}>Close</button>
      </div>
      <div className="jv-tools">
        <input
          type="search"
          aria-label="Search collections"
          placeholder="184 collections"
          value={query}
          onChange={(e) => {
            q(e.target.value);
            go(0);
          }}
        />
        <select
          aria-label="Family"
          value={family}
          onChange={(e) => {
            f(e.target.value);
            go(0);
          }}
        >
          <option value="">All families</option>
          {families.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Width"
          value={size}
          onChange={(e) => {
            s(e.target.value);
            go(0);
          }}
        >
          <option value="">All widths</option>
          {families[0].sizesU.map((a) => (
            <option key={a} value={a}>
              {a}u
            </option>
          ))}
        </select>
        <select
          aria-label="Profile"
          value={profile}
          onChange={(e) => p(e.target.value)}
        >
          <option value="">Default profile</option>
          {families[0].profiles.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>
      <div className="jv-body">
        <section>
          <div className="jv-line">
            <span>
              {items.length.toLocaleString('en-US')} on tray ·{' '}
              {filtered.length.toLocaleString('en-US')} studies
            </span>
            {filtered.length > 2208 && (
              <button onClick={() => go(1 - page)}>
                {page ? 'Previous tray' : 'Next tray'}
              </button>
            )}
          </div>
          <canvas
            aria-label="Jelly Key tray"
            ref={wall}
            onClick={(e) => {
              const v = tray.current?.locate(e.nativeEvent);
              if (v) pick(v);
            }}
          />
          {current ? (
            <select
              aria-label="Inspect a study"
              value={current.id}
              onChange={(e) => pick(items[e.target.selectedIndex])}
            >
              {items.map((v) => (
                <option value={v.id} key={v.id}>
                  {v.collectionName} · {v.edition} · {v.sizeU}u
                </option>
              ))}
            </select>
          ) : (
            <p>No matches. Clear a filter to see more keys.</p>
          )}
        </section>
        <aside hidden={!selected}>
          <div className="jv-line">
            <span>
              {selected?.profile} · {selected?.sizeU}u
            </span>
            <button onClick={() => toggle(!photo)}>
              {photo ? 'Live 3D' : 'Cycles reference'}
            </button>
          </div>
          <div className="jv-stage">
            <canvas aria-label="Live turntable" ref={macro} />
            {photo && selected && (
              <figure
                aria-label="Cycles reference of the family archetype, native width"
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: `#123438 url(${plate(selected)}) center / contain no-repeat`,
                }}
              />
            )}
          </div>
          <h3>{selected?.collectionName}</h3>
          <a href={selected?.source} target="_blank" rel="noreferrer">
            {selected?.edition} · Collection ↗
          </a>
          <div className="jv-line">
            <select
              aria-label="Target key"
              value={code ?? ''}
              onChange={(e) => pos(e.target.value)}
            >
              {targets.map((k) => (
                <option key={k.code} value={k.code}>
                  {k.label || k.code}
                </option>
              ))}
            </select>
            <button
              className="jv-equip"
              disabled={!code || retained.length >= 100}
              onClick={() => {
                if (selected && code)
                  apply([
                    ...retained,
                    {
                      id: crypto.randomUUID(),
                      productId: selected.id,
                      quantity: 1,
                      location: { kind: 'key', keyId: code },
                    },
                  ]);
              }}
            >
              {code ? 'Equip to keyboard' : 'No matching width'}
            </button>
          </div>
        </aside>
      </div>
      <div className="jv-presets">
        <strong>All-Jelly Living Board</strong>
        {jellyBoardPresets.map((a) => {
          const caps = buildJellyBoardSelections(a.id, keys);
          return (
            <button
              key={a.id}
              disabled={caps.length + extras.length > 100}
              title={a.description}
              onClick={() => apply([...extras, ...caps])}
            >
              {a.name}
            </button>
          );
        })}
      </div>
      <small>
        Illustrative Blender studies, not verified editions or physical fits.
        Presets replace mounted caps on your {build.layout}% layout. Undo
        restores the previous build.
      </small>
    </dialog>
  );
}
