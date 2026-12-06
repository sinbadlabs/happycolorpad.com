# Happy ColorPad website

Static website for [www.happycolorpad.com](https://www.happycolorpad.com).

## Local preview

From the repository root, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). GitHub Pages serves `404.html` for missing URLs. You can view that page directly at `/404.html` in the Python preview.

Maintain `sitemap.xml` alongside the canonical pages. New guides belong under `guides/<slug>/` and should be linked from the guide directory and listed in the sitemap.

Run `python3 scripts/check_links.py` from the repository root. GitHub Actions runs the same check for local links and fragments, canonical URLs and the sitemap, site footers, required guide assets and links, and the What’s New page.

Edit [the site footer template](templates/site-footer.html.in) and run `python3 scripts/check_links.py --sync-footers` to update the static pages. For a new page, copy the generated footer block with both comments from an existing page and place it before `</body>`, then run the same command. Link prefixes are generated for each page’s directory depth.

The download buttons use the [official Happy ColorPad campaign link](https://apps.apple.com/app/apple-store/id6768400422?pt=128888196&ct=happycolorpad.com&mt=8) generated in App Store Connect. The home page also includes the Smart App Banner for Safari.

## Brand colors

The website uses the shared color tokens in `style.css`. See the [brand palette and usage guidelines](docs/brand-colors.md) for roles and maintenance.

## What’s New

Add the newest entry at the top of [whats-new/index.html](whats-new/index.html), using the current first entry as the template. Give each entry a self-linked version heading, a stable anchor such as `#v1-2-3`, a visible release date in a `<time>` element, and a short list of changes people can notice. Use the UTC date of Apple’s public release timestamp. For an older release, use the verified date in the US App Store version history when the timestamp is unavailable. Link to a guide or support answer when it helps the reader act. Give screenshots descriptive alt text and use them when they clarify a change.

For a release, run `python3 scripts/check_links.py --expected-release-version 1.2.3` with the version being shipped. Preview the entry at phone, iPad, and desktop widths. After GitHub Pages deploys, open What’s New from the home page footer and compare the live date, text, version link, and any linked material with the approved draft. Record the site commit and verification in the App release record. [App release workflow](https://github.com/sinbadlabs/colorpad/blob/main/docs/app-store/localizations/README.md#website-whats-new)

## Website feedback

The Support page uses Cloudflare Turnstile with the `feedback` action. It sends a multipart `POST` with `message` and `cf-turnstile-response` to `https://feedback.happycolorpad.com/`. The Worker is deployed separately and must allow the `https://www.happycolorpad.com` origin. The form expects `200` with `{"ok":true}` after the email service accepts the message for delivery.

After publishing the site, submit a test from the live Support page and confirm receipt in the support inbox.

## GitHub Pages and domains

1. In the new repository, go to **Settings → Pages**. Select **Deploy from a branch**, **main**, and **/ (root)**. The root `.nojekyll` serves the static files directly. [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
2. Test the project at `https://sinbadlabs.com/happycolorpad.com/` before cutover. It inherits the current Pages domain from `sinbadlabs/sinbadlabs.github.io`. Navigation and asset URLs are relative to the project, while canonical and sharing URLs use the final domain. [GitHub Pages project domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages#using-a-custom-domain-across-multiple-repositories)
3. At cutover, set the Pages **Custom domain** to `www.happycolorpad.com`. GitHub Pages adds the root `CNAME` to the publishing branch. [GitHub Pages custom domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site)
4. At the DNS provider, point the `www` CNAME directly to `sinbadlabs.github.io`. For the apex `@`, use an ALIAS/ANAME to the same hostname, or use the GitHub Pages A and AAAA records in the linked table. With both DNS names pointed to Pages and `www.happycolorpad.com` set as the custom domain, GitHub Pages redirects the apex to `www`. [GitHub Pages DNS records](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site#dns-records-for-your-custom-domain)
5. Once Pages has provisioned the certificate, select **Enforce HTTPS**. Check the apex redirect with a deep path such as `https://happycolorpad.com/guides/`, and smoke-test the `www` site before switching the old URLs or App Store Connect links.

## Old URL mapping

Apply these mappings after the new site has passed its production smoke test. Match directory paths with or without the trailing slash and include their explicit `index.html` forms where exposed. Preserve query strings and fragments where supported.

| Old path on `https://sinbadlabs.com` | New path on `https://www.happycolorpad.com` |
| --- | --- |
| `/colorpad/` | `/` |
| `/colorpad/guides/` | `/guides/` |
| `/colorpad/guides/make-a-cat-astronaut-coloring-page/` | `/guides/make-a-cat-astronaut-coloring-page/` |
| `/colorpad/guides/color-your-own-coloring-pages-on-ipad/` | `/guides/color-your-own-coloring-pages-on-ipad/` |
| `/colorpad/guides/make-the-main-subject-stand-out/` | `/guides/make-the-main-subject-stand-out/` |
| `/colorpad/support/` | `/support/` |
| `/colorpad/privacy/` and `/privacy/colorpad.html` | `/privacy/` |
| `/colorpad/terms/` and `/terms/colorpad.html` | `/terms/` |
| `/colorpad/guides/images/<filename>` | `/guides/images/<filename>` |
| `/colorpad/screenshots/<filename>` | `/screenshots/<filename>` |

Include the asset paths if the corresponding old files are removed, so existing direct links to screenshots and downloadable PNGs can still reach their files.
