/** jsdom has no matchMedia; tests choose the system colour preference with this stub. */
export function stubMatchMedia(matches: boolean): void {
  window.matchMedia = (query: string): MediaQueryList => {
    // The deprecated addListener and removeListener are left out: the application uses addEventListener.
    const list: Omit<MediaQueryList, 'addListener' | 'removeListener'> = {
      matches,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }
    return list as MediaQueryList
  }
}
