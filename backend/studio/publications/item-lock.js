// One operation per channel variant at a time, within this process (the Studio backend and its scheduler run in one):
// a double click must not create two CMS articles, and taking a variant back to a draft must not interleave with its
// publication — it either happens before the publication starts (which then refuses) or after it ended (which then refuses).
const locks = new Map();
export async function exclusive(key, fn) {
  const previous = locks.get(key) || Promise.resolve();
  const current = previous.catch(() => undefined).then(fn);
  locks.set(key, current);
  try {
    return await current;
  } finally {
    if (locks.get(key) === current) locks.delete(key);
  }
}
