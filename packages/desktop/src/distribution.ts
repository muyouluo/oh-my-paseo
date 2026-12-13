import { app } from "electron";

// Packaged productName is supplied by electron-builder before main.ts sets the display name.
// Cache the identity so a test window title can't enable upstream update or replacement paths.
export const OH_MY_PASEO_PRODUCT = "Oh My Paseo";
export const isOhMyPaseoDesktop = app.isPackaged && app.getName?.() === OH_MY_PASEO_PRODUCT;
