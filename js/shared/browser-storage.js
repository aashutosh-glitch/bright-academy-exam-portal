const storageFallback = new Map();

function readBrowserStorage(area, key) {
  const entry = `${area}:${key}`;
  if (storageFallback.has(entry)) return storageFallback.get(entry);
  try {
    return globalThis[area].getItem(key);
  } catch {
    return null;
  }
}

function writeBrowserStorage(area, key, value) {
  const entry = `${area}:${key}`;
  try {
    globalThis[area].setItem(key, value);
    storageFallback.delete(entry);
  } catch {
    storageFallback.set(entry, String(value));
  }
}

function removeBrowserStorage(area, key) {
  const entry = `${area}:${key}`;
  try {
    globalThis[area].removeItem(key);
    storageFallback.delete(entry);
  } catch {
    storageFallback.set(entry, null);
  }
}
