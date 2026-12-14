# Development progress

**Phase 6 complete.** Appearance Studio 1.0.1 has installable Chromium and Firefox packages and a complete source archive. The packaged extension works locally without a development server. Firefox supports temporary installation with the unsigned package.

## Completed

- MV3 foundation with optional per-site grants, a separate global grant, profile matching, exclusions, precedence, and reversible styling for normal and single-page navigation.
- Shared appearance model with 44 bundled themes, 15 finishes, 24 bundled wallpapers, five raster glass textures, local fonts, separate background effects, and up to 24 local images per slideshow.
- Dashboard, toolbar popup, theme gallery, profile and appearance editors, independent layouts, permissions, backup and restore. Site, dashboard, and popup appearances can operate independently or follow a shared preset.
- Conservative website rendering, dedicated DuckDuckGo and ChatGPT adapters, visual element picking, temporary website previews, and a resource-free CSS editor.
- Wallpaper glass is opt-in. Studio gives settings and section headings their own themed reading surfaces over wallpaper.
- Device scheme switching, multiple daily times, temporary overrides, local palette extraction, and versioned profiles, presets and backups with associated assets.

## Architecture and reuse

Settings use local extension storage. Images and fonts use content-addressed IndexedDB records. The site bridge owns its styles, overlays and timers so disabling a profile or revoking its grant restores the page. The custom CSS parser admits a reviewed resource-free subset. The background worker or event page schedules website updates with browser alarms.

Work & Away revision `e33fc67c9bfb2a460c866b3ac4750bd362246239` supplied the bundled theme and palette definitions, wallpaper and glass images, fonts, and patterns for materials, image preparation and daily scheduling. Stylus revision `b0c6bc57f84d4a7c1b5bd1245775bbecbbe0ed35` was used as a matching and style-management reference. [NOTICE.md](NOTICE.md) records the GPL and font attribution.

## Verification

| Check | Result |
| --- | --- |
| Node.js 24.22.3 | 32 unit tests passed. Syntax checks and both MV3 builds passed. |
| Chrome for Testing 143.0.7499.4 on Linux | 21 tests passed, covering both installation paths, the toolbar popup, theme switching, and process restart. |
| Firefox ESR 128.14.0 on Linux | 18 tests passed with the temporary ZIP add-on, including the independent popup document. |
| Additional Chromium renderer fixture | 249 assertions passed across all 44 themes and 15 glass finishes, including wallpaper decoding, background click-through and reduced motion. |

Both browser suites checked optional grants and revocation, website CSS application and removal, SPA navigation, element picking and overrides, editor previews, denied resource loads, local assets and slideshow navigation, theme search, transfer validation, daily alarm creation, temporary override expiry, and full reset. Regressions covered the DuckDuckGo cards, ChatGPT sidebar and composer, and protected Studio settings over wallpaper. DuckDuckGo's published desktop markup was also checked offline in Chromium. Signed-in ChatGPT coverage used representative local fixtures.

## Known limits and manual verification

- Live authenticated ChatGPT, vendor-specific behavior in Vivaldi, Brave and Edge, and KDE Plasma have not been tested directly. The local fixture does not verify every ChatGPT layout, menu, or file upload behavior.
- Firefox’s unsigned build installs temporarily. A permanent release installation needs Mozilla signing.
- Browser-protected pages, closed shadow roots, and nested frames are outside the standard top-frame styling model. Browser policies can prevent a page from displaying certain fonts or image assets.
- Extension surfaces and the main website background use separate glass texture filters. Ordinary website controls can use reduced CSS materials to preserve their own layout and interactive layers.
- If ChatGPT changes a landmark, update `extension/site/adapters/chatgpt.js` and the corresponding fixture before adjusting the shared engine.

The source archive includes the automated browser suite. See [README.md](README.md) for installation and reproducible build commands.
