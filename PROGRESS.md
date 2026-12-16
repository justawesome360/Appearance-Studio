# Development progress

Appearance Studio 1.4.0 has Chromium and Firefox packages and a source archive. The extension runs locally. Firefox supports temporary installation with the unsigned package.

## Completed

- MV3 foundation with optional per-site grants, a separate global grant, profile matching, exclusions, precedence, and reversible styling for normal and single-page navigation.
- Shared appearance model with 44 bundled themes, 15 finishes, 24 bundled wallpapers, five raster glass textures, local fonts, separate background effects, and up to 24 local images per slideshow.
- Dashboard, toolbar popup, theme gallery, profile and appearance editors, independent layouts, permissions, backup and restore. Site, dashboard, and popup appearances can operate independently or follow a shared preset.
- Website rendering with automatic page background and panel detection, dedicated site adapters, visual element picking, temporary website previews, and a resource-free CSS editor.
- Wallpaper glass is opt-in. The Dashboard gives settings and section headings their own themed reading surfaces over wallpaper.
- Text readability offers adjustable outlines, drop shadows, and customizable highlighters that follow wrapped text. Highlighters use text-only ranges to preserve images and native selection.
- Dashboard panel materials and borders can be styled independently. The appearance editor keeps save controls with the preview and stages copies from a dialog. The popup can pause a hostname independently of the global styling switch.
- Device scheme switching, multiple daily times, temporary overrides, local palette extraction, and versioned profiles, presets and backups with associated assets.

## Architecture and reuse

Settings use local extension storage. Images and fonts use content-addressed IndexedDB records. The site bridge owns its styles, overlays and timers so disabling a profile or revoking its grant restores the page. It replaces its previous theme and wallpaper when a new extension version reaches an open tab. The custom CSS parser admits a reviewed resource-free subset. The background worker or event page schedules website updates with browser alarms.

Work & Away revision `e33fc67c9bfb2a460c866b3ac4750bd362246239` supplied the bundled theme and palette definitions, wallpaper and glass images, fonts, and patterns for materials, image preparation and daily scheduling. Stylus revision `b0c6bc57f84d4a7c1b5bd1245775bbecbbe0ed35` was used as a matching and style-management reference. [NOTICE.md](NOTICE.md) records the GPL and font attribution.

## Verification

| Check | Result |
| --- | --- |
| Node.js 24.22.3 | 33 unit tests passed. Syntax checks and both MV3 builds passed. |
| Chrome for Testing 143.0.7499.4 on Linux | 30 tests passed, including a toolbar pause and resume on a site with a global profile. |
| Firefox 153.9.0 and ESR 128.14.0 on Linux | 25 tests passed on each version, covering native text highlights and the older CSS fallback. |
| Additional Chromium renderer fixture | 249 assertions passed across all 44 themes and 15 glass finishes, including wallpaper decoding, background click-through and reduced motion. |

Both browser suites checked optional grants and revocation, website CSS application and removal, SPA navigation, element picking and overrides, editor previews, denied resource loads, local assets and slideshow navigation, theme search, transfer validation, daily alarm creation, temporary override expiry, and full reset. Regressions covered generic tiles, DuckDuckGo cards, ChatGPT panels, and Studio settings over wallpaper. Chromium exercised both site adapters through the installed extension on local fixtures. The upgrade from 1.0.0 was also checked on DuckDuckGo's published desktop markup offline. ChatGPT and Codex coverage used local layouts, with Codex selectors checked against the published web assets.

Both browsers verified independent texture and backdrop blur on website tiles, including tiles added after page load and tiles with two native decorations. Fixtures cover the DuckDuckGo results layout, Google Translate panes, Studio panel transparency, and text outlines. The installed Chromium build was also checked against Google Translate's published markup offline.

The Chromium upgrade was tested on published markup from Google Search, Wikipedia, and Hacker News offline. The generic media app fixture covers nested opaque containers, repeated media cards, layered search controls, and automatic recovery when the page replaces its layout and removes the wallpaper node. Live YouTube was inaccessible in the test environment.

The 1.3.0 Chromium package rendered both text background colors on published Google Search and Hacker News markup offline. The tests checked line geometry, late-added text, profile cleanup, and migration of saved outlines.

The 1.4.0 Chromium package rendered rounded glass text backing on a saved Google Search home page and a local image results layout. A pixel comparison confirmed the fixture thumbnail matched with the highlighter off, solid, and glass. The save button stayed in view after scrolling at desktop and narrow widths. Browser fixtures verified glass through nested header and sidebar wrappers and text contrast against both dark and light surfaces.

## Known limits and manual verification

- Live authenticated ChatGPT, vendor-specific behavior in Vivaldi, Brave and Edge, and KDE Plasma have not been tested directly. The local fixture does not verify every ChatGPT layout, menu, or file upload behavior.
- Refresh an open tab if it still shows custom CSS injected by version 1.0.1 or earlier. Stylesheets created by 1.0.2 carry an ownership marker so later versions can replace them on the open tab.
- Firefox’s unsigned build installs temporarily. A permanent release installation needs Mozilla signing.
- Browser-protected pages, closed shadow roots, and nested frames are outside the standard top-frame styling model. Browser policies can prevent a page from displaying certain fonts or image assets.
- Website surfaces whose layout cannot safely host a separate texture layer use the basic material background.
- If ChatGPT changes a landmark, update `extension/site/adapters/chatgpt.js` and the corresponding fixture before adjusting the shared engine.

The source archive includes the automated browser suite. See [README.md](README.md) for installation and reproducible build commands.
