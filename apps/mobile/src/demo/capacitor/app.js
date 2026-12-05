// Stand-in for "@capacitor/app" in the demo build. The app listens for "went to the
// background" to lock the vault; inside a web page the pretend phone never leaves the app.

export const App = {
  /** @param {string} _event @param {(state: any) => void} _listener */
  async addListener(_event, _listener) {
    return { remove: async () => {} };
  }
};
