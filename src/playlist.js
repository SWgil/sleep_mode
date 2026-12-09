/** Pick the next video id at random, avoiding lastId when there is a choice. */
export function pickNext(ids, lastId, rng = Math.random) {
  if (!ids.length) return null;
  const pool = ids.length > 1 ? ids.filter(id => id !== lastId) : ids;
  const choices = pool.length ? pool : ids;
  return choices[Math.min(choices.length - 1, Math.floor(rng() * choices.length))];
}
