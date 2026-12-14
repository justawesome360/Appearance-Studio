# Privacy

Appearance Studio runs inside your browser. It has no account, backend, telemetry, ads, update feed of its own, remote themes, or sync. Installed settings and assets live in local extension storage and IndexedDB. Browser-provided extension update and sync mechanisms remain under the browser's control.

Site profiles store the host or URL patterns you enter. After you grant permission, the extension reads the current page URL in that tab to decide which profiles apply. It does not retain navigation logs, read cookies or credentials, inspect form values, or collect page text. Automatic surface detection uses markup, geometry, and computed styles locally in that tab. The element picker inspects the selected element’s tag, ID, classes and ancestry to build a selector. On ChatGPT, the adapter targets known layout landmarks and does not read messages.

The browser asks for access when you enable a site profile. A global profile can ask for access to all HTTP and HTTPS pages. The decision is explicit and grants can be revoked from **Privacy & permissions**. Applying an imported theme, profile or backup cannot grant access. Imported profiles are paused for review.

Custom CSS is parsed locally and restricted to rules and declarations that cannot name network resources. Uploaded raster images are decoded and re-encoded locally, removing source metadata. Font uploads are limited to browser-validated WOFF and WOFF2.

An exported backup is an ordinary JSON file that can include your site patterns, selectors, CSS, images and fonts. Store and share exports accordingly. Site permissions are excluded. Reset removes settings and IndexedDB assets and revokes optional host grants.
