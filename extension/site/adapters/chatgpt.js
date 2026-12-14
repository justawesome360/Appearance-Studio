export const chatGPTSurfaces = Object.freeze({
  main: 'body',
  conversation: '#thread, main[role="main"], main',
  sidebar: '#stage-slideover-sidebar, #stage-sidebar, [data-testid="sidebar"], nav[aria-label="Chat history"]',
  nav: '#page-header, header[aria-label="Page header"]',
  user: '[data-message-author-role="user"] .user-message-bubble-color, [data-message-author-role="user"] .whitespace-pre-wrap',
  assistant: '[data-message-author-role="assistant"]',
  composer: '#composer-background, form[data-type="unified-composer"]',
  button: 'main [data-testid="send-button"], main [data-testid="stop-button"], #page-header button',
  menu: '[role="menu"]',
  dialog: '[role="dialog"], dialog[open]',
  input: '#prompt-textarea, textarea[data-id="root"]',
  code: '[data-message-author-role="assistant"] pre',
  tooltip: '[role="tooltip"]',
});

export function isChatGPT(url) {
  return url.hostname === 'chatgpt.com' || url.hostname === 'www.chatgpt.com';
}

// ChatGPT uses these CSS variables for its native utility classes. Override the
// palette here so descendants retain their native states and interaction rules.
export function chatGPTTokens(hasWallpaper) {
  return `html{
    ${hasWallpaper ? '--main-surface-primary:transparent!important;' : ''}
    --main-surface-secondary:var(--as-panel)!important;
    --main-surface-tertiary:var(--as-panel)!important;
    --sidebar-surface-primary:var(--as-sidebar)!important;
    --sidebar-surface-secondary:var(--as-panel)!important;
    --sidebar-surface-tertiary:var(--as-panel)!important;
    --text-primary:var(--as-text)!important;
    --text-secondary:var(--as-secondary)!important;
    --text-tertiary:var(--as-muted)!important;
    --link:var(--as-link)!important;
    --border-light:var(--as-border)!important;
    --border-medium:var(--as-border)!important;
    --theme-user-msg-bg:var(--as-panel)!important;
    --theme-user-msg-text:var(--as-text)!important;
  }`;
}
