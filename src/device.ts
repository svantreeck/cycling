/** iPhone/iPad, including iPads that report a Mac user agent. */
export const isIOS = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));

/** An iPad rather than an iPhone: by its screen, as both say they're a Mac when they ask for a desktop site. */
export const isPad = () => isIOS() && Math.min(screen.width, screen.height) >= 700;
