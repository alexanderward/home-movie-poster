import { create } from 'zustand';
import type { DisplayState } from './contracts.generated';

const DISPLAY_TIMEOUT_MS = 5000;

/** `/display?preview=slideshow` shows the idle slideshow even while a movie night or playback would win. */
export const isSlideshowPreview = () => new URLSearchParams(window.location.search).get('preview') === 'slideshow';

interface DisplayStore {
  state: DisplayState | null;
  /** When `state` arrived, on this client's clock. */
  receivedAt: number;
  offline: boolean;
  connect: () => () => void;
}

export const useDisplayStore = create<DisplayStore>((set) => ({
  state: null,
  receivedAt: 0,
  offline: false,
  connect: () => {
    let request: XMLHttpRequest;
    let timer: number | undefined;
    const poll = () => {
      const preview = isSlideshowPreview();
      request = new XMLHttpRequest();
      request.open('GET', preview ? '/api/display?preview=slideshow' : '/api/display');
      request.setRequestHeader('Accept', 'application/json');
      request.setRequestHeader('Cache-Control', 'no-cache');
      request.responseType = 'json';
      // XHR timeouts and aborts also work on TV browsers without AbortController.
      request.timeout = DISPLAY_TIMEOUT_MS;
      request.onloadend = () => {
        const state = request.response as DisplayState | null;
        if (request.status === 200 && state) {
          set({ state, receivedAt: Date.now(), offline: false });
        } else {
          set({ offline: true });
        }
        timer = window.setTimeout(poll, isSlideshowPreview() ? 3000 : 1000);
      };
      request.send();
    };
    poll();
    return () => {
      window.clearTimeout(timer);
      request.onloadend = null;
      request.abort();
    };
  },
}));
