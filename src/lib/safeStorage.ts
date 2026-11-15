/**
 * Safe wrapper around localStorage that handles SSR, disabled storage,
 * and environments where window.localStorage or getItem is undefined.
 */
export const safeStorage = {
  getItem(key: string): string | null {
    try {
      if (
        typeof window !== 'undefined' &&
        window.localStorage &&
        typeof window.localStorage.getItem === 'function'
      ) {
        return window.localStorage.getItem(key);
      }
    } catch {
      // Storage blocked or inaccessible
    }
    return null;
  },

  setItem(key: string, value: string): void {
    try {
      if (
        typeof window !== 'undefined' &&
        window.localStorage &&
        typeof window.localStorage.setItem === 'function'
      ) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // Storage blocked or inaccessible
    }
  },

  removeItem(key: string): void {
    try {
      if (
        typeof window !== 'undefined' &&
        window.localStorage &&
        typeof window.localStorage.removeItem === 'function'
      ) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Storage blocked or inaccessible
    }
  },
};

export default safeStorage;

