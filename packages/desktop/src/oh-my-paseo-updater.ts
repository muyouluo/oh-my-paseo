// The portable build uses signed release assets through the product IPC adapter.
export const startAppUpdatePacing: typeof import("./features/auto-updater.js").startAppUpdatePacing =
  async () => {};
export const installAppUpdateOnQuit: typeof import("./features/auto-updater.js").installAppUpdateOnQuit =
  async () => false;
