// Chromium exposes Promise-based MV3 APIs. Firefox also provides browser.*.
export const api = globalThis.browser ?? globalThis.chrome;
