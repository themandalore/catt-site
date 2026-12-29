# CATT site

The public site for CATT (Collateralized Alternative Timeline Trading), served at https://catt.market.

It is a static site with no build step, hosted on Cloudflare Pages from this repository (build command: none; output directory: the repository root).

- index.html: the page, its styles, the list of papers and the routes (#home, #research, #design, #doc-<id>, #explorer, #about).
- fx.js, art.js: the line drawings.
- papers/: one HTML fragment per paper, loaded as #doc-<id>.
- tools/: the Outcomes Explorer (explorer.html, its scripts, meta.json and two data files).

Papers are loaded with relative fetches, so the site must be served over http(s). To preview it locally, run `python3 -m http.server` in this folder and open http://localhost:8000.
