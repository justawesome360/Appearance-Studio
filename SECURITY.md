# Security

## Trust boundaries

The extension uses a restrictive Manifest V3 policy, isolated website scripts, and explicit optional host grants. It executes packaged code and keeps website-facing messages separate from extension-page controls. It has no cookie, history, web request, clipboard, or native messaging permission. Granting browser host access technically makes that origin available to the extension beyond individual matching paths. The profile matcher limits where a customization is used.

Custom CSS is accepted only when the local parser recognizes a supported rule, property and value syntax without external resources. CSS escapes, imports, URLs, font declarations, unknown functions, and dynamic value substitution are rejected. Author animations, transitions, and smooth scrolling belong inside a `@media (prefers-reduced-motion: no-preference)` block. Visual rules can still hide, recolor, or rearrange page controls. Use a trusted profile, edit its rules, or pause the global switch if a page becomes difficult to use.

Raster input is restricted to PNG, JPEG and WebP with pixel and byte limits, then re-encoded. Font containers are size-limited and checked by the browser's font sanitizer. Imports validate the format, version, record shapes, CSS, asset references and content digests. Site grants and executable code cannot be carried in an export.

## Browser limits

Browser settings pages, stores and some protected sites prohibit injection. Content Security Policy and site rendering differences can restrict local fonts or images. Website frames and closed shadow roots require separate browser access and are outside the standard top-frame styling model. An open page can observe changes to its own layout and appearance, including styles attached to its document, Selected local wallpaper, texture and font bytes may appear in those styles. Only use assets you are comfortable applying to that site.

The automated security checks exercise the validation and rendering boundaries. They do not replace independent security review. A vulnerability report should include the extension version, browser and affected local behavior without private site data.
