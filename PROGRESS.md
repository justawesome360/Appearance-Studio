# Development progress

**Phase 6 complete.** Appearance Studio 1.0.3 has installable Chromium and Firefox packages and a complete source archive. The packaged extension works locally without a development server. Firefox supports temporary installation with the unsigned package.

## Completed

- MV3 foundation with optional per-site grants, a separate global grant, profile matching, exclusions, precedence, and reversible styling for normal and single-page navigation.
- Shared appearance model with 44 bundled themes, 15 finishes, 24 bundled wallpapers, five raster glass textures, local fonts, separate background effects, and up to 24 local images per slideshow.
- Dashboard, toolbar popup, theme gallery, profile and appearance editors, independent layouts, permissions, backup and restore. Site, dashboard, and popup appearances can operate independently or follow a shared preset.
- Website rendering with DuckDuckGo, ChatGPT, and Codex web surface rules, visual element picking, temporary website previews, and a resource-free CSS editor.
- Wallpaper glass is opt-in. Studio gives settings and section headings their own themed reading surfaces over wallpaper.
- Device scheme switching, multiple daily times, temporary overrides, local palette extraction, and versioned profiles, presets and backups with associated assets.

## Architecture and reuse

Settings use local extension storage. Images and fonts use content-addressed IndexedDB records. The site bridge owns its styles, overlays and timers so disabling a profile or revoking its grant restores the page. It replaces its previous theme and wallpaper when a new extension version reaches an open tab. The custom CSS parser admits a reviewed resource-free subset. The background worker or event page schedules website updates with browser alarms.

Work & Away revision `e33fc67c9bfb2a460c866b3ac4750bd362246239` supplied the bundled theme and palette definitions, wallpaper and glass images, fonts, and patterns for materials, image preparation and daily scheduling. Stylus revision `b0c6bc57f84d4a7c1b5bd1245775bbecbbe0ed35` was used as a matching and style-management reference. [NOTICE.md](NOTICE.md) records the GPL and font attribution.

## Verification

| Check | Result |
| --- | --- |
| Node.js 24.22.3 | 32 unit tests passed. Syntax checks and both MV3 builds passed. |
| Chrome for Testing 143.0.7499.4 on Linux | 24 tests passed, covering both installation paths, website style replacement during extension reload, theme switching, and process restart. |
| Firefox ESR 128.14.0 on Linux | 20 tests passed with the temporary ZIP add-on, including the independent popup document. |
| Additional Chromium renderer fixture | 249 assertions passed across all 44 themes and 15 glass finishes, including wallpaper decoding, background click-through and reduced motion. |

Both browser suites checked optional grants and revocation, website CSS application and removal, SPA navigation, element picking and overrides, editor previews, denied resource loads, local assets and slideshow navigation, theme search, transfer validation, daily alarm creation, temporary override expiry, and full reset. Regressions covered generic tiles, DuckDuckGo cards, ChatGPT panels, and Studio settings over wallpaper. Chromium exercised both site adapters through the installed extension on local fixtures. The upgrade from 1.0.0 was also checked on DuckDuckGo's published desktop markup offline. ChatGPT and Codex coverage used local layouts, with Codex selectors checked against the published web assets.

Both browsers verified independent texture and backdrop blur on website tiles, including tiles added after page load. The installed Chromium build was also compared with 1.0.2 on a local Codex layout using Frutiger Aero at 28 px texture blur, 9 px backdrop blur, and 0% surface opacity.

## Known limits and manual verification

- Live authenticated ChatGPT, vendor-specific behavior in Vivaldi, Brave and Edge, and KDE Plasma have not been tested directly. The local fixture does not verify every ChatGPT layout, menu, or file upload behavior.
- Refresh an open tab if it still shows custom CSS injected by version 1.0.1 or earlier. Stylesheets created by 1.0.2 carry an ownership marker so later versions can replace them on the open tab.
- Firefox’s unsigned build installs temporarily. A permanent release installation needs Mozilla signing.
- Browser-protected pages, closed shadow roots, and nested frames are outside the standard top-frame styling model. Browser policies can prevent a page from displaying certain fonts or image assets.
- Website surfaces with occupied decorative layers or incompatible layout use the basic material background. Other panels use the same separate texture filter as the Studio preview.
- If ChatGPT changes a landmark, update `extension/site/adapters/chatgpt.js` and the corresponding fixture before adjusting the shared engine.

The source archive includes the automated browser suite. See [README.md](README.md) for installation and reproducible build commands.
