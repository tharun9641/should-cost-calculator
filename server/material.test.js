import assert from 'node:assert/strict';
import { detectMaterial } from './material.js';

const cases = {
  'MATERIAL: SS304 2mm': 'Stainless steel', '316L': 'Stainless steel', 'Stainless steel 304': 'Stainless steel',
  'AL 6061-T6': 'Aluminium', 'Aluminium 5052 H32': 'Aluminium',
  'BRASS CZ121': 'Brass / copper', 'Ti-6Al-4V': 'Titanium', 'ABS black': 'Plastic',
  'CRCA 1.5 THK': 'Steel', 'MS plate': 'Steel', 'S355 structural': 'Steel',
  'plate-300x150x3': null,
};
for (const [text, want] of Object.entries(cases)) assert.equal(detectMaterial(text), want, text);
console.log('material detection tests passed');
