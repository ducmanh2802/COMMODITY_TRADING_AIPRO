import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_H, MAP_W, projectX, projectY, ringsToPath } from './mapProjection';

test('corners map to viewBox corners', () => {
  assert.equal(projectX(-125), 0);
  assert.equal(projectX(145), MAP_W);
  assert.equal(projectY(55), 0);
  assert.equal(projectY(-40), MAP_H);
});

test('projection is linear and north is up', () => {
  assert.equal(projectX(0) - projectX(-10), projectX(10) - projectX(0));
  assert.ok(projectY(10) < projectY(-10));
});

test('ringsToPath keeps inside rings, drops outside ones', () => {
  const inside = [[0, 0], [10, 0], [10, 10], [0, 0]];
  const outside = [[-170, 70], [-160, 70], [-160, 80], [-170, 70]];
  const d = ringsToPath([inside, outside]);
  assert.equal((d.match(/M/g) ?? []).length, 1);
  assert.ok(d.startsWith(`M${projectX(0).toFixed(1)} ${projectY(0).toFixed(1)}`));
  assert.equal(ringsToPath([outside]), '');
});

const CITIES = {
  chicago: { lat: 41.88, lon: -87.63 },
  saoPaulo: { lat: -23.55, lon: -46.63 },
  hanoi: { lat: 21.03, lon: 105.85 },
} as const;

test('known cities project inside the viewBox with consistent geography', () => {
  for (const c of Object.values(CITIES)) {
    const x = projectX(c.lon);
    const y = projectY(c.lat);
    assert.ok(x > 0 && x < MAP_W && y > 0 && y < MAP_H);
  }
  assert.ok(projectX(CITIES.chicago.lon) < projectX(CITIES.saoPaulo.lon));
  assert.ok(projectX(CITIES.saoPaulo.lon) < projectX(CITIES.hanoi.lon));
  assert.ok(projectY(CITIES.chicago.lat) < projectY(CITIES.hanoi.lat));
  assert.ok(projectY(CITIES.hanoi.lat) < projectY(CITIES.saoPaulo.lat));
});

function inRing(lon: number, lat: number, ring: ReadonlyArray<ReadonlyArray<number>>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

test('Natural Earth land outline covers the cities (same lon/lat space as markers)', async () => {
  const { feature } = await import('topojson-client');
  const { default: land } = await import('world-atlas/land-110m.json', { with: { type: 'json' } });
  const topo = land as unknown as Parameters<typeof feature>[0];
  const fc = feature(topo, (topo as unknown as { objects: { land: never } }).objects.land) as unknown as {
    features: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[];
  };
  const rings: number[][][] = [];
  for (const f of fc.features) {
    if (f.geometry.type === 'Polygon') rings.push(...(f.geometry.coordinates as number[][][]));
    else for (const poly of f.geometry.coordinates as number[][][][]) rings.push(...poly);
  }
  for (const c of Object.values(CITIES)) {
    assert.ok(rings.some((r) => inRing(c.lon, c.lat, r)), `city at ${c.lat},${c.lon} on land`);
  }
});
