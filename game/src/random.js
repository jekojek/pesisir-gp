// Seeded random numbers (mulberry32): the same seed always gives the same
// world, so a screenshot scene and a practice run can be replayed exactly.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] from a seeded random function. */
export function randInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** Pick one element from an array with a seeded random function. */
export function pick(random, array) {
  return array[Math.floor(random() * array.length)];
}
