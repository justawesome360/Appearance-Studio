const sidebar = ':is(#stage-slideover-sidebar, #stage-sidebar, #stage-sidebar-tiny-bar, [data-testid="sidebar"])';
const history = `nav:is(#history, [aria-label="Chat history"]):not(${sidebar} *)`;
const composerSurface = ':is(#composer-background, [data-testid="composer-background"])';
const composerForm = ':is(form[data-type="unified-composer"], form:has(#prompt-textarea))';
const composerBackdrop = ':is(#thread-bottom, #thread-bottom-container, [data-thread-composer-backdrop])';

export const chatGPTSurfaces = Object.freeze({
  conversation: '#thread, main[role="main"], main',
  sidebar: `${sidebar}, ${history}`,
  nav: '#page-header, [data-testid="conversation-header"], header[aria-label="Page header"]',
  user: '[data-message-author-role="user"] .user-message-bubble-color, [data-message-author-role="user"] .whitespace-pre-wrap',
  assistant: '[data-message-author-role="assistant"]',
  composer: `${composerSurface}, ${composerForm}:not(:has(${composerSurface}))`,
  button: 'main [data-testid="send-button"], main [data-testid="stop-button"], #page-header button',
  menu: '[role="menu"], [role="listbox"]',
  dialog: '[role="dialog"], dialog[open]',
  input: ':is([role="dialog"], [role="menu"]) :is(input:not([type="hidden"], [type="file"]), textarea)',
  code: '[data-message-author-role="assistant"] pre',
  tooltip: '[role="tooltip"]',
});

export function isChatGPT(url) {
  return url.hostname === 'chatgpt.com' || url.hostname === 'www.chatgpt.com';
}

// ChatGPT uses these CSS variables for its native utility classes. Override the
// palette here so descendants retain their native states and interaction rules.
export function chatGPTStyles(hasWallpaper, customConversation) {
  const { nav, composer, menu, dialog } = chatGPTSurfaces;
  return `
  html{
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
  }
  :is(${sidebar}, ${history}){
    --sidebar-surface-primary:var(--as-surface-fill,var(--as-sidebar))!important;
    --main-surface-primary:var(--as-surface-fill,var(--as-sidebar))!important;
    --text-primary:var(--as-surface-ink,var(--as-sidebar-ink))!important;
    --color-text:var(--as-surface-ink,var(--as-sidebar-ink))!important;
  }
  ${sidebar} :where(div.bg-token-sidebar-surface-primary, div.bg-token-main-surface-primary){
    background-color:transparent!important;
  }
  :is(${nav}, ${composer}, ${menu}, ${dialog}){
    --main-surface-primary:var(--as-surface-fill,var(--as-panel))!important;
    --bg-primary:var(--as-surface-fill,var(--as-panel))!important;
    --bg-elevated-primary:var(--as-surface-fill,var(--as-panel))!important;
    --color-surface-elevated:var(--as-surface-fill,var(--as-panel))!important;
    --color-surface-elevated-secondary:var(--as-surface-fill,var(--as-panel))!important;
    --composer-background-color:var(--as-surface-fill,var(--as-panel))!important;
    --text-primary:var(--as-surface-ink,var(--as-panel-ink))!important;
    --color-text:var(--as-surface-ink,var(--as-panel-ink))!important;
  }
  :is(${composer}) #prompt-textarea{background-color:transparent!important;color:inherit!important}
  ${hasWallpaper ? `
    ${customConversation ? '' : ':is(#thread, main){background-color:transparent!important;background-image:none!important}'}
    ${composerBackdrop}:not(form, ${composerSurface}),
    ${composerBackdrop}:not(form, ${composerSurface})::before,
    ${composerBackdrop}:not(form, ${composerSurface})::after{
      background-color:transparent!important;background-image:none!important;
    }
  ` : ''}
  `;
}
