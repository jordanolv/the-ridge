import type * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const mixed = parts.some(part => part.index === null);
  const merged = mergeGeometries(mixed ? parts.map(part => (part.index === null ? part : part.toNonIndexed())) : parts);
  if (!merged) throw new Error('Géométries incompatibles');
  return merged;
}
