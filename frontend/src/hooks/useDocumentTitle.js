import { useEffect } from 'react';

export const APP_TITLE = 'PollWave — Community Polls';

/**
 * Sets the browser tab title for the current page, e.g. "Dashboard · PollWave".
 * Pass a falsy title to fall back to the default app title.
 */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · PollWave` : APP_TITLE;
  }, [title]);
}
