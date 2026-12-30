// Считает облака точек заранее. Запуск после правок pet3d.js: npm run bake
import { writeFileSync } from 'node:fs'
import { samplePet } from '../src/pet3d.js'
const n = 42000
for (const pet of process.argv[2] ? [process.argv[2]] : ['corgi', 'boar']) {
  const { P, N, tag } = samplePet(pet, n)
  const pos = Int16Array.from(P, (v) => Math.round(v * 16000)), nor = Int8Array.from(N, (v) => Math.round(v * 127)), t = Uint8Array.from(tag)
  writeFileSync(new URL(`../public/${pet}.bin`, import.meta.url), Buffer.concat([pos, nor, t].map((a) => Buffer.from(a.buffer))))
  console.log(pet, n)
}
