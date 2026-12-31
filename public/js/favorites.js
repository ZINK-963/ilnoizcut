const favoritesKey = 'jjcut-favorites';

export function readFavorites() {
  try {
    const value = JSON.parse(globalThis.localStorage.getItem(favoritesKey) || '[]');
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []);
  } catch (error) {
    console.error('Unable to read saved product favorites:', error);
    return new Set();
  }
}

export function toggleFavorite(id) {
  const favorites = readFavorites();
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  try {
    globalThis.localStorage.setItem(favoritesKey, JSON.stringify([...favorites]));
  } catch (error) {
    console.error('Unable to save product favorites:', error);
    return null;
  }
  return favorites.has(id);
}
