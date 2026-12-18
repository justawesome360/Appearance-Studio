# Appearance Studio
A chromium extension that lets you customize the appearence of websites. Want a nice wallpaper background instead of a boring yucky white/black solid color? You can add it!

You can also customize the panels and widgets found on websites, allowing you to change their colors, make them transparent, or add frutiger aero style glass effects! (Yes I was born before 2005 btw I'm not a larper)

<img width="3765" height="1688" alt="image" src="https://github.com/user-attachments/assets/a2ceb8cc-b2e1-433b-91fe-7a902ac086e3" />

<img width="3792" height="1690" alt="image" src="https://github.com/user-attachments/assets/befc8882-46c3-4bce-b1ac-03f28f4f9969" />

<img width="3768" height="1672" alt="image" src="https://github.com/user-attachments/assets/506668df-d127-4556-8b0a-6196b5f92f76" />

# AI Assisted
Disclaimer: This software was made using the help of AI. I had AI help me make it exclusively for myself because I needed an extension that combines extensive website customization with a user friendly GUI, and nothing exists that can do that (that I found). I only uploaded it here for cloud storage and in case anyone else wants to use it. You are more than welcome to if you want to but if you don't, or you don't support vibe coding, that's fine just please understand why I made this and move along.

# Disclaimer - Very Buggy
Websites are notoriously inconsistent. Which means this extension does not work very well yet. I'm working on fixing this but it may take a while. And I can not garuntee it will ever be able to be fixed. DuckDuckGo is one of the only sites that works perfectly with it which is why its the only one up there.

## Install

Get the browser packages and full source archive from [GitHub Releases](https://github.com/justawesome360/Appearance-Studio/releases/latest).

- **Chromium, Chrome, Vivaldi, Brave, and Edge.** Open your browser’s extensions page, enable **Developer mode**, and choose **Load unpacked**.
  - For the Chromium release ZIP, extract it and select the folder that contains `manifest.json`.
  - For a fresh **Code → Download ZIP** from `main`, extract it and select the `extension/` folder inside it.
  - To update an unpacked install, replace the files in the folder you originally loaded, then click **Reload** for Appearance Studio. Keeping the same folder preserves your profiles.
- **Firefox.** Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select the Firefox ZIP or its extracted `manifest.json`. A temporary add-on lasts until Firefox restarts. Permanent installation in normal release Firefox requires a Mozilla-signed XPI. The provided Firefox package is unsigned.
- Pin **Appearance Studio** to your toolbar if you want quick access. Open the popup on a regular website to create and enable a profile. Use **Open Dashboard** for all settings.

## Customize

1. In **Website profiles**, create a profile for a domain, its subdomains, a URL or URL prefix, or all websites. Enable it when you are ready to grant the matching site access. Add exclusions for pages you want to leave alone.
2. In **Theme gallery**, select a theme to preview it. Apply it to your chosen website, dashboard, popup, or a combination of destinations. Save an editable copy to keep the bundled theme in its original state.
3. In **Appearance**, choose the destination, then configure background layers, colors, materials, borders, type, and individual surfaces. Add up to 24 local images per slideshow. Use **Save** to commit edits.
4. In **Custom CSS**, edit the selected profile’s optional stylesheet. A global profile can carry rules for all granted sites. The editor reports unsupported rules and declarations, and enforces the resource restrictions on import and injection.
5. In **Privacy & permissions**, review and revoke grants. In **Import & export**, back up local settings and associated assets. Imported site profiles are paused until you review them.

Turn on **Apply glass to the background** under **Wallpaper and backgrounds** if you want glass over the wallpaper. The default keeps wallpaper clear while cards and controls can still use glass.

On unfamiliar websites, Appearance Studio uses visible layout and native styles to find solid page backgrounds, search boxes, cards, panels, top bars, and sidebars. It can clear opaque inner wrappers across a bar or sidebar so the selected glass shows through. Automatic contrast on dark themes lightens low-contrast text on detected dark surfaces. Use the element picker for surfaces that need a manual adjustment.

In a theme preview, **Select websites…** lets you check saved profiles or enter a domain. **Apply to all websites** uses a global profile and updates enabled graphical profiles after you grant access.

In the toolbar popup, **Pause on this site** pauses styling for the current hostname, including styling from an All websites profile. Use **Resume on this site** to restore it. The global toggle controls all sites separately.

In **Appearance → Typography and density**, **Text readability** offers adjustable outlines, drop shadows, and light or dark highlighters. Highlighters support a custom color, opacity, rounded corners, glass sheen, and backdrop blur. Lower the opacity to see the wallpaper through the blur.

Choose **Dashboard** in **Appearance** to style its panels. Turn off **Synchronize Dashboard panels** in **Glass and materials** to choose a surface and set its material and borders independently. **Keep Dashboard panels opaque** is available when you want solid panels. **Copy from…** and **Copy to…** open a picker and stage the appearance for review. **Save changes** is beside the live preview.

Use **Preset switching** to follow the device color scheme, switch at multiple local times, or set a temporary override. Link the same saved preset from multiple destinations when you want its edits to appear in all of them. Scheduled website switches use browser alarms. Open extension pages use events and a timer for the next change. When the browser sleeps, the effective appearance is recalculated once the relevant page or tab resumes.

## Build and test

Prerequisites are Node.js 20+ and the `zip` command. The extension has no runtime dependencies, bundler, external service or required development server.

```sh
npm test
npm run check
npm run build
```

Build output is in `dist/`, including separate `chromium/` and `firefox/` unpacked directories and their ZIP packages. Test scripts under `tests/` include the checks documented in [PROGRESS.md](PROGRESS.md).

Run the browser suite after building. Point the test at a Chromium build that supports CDP unpacked-extension testing, such as Chrome for Testing. Firefox accepts the unsigned ZIP as a temporary add-on for the suite.

```sh
CHROMIUM_BIN=/path/to/chrome-for-testing npm run test:browser
STUDIO_BROWSER=firefox FIREFOX_BIN=/path/to/firefox GECKODRIVER_BIN=/path/to/geckodriver npm run test:browser
```

## Architecture

- `extension/core/` contains appearance normalization, bundled themes, background and material CSS, scheduling, CSS validation, local settings, IndexedDB assets, and portable file handling.
- `extension/site/` contains matching, permissions, the isolated page bridge, website rendering, and adapters. The top-frame bridge manages only its own styles and optional wallpaper elements.
- `extension/background.js` manages the site bridge lifecycle, permission and settings changes, and scheduled refreshes.
- `extension/ui/` contains the popup, dashboard, editors, gallery, and preview rendering. The dashboard and popup may share settings or use independent appearance.
- `extension/manifest.json` is the Chromium manifest. `scripts/build.mjs` derives the Firefox manifest from it and builds both packages.

Profile precedence runs from global to subdomains, exact domain, URL prefix, and exact URL. More specific patterns of the same kind apply later. For equal matches, later profiles in the user’s order win. The most specific enabled profile with an appearance supplies the theme. Matching element overrides and custom styles layer after it.

## Known limitations

- Browser-protected pages are unavailable for customization. The picker and generated appearance target the top frame. Embedded players, shadow trees, and backgrounds painted as artwork can limit automatic coverage.
- ChatGPT and Codex web selectors are maintained in a dedicated adapter. The page can change independently of the extension. See PROGRESS.md for the exact verification coverage.
- Websites can override styles through their own cascade and DOM updates. Browser policies can limit font or image display.
- Advanced CSS uses a restricted grammar. Rules requiring remote resources, CSS variables or substitutions, arbitrary font families, or nested selectors are rejected.
- Website controls retain their native layout by default. Texture blur softens the glass finish. Backdrop blur softens the content behind the glass. Surfaces that cannot safely host a separate texture layer use a simpler glass finish. Layout presets control the dashboard sections.
- Local assets are optimized to a maximum image edge of 2,560 pixels. Raster uploads, font uploads and total asset storage have size limits.

See [PRIVACY.md](PRIVACY.md), [SECURITY.md](SECURITY.md), [NOTICE.md](NOTICE.md), and [LICENSE](LICENSE).
