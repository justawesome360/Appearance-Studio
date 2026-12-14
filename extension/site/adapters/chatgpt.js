const sidebar = ':is(#stage-slideover-sidebar, #stage-sidebar, #stage-sidebar-tiny-bar, [data-testid="sidebar"])';
const history = `nav:is(#history, [aria-label="Chat history"]):not(${sidebar} *)`;
const composerSurface = ':is(#composer-background, [data-testid="composer-background"])';
const composerForm = ':is(form[data-type="unified-composer"], form:has(#prompt-textarea))';

// The Codex web layout uses component attributes and a separate set of color tokens.
const codex = ':where(html[data-web-deployment="codex-web"], html[data-codex-window-type="browser"])';
const codexSidebar = `${codex} :is([data-app-shell-floating-left-panel], [data-sidebar-navigation-root]):not(${sidebar} *, [data-app-shell-floating-left-panel] *)`;
const codexHeader = `${codex} :is(header[data-app-shell-titlebar], [data-app-shell-inline-page-header] [data-sticky]:not(header[data-app-shell-titlebar] *))`;
const codexComposerFrame = '[data-composer-radius-variant][data-composer-layout]:not([data-composer-surface-variant="inline"])';
const codexComposer = `${codex} :is(${codexComposerFrame}, [data-composer-surface-variant="inline"] [data-composer-body])`;
const codexAssistant = `${codex} [data-markdown-text-style="assistant-message"]`;
const codexUser = `${codex} [data-user-message-bubble]`;
const modeTabs = `:is(#page-header, ${codexHeader}) :is([role="tablist"], [role="radiogroup"])`;
const codexFooter = `${codex} :is([data-thread-scroll-footer], [data-thread-footer-background])`;
const composerBackdrop = `:is(#thread-bottom, #thread-bottom-container, [data-thread-composer-backdrop]):not(form, ${composerSurface})`;

export const chatGPTSurfaces = Object.freeze({
  conversation: '#thread, main[role="main"], main',
  sidebar: `${sidebar}, ${history}, ${codexSidebar}`,
  nav: `#page-header, [data-testid="conversation-header"], header[aria-label="Page header"], ${codexHeader}`,
  user: `[data-message-author-role="user"] .user-message-bubble-color, [data-message-author-role="user"] .whitespace-pre-wrap, ${codexUser}`,
  assistant: `[data-message-author-role="assistant"], ${codexAssistant}`,
  panel: modeTabs,
  composer: `${composerSurface}, ${composerForm}:not(:has(${composerSurface}, ${codexComposerFrame}, [data-composer-body])), ${codexComposer}`,
  button: `main [data-testid="send-button"], main [data-testid="stop-button"], #page-header button, ${codexComposer} button[type="submit"]`,
  menu: '[role="menu"], [role="listbox"]',
  dialog: '[role="dialog"], dialog[open]',
  input: ':is([role="dialog"], [role="menu"]) :is(input:not([type="hidden"], [type="file"]), textarea)',
  code: `[data-message-author-role="assistant"] pre, ${codexAssistant} pre`,
  tooltip: '[role="tooltip"]',
});

export function isChatGPT(url) {
  return ['chatgpt.com', 'www.chatgpt.com', 'chat.openai.com'].includes(url.hostname.replace(/\.$/, ''));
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
  ${codex} :is(${sidebar}, [data-app-shell-floating-left-panel]) [data-sidebar-navigation-root]{
    background:transparent!important;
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
  :is(${codexSidebar}, ${codexHeader}, ${codexUser}, ${codexAssistant}, ${codexComposer}){
    --color-text-primary:var(--as-surface-ink)!important;
  }
  ${codexComposer}{
    --color-background-composer-surface:var(--as-surface-fill)!important;
    --composer-layout-surface-background:var(--as-surface-fill)!important;
    --composer-layout-surface-fill:var(--as-surface-fill)!important;
  }
  ${codex} ${codexComposerFrame} [data-composer-body]{
    background-color:transparent!important;
    -webkit-backdrop-filter:none!important;backdrop-filter:none!important;
  }
  :is(${composer}) #prompt-textarea{background-color:transparent!important;color:inherit!important}
  ${hasWallpaper ? `
    ${customConversation ? '' : ':is(#thread, main){background-color:transparent!important;background-image:none!important}'}
    ${codex} :is(#root, [data-app-shell-frame], [data-app-shell-main-pane], [data-app-shell-fade]),
    ${codex} [data-app-shell-leading-sidebar]:has([data-sidebar-navigation-root]),
    ${composerBackdrop}, ${composerBackdrop}::before, ${composerBackdrop}::after,
    ${codexFooter}, ${codexFooter}::before, ${codexFooter}::after,
    ${codex} div:has(> [data-thread-scroll-footer] [data-thread-composer-backdrop])::before{
      background-color:transparent!important;background-image:none!important;
    }
  ` : ''}
  `;
}
