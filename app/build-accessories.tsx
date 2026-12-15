'use client';

import { resolveAccessoryProducts } from '../lib/imported-accessories';
import { artisanPreviewNote } from '../lib/artisan-preview';
import { accessoryHost, documentedKeys } from '../lib/accessory-hosts';
import { useState } from 'react';
import {
  unmountedPreviewNote,
  assessAccessories,
  parseAccessories,
  newAccessorySelection,
  type AccessorySelection,
} from '../lib/build-accessories';
import StudioSelect from './studio-select';
import layouts from '../public/models/layouts.json';
import type { Build } from '../lib/build';
import './build-accessories.css';
import { findJellyKeyProduct } from '../lib/jellykey-catalog';

export default function BuildAccessories({
  openVault,
  selections,
  customAccessories,
  layout,
  selection,
  onChange,
}: {
  selections: AccessorySelection[];
  openVault?: () => void;
  customAccessories?: Build['customAccessories'];
  layout: Build['layout'];
  selection: Build['selection'];
  onChange: (selections: AccessorySelection[]) => void;
}) {
  const products = resolveAccessoryProducts(customAccessories);
  const [notice, setNotice] = useState('');
  const host = accessoryHost({ layout, selection });
  const keys = documentedKeys({ layout, selection }) ?? layouts[layout];
  const assessments = assessAccessories(selections, host, products);
  function update(next: AccessorySelection) {
    onChange(selections.map((item) => (item.id === next.id ? next : item)));
  }
  return (
    <details className="build-accessories">
      <summary>
        Accessories & artisan caps <span>{selections.length || 'Explore'}</span>
      </summary>
      {openVault && (
        <button type="button" className="vault-open" onClick={openVault}>
          Living Key Vault
        </button>
      )}
      <p>
        Assign artisan caps to keys or place a macropad beside your keyboard.
        Previews use original illustrative geometry, not the maker&apos;s sculpt
        or exact product dimensions.
      </p>
      <p>
        Up to six external module previews are shown, one per selection. Up to
        six unmounted electronics selections appear on parts trays. These
        modules are not installed or powered; wiring and firmware are not
        configured. Fit needs checking against your exact board. A replacement
        knob does not add an encoder or firmware support.
      </p>
      <div className="accessory-selections">
        {selections.map((item) => {
          const product =
            products.find((part) => part.id === item.productId) ??
            findJellyKeyProduct(item.productId);
          if (!product) return null;
          const fit = assessments[item.id];
          const location = item.location;
          return (
            <article key={item.id}>
              <div className="accessory-heading">
                <h4>{product.name}</h4>
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Remove ${product.name}`}
                  onClick={() => {
                    onChange(selections.filter((part) => part.id !== item.id));
                    setNotice(`${product.name} removed.`);
                  }}
                >
                  Remove
                </button>
              </div>
              <p>
                {product.brand} · {product.kind} · Quantity {item.quantity}
              </p>
              {product.id.startsWith('import-accessory:') && (
                <p>
                  Imported reference. Product geometry is unavailable; neutral
                  markers indicate placement only, not dimensions or physical
                  fit.
                </p>
              )}
              {product.kind === 'artisan' && (
                <>
                  <p>
                    {artisanPreviewNote(
                      {
                        layout,
                        selection,
                        accessories: selections,
                        customAccessories,
                      },
                      item.id,
                    )}
                  </p>
                </>
              )}
              {product.kind !== 'artisan' && (
                <label>
                  Quantity
                  <input
                    key={item.quantity}
                    aria-label={`Quantity for ${product.name}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={100}
                    step={1}
                    defaultValue={item.quantity}
                    onBlur={(event) => {
                      const quantity = event.currentTarget.valueAsNumber;
                      if (
                        !Number.isInteger(quantity) ||
                        quantity < 1 ||
                        quantity > 100
                      ) {
                        event.currentTarget.value = String(item.quantity);
                        setNotice(
                          'Enter a whole-number quantity from 1 to 100. Your previous quantity was kept.',
                        );
                      } else if (quantity !== item.quantity) {
                        update({ ...item, quantity });
                        setNotice(
                          `${product.name} quantity updated to ${quantity}. The scene shows one illustration per selection.`,
                        );
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.currentTarget.value = String(item.quantity);
                        event.currentTarget.blur();
                      } else if (event.key === 'Enter')
                        event.currentTarget.blur();
                    }}
                  />
                </label>
              )}
              {unmountedPreviewNote(selections, item.id, products) && (
                <p>{unmountedPreviewNote(selections, item.id, products)}</p>
              )}
              {location.kind === 'external' ? (
                <StudioSelect
                  aria-label={`Position for ${product.name}`}
                  value={location.position}
                  options={[
                    { value: 'left', label: 'Left of keyboard' },
                    { value: 'right', label: 'Right of keyboard' },
                    { value: 'above', label: 'Above keyboard' },
                  ]}
                  onValueChange={(position) => {
                    if (
                      position === 'left' ||
                      position === 'right' ||
                      position === 'above'
                    )
                      update({
                        ...item,
                        location: { kind: 'external', position },
                      });
                  }}
                />
              ) : location.kind === 'key' ? (
                <>
                  <StudioSelect
                    aria-label={`Target key for ${product.name}`}
                    value={location.keyId}
                    options={[
                      { value: 'unassigned', label: 'Choose a key' },
                      ...(!keys.some((key) => key.code === location.keyId) &&
                      location.keyId !== 'unassigned'
                        ? [
                            {
                              value: location.keyId,
                              label: `${location.keyId} · absent from this layout`,
                              disabled: true,
                            },
                          ]
                        : []),
                      ...keys.map((key) => ({
                        value: key.code,
                        label: `${key.label || key.code} · ${key.code} · ${key.width}u${key.width !== product.sizeU ? ' · different width' : ''}`,
                        disabled:
                          key.width !== product.sizeU ||
                          selections.some(
                            (other) =>
                              other.id !== item.id &&
                              other.location.kind === 'key' &&
                              other.location.keyId === key.code,
                          ),
                      })),
                    ]}
                    onValueChange={(keyId) =>
                      update({ ...item, location: { kind: 'key', keyId } })
                    }
                  />
                  <p>
                    Key choices follow{' '}
                    {host
                      ? 'the documented Q1 Max ANSI layout'
                      : `the ${layout}% visual study`}
                    . Matching width does not verify stem, profile or clearance.
                  </p>
                </>
              ) : host?.slots ? (
                <StudioSelect
                  aria-label={`Board slot for ${product.name}`}
                  value={location.slotId}
                  options={[
                    { value: 'unassigned', label: 'Choose a slot' },
                    ...host.slots.map((slot) => ({
                      value: slot.id,
                      label: 'Stock knob cap',
                      disabled: !slot.kinds.includes(product.kind),
                    })),
                    ...(location.slotId !== 'unassigned' &&
                    !host.slots.some((slot) => slot.id === location.slotId)
                      ? [
                          {
                            value: location.slotId,
                            label: `${location.slotId} · undocumented slot`,
                            disabled: true,
                          },
                        ]
                      : []),
                  ]}
                  onValueChange={(slotId) =>
                    update({ ...item, location: { kind: 'embedded', slotId } })
                  }
                />
              ) : (
                <label className="accessory-placement">
                  Board slot
                  <input
                    aria-label={`Board slot for ${product.name}`}
                    key={location.slotId}
                    defaultValue={location.slotId}
                    maxLength={80}
                    onBlur={(event) => {
                      const value = event.target.value;
                      if (!value.trim()) event.target.value = location.slotId;
                      else {
                        try {
                          const next = parseAccessories(
                            [
                              {
                                ...item,
                                location: { kind: 'embedded', slotId: value },
                              },
                            ],
                            products,
                          )[0];
                          update(next);
                          setNotice(
                            'Placement saved. Physical fit still needs checking.',
                          );
                        } catch {
                          event.target.value = location.slotId;
                          setNotice(
                            'Use letters, numbers, dots, dashes, underscores or colons for a key or slot identifier.',
                          );
                        }
                      }
                    }}
                  />
                </label>
              )}
              <p className="accessory-fit">
                Fit {fit.status}: {fit.reasons.join(' ')}
              </p>
              <a href={product.source} target="_blank" rel="noreferrer">
                Maker specifications ↗
              </a>
            </article>
          );
        })}
      </div>
      <details className="accessory-picker">
        <summary>Add an accessory</summary>
        <div className="accessory-options">
          {products.map((product) => (
            <article key={product.id}>
              <h4>{product.name}</h4>
              <p>{product.detail}</p>
              <div className="accessory-heading">
                <a href={product.source} target="_blank" rel="noreferrer">
                  {product.brand} ↗
                </a>
                <button
                  type="button"
                  className="text-button"
                  disabled={selections.length >= 100}
                  onClick={() => {
                    onChange([
                      ...selections,
                      newAccessorySelection(product.id, products),
                    ]);
                    setNotice(
                      `${product.name} added to your build plan. Fit is not verified.`,
                    );
                  }}
                >
                  Add <span className="sr-only">{product.name}</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      </details>
      <output>{notice}</output>
    </details>
  );
}
