#!/usr/bin/env python3
"""Validate local links, HTML structure, and the shared site footer."""

from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass, field
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from textwrap import indent
from unicodedata import normalize
from urllib.parse import quote, unquote, urlparse
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parent.parent
SITE_ORIGIN = "https://www.happycolorpad.com"
SITEMAP_NAMESPACE = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
URL_PATH_DELIMITERS = "/!$&'()*+,;=:@"
EXTERNAL_SCHEMES = {"data", "http", "https", "mailto", "tel"}
HOME = ROOT / "index.html"
NOT_FOUND = ROOT / "404.html"
FOOTER_TEMPLATE = ROOT / "templates/site-footer.html.in"
FOOTER_START = "  <!-- Begin generated site footer -->\n"
FOOTER_END = "  <!-- End generated site footer -->\n"
WHATS_NEW = ROOT / "whats-new/index.html"
SUPPORT = ROOT / "support/index.html"
GUIDES = ROOT / "guides"
GUIDE_INDEX = GUIDES / "index.html"
IMPORT_GUIDE = GUIDES / "color-your-own-coloring-pages-on-ipad/index.html"
FOCUS_GUIDE = GUIDES / "make-the-main-subject-stand-out/index.html"
ASTRONAUT_GUIDE = GUIDES / "make-a-cat-astronaut-coloring-page/index.html"
PLANT_GUIDE = GUIDES / "color-a-potted-plant/index.html"
BRIDGE_GUIDE = GUIDES / "turn-a-landmark-photo-into-a-coloring-page/index.html"
ORNAMENT_GUIDE = GUIDES / "make-a-christmas-ornament-coloring-page/index.html"
RIBBON_GUIDE = GUIDES / "shade-a-ribbon-with-one-color/index.html"
GUIDE_IMAGES = GUIDES / "images"
BUNNY_PRACTICE_PNG = GUIDE_IMAGES / "bunny-coloring-page.png"
ASTRONAUT_PRACTICE_PNG = GUIDE_IMAGES / "cat-astronaut-coloring-page.png"
PLANT_PRACTICE_PNG = GUIDE_IMAGES / "potted-plant-coloring-page.png"
BRIDGE_PRACTICE_PNG = GUIDE_IMAGES / "stone-bridge-coloring-page.png"
ORNAMENT_PRACTICE_PNG = GUIDE_IMAGES / "christmas-ornament-coloring-page.png"
RIBBON_PRACTICE_PNG = GUIDE_IMAGES / "ribbon-coloring-page.png"
SKY_COMPARISON_IMAGES = ("bunny-medium-sky.webp", "bunny-light-sky.webp")
REQUIRED_GUIDE_IMAGES = {
    IMPORT_GUIDE: {
        None: ("bunny-coloring-page.webp", "ipad-bunny-canvas.webp"),
        "import-and-color": (
            "ipad-photos-picker.webp",
            "ipad-bunny-import.webp",
            "ipad-bunny-saved.webp",
        ),
    },
    FOCUS_GUIDE: {
        "compare": SKY_COMPARISON_IMAGES,
        "check-values": SKY_COMPARISON_IMAGES,
        None: ("ipad-bunny-light-sky.webp",),
    },
    ASTRONAUT_GUIDE: {
        "cat-astronaut-hero": ("cat-astronaut-reference.webp", ASTRONAUT_PRACTICE_PNG.name, "ipad-cat-astronaut-colored.webp"),
        "import-and-color": ("ipad-cat-astronaut-import.webp", "ipad-cat-astronaut-colored.webp"),
    },
    PLANT_GUIDE: {
        "plant-hero": (PLANT_PRACTICE_PNG.name, "potted-plant-colored.webp"),
        "compare-leaf": ("potted-plant-crayon-leaf.webp", "potted-plant-watercolor-leaf.webp"),
        "pattern-the-pot": ("potted-plant-pot-body.webp", "potted-plant-pot-rim.webp"),
    },
    BRIDGE_GUIDE: {
        "bridge-hero": ("stone-bridge-photo.webp", BRIDGE_PRACTICE_PNG.name, "stone-bridge-colored.webp"),
        "import-the-line-art": ("ipad-stone-bridge-import.webp",),
        "tap-to-fill": ("ipad-stone-bridge-fill.webp",),
    },
    ORNAMENT_GUIDE: {
        "ornament-hero": (ORNAMENT_PRACTICE_PNG.name, "christmas-ornament-colored.webp"),
        "simplify-the-pattern": ("christmas-ornament-with-small-details.webp", ORNAMENT_PRACTICE_PNG.name),
        "import-and-color": ("ipad-christmas-ornament-import.webp",),
        "tap-to-fill": ("ipad-christmas-ornament-fill.webp",),
    },
    RIBBON_GUIDE: {
        "ribbon-hero": ("ribbon-flat.webp", "ribbon-depth.webp"),
        "try-on-ipad": ("ipad-ribbon-import.webp", "ipad-ribbon-depth.webp"),
    },
}
REQUIRED_GUIDE_DOWNLOADS = {
    IMPORT_GUIDE: {None: BUNNY_PRACTICE_PNG},
    FOCUS_GUIDE: {None: BUNNY_PRACTICE_PNG},
    ASTRONAUT_GUIDE: {"cat-astronaut-hero": ASTRONAUT_PRACTICE_PNG, "try-your-own": ASTRONAUT_PRACTICE_PNG},
    PLANT_GUIDE: {"plant-hero": PLANT_PRACTICE_PNG, "try-your-own": PLANT_PRACTICE_PNG},
    BRIDGE_GUIDE: {"bridge-hero": BRIDGE_PRACTICE_PNG},
    ORNAMENT_GUIDE: {"ornament-hero": ORNAMENT_PRACTICE_PNG},
    RIBBON_GUIDE: {"ribbon-hero": RIBBON_PRACTICE_PNG},
}
REQUIRED_GUIDE_LINKS = {
    (HOME, "coloring-guides"): (GUIDE_INDEX, IMPORT_GUIDE, ASTRONAUT_GUIDE),
    (HOME, "import-your-own-pictures"): (IMPORT_GUIDE,),
    (HOME, "links"): (GUIDE_INDEX,),
    (SUPPORT, "import-a-coloring-page"): (IMPORT_GUIDE,),
    (GUIDE_INDEX, None): (HOME, SUPPORT, ORNAMENT_GUIDE),
    (IMPORT_GUIDE, None): (GUIDE_INDEX, BRIDGE_GUIDE, HOME, SUPPORT),
    (IMPORT_GUIDE, "guide-footer"): (FOCUS_GUIDE,),
    (FOCUS_GUIDE, None): (GUIDE_INDEX, IMPORT_GUIDE, HOME, SUPPORT),
    (ASTRONAUT_GUIDE, None): (GUIDE_INDEX, HOME, SUPPORT),
    (ASTRONAUT_GUIDE, "guide-footer"): (IMPORT_GUIDE,),
    (PLANT_GUIDE, None): (GUIDE_INDEX, IMPORT_GUIDE, HOME, SUPPORT),
    (BRIDGE_GUIDE, None): (GUIDE_INDEX, HOME, SUPPORT),
    (BRIDGE_GUIDE, "guide-footer"): (IMPORT_GUIDE,),
    (ORNAMENT_GUIDE, None): (GUIDE_INDEX, HOME, SUPPORT),
    (ORNAMENT_GUIDE, "guide-footer"): (IMPORT_GUIDE,),
    (RIBBON_GUIDE, None): (GUIDE_INDEX, IMPORT_GUIDE, FOCUS_GUIDE, HOME, SUPPORT),
}
REQUIRED_GUIDE_APP_STORE_LINKS = {
    IMPORT_GUIDE: "guide-footer",
    FOCUS_GUIDE: "try-it-in-colorpad",
    ASTRONAUT_GUIDE: "guide-footer",
    PLANT_GUIDE: "guide-footer",
    BRIDGE_GUIDE: "guide-footer",
    ORNAMENT_GUIDE: "guide-footer",
    RIBBON_GUIDE: "try-on-ipad",
}
CONTENT_CONTAINERS = {"article", "aside", "footer", "header", "main", "nav", "section"}
RELEASE_HEADING = re.compile(r"Version ([0-9]+)\.([0-9]+)\.([0-9]+)")


def srcset_urls(value: str) -> Iterator[str]:
    """Read URLs and skip optional width or density descriptors."""
    separators = " \t\n\f\r,"
    remaining = value.lstrip(separators)
    while remaining:
        tokens = re.split(r"[ \t\n\f\r]+", remaining, maxsplit=1)
        url = tokens[0]
        # A comma inside the URL is part of the URL. A trailing comma ends the candidate.
        yield url.rstrip(",")
        remaining = tokens[1] if len(tokens) == 2 else ""
        if not url.endswith(","):
            remaining = remaining.partition(",")[2]
        remaining = remaining.lstrip(separators)


class PageParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.references: list[str] = []
        self.ids: Counter[str] = Counter()
        self.h1_count = 0
        self.in_title = False
        self.title_parts: list[str] = []
        self.has_viewport = False
        self.language: str | None = None
        self.canonical_urls: list[str | None] = []
        self.blocks_indexing = False
        self.meta_description: str | None = None
        self.links_outside_site_footer: list[str] = []
        self.download_links: list[str] = []
        self.download_links_by_container: dict[str, list[str]] = {}
        self.links_by_container: dict[str, list[str]] = {}
        self.containers: list[tuple[str, str | None]] = []
        self.site_footer_ids: list[str | None] = []
        self.images: list[tuple[str | None, str | None]] = []
        self.image_sources_by_container: dict[str, list[str]] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        element_id = attributes.get("id")
        if element_id:
            self.ids[element_id] += 1
        if tag == "footer" and not self.containers:
            self.site_footer_ids.append(element_id)
        if tag in CONTENT_CONTAINERS:
            self.containers.append((tag, element_id))

        if tag == "html":
            self.language = attributes.get("lang")
        elif tag == "title":
            self.in_title = True
        elif tag == "h1":
            self.h1_count += 1
        elif tag == "meta":
            name = (attributes.get("name") or "").strip().lower()
            if name == "viewport":
                self.has_viewport = True
            elif name == "description":
                self.meta_description = attributes.get("content")
            elif name in {"robots", "googlebot"}:
                directives = re.split(r"[\s,]+", (attributes.get("content") or "").lower())
                if {"noindex", "none"}.intersection(directives):
                    self.blocks_indexing = True

        if tag == "link":
            relationships = set((attributes.get("rel") or "").lower().split())
            if "canonical" in relationships:
                self.canonical_urls.append(attributes.get("href"))
        elif tag == "a" and attributes.get("href"):
            href = attributes["href"]
            is_download = "download" in attributes
            if ("footer", "links") not in self.containers:
                self.links_outside_site_footer.append(href)
            if is_download:
                self.download_links.append(href)
            for _, container_id in self.containers:
                if container_id:
                    self.links_by_container.setdefault(container_id, []).append(href)
                    if is_download:
                        self.download_links_by_container.setdefault(container_id, []).append(href)
        elif tag == "img":
            src = attributes.get("src")
            self.images.append((src, attributes.get("alt")))
            if src:
                for _, container_id in self.containers:
                    if container_id:
                        self.image_sources_by_container.setdefault(container_id, []).append(src)

        for attribute in ("href", "src"):
            value = attributes.get(attribute)
            if value:
                self.references.append(value)

        if tag in {"img", "source"} and (srcset := attributes.get("srcset")):
            self.references.extend(srcset_urls(srcset))

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self.in_title = False
        if self.containers and self.containers[-1][0] == tag:
            self.containers.pop()

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_parts.append(data)


@dataclass
class ReleaseEntry:
    anchor: str
    headings: list[str] = field(default_factory=list)
    permalinks: list[str] = field(default_factory=list)
    dates: list[tuple[str, str]] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


class ReleasePageParser(PageParser):
    def __init__(self) -> None:
        super().__init__()
        self.entries: list[ReleaseEntry] = []
        self.entry: ReleaseEntry | None = None
        self.text_tag: str | None = None
        self.text_parts: list[str] = []
        self.date_attribute = ""
        self.in_notes = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        super().handle_starttag(tag, attrs)
        attributes = dict(attrs)
        if tag == "article" and "release-entry" in (attributes.get("class") or "").split():
            self.entry = ReleaseEntry(attributes.get("id") or "")
            self.entries.append(self.entry)
        if self.entry is None:
            return
        if tag in {"h2", "time"} or (tag == "li" and self.in_notes):
            self.text_tag = tag
            self.text_parts.clear()
        if tag == "time":
            self.date_attribute = attributes.get("datetime") or ""
        elif tag == "a" and self.text_tag == "h2":
            self.entry.permalinks.append(attributes.get("href") or "")
        elif tag == "ul":
            self.in_notes = True

    def handle_endtag(self, tag: str) -> None:
        super().handle_endtag(tag)
        if self.entry is None:
            return
        if tag == self.text_tag:
            value = " ".join("".join(self.text_parts).split())
            if tag == "h2":
                self.entry.headings.append(value)
            elif tag == "time":
                self.entry.dates.append((self.date_attribute, value))
            elif tag == "li":
                self.entry.notes.append(value)
            self.text_tag = None
        if tag == "ul":
            self.in_notes = False
        elif tag == "article":
            self.entry = None
            self.text_tag = None
            self.in_notes = False

    def handle_data(self, data: str) -> None:
        super().handle_data(data)
        if self.text_tag is not None:
            self.text_parts.append(data)


def local_target(source: Path, reference: str) -> tuple[Path, str] | None:
    parsed = urlparse(reference)
    if parsed.scheme in EXTERNAL_SCHEMES or reference.startswith("//"):
        return None

    raw_path = unquote(parsed.path)
    if not raw_path:
        target = source
    elif raw_path.startswith("/"):
        target = ROOT / raw_path.lstrip("/")
    else:
        target = source.parent / raw_path

    if raw_path.endswith("/") or target.is_dir():
        target /= "index.html"
    return target.resolve(), unquote(parsed.fragment)


def parse_page(path: Path, html: str) -> PageParser:
    parser = ReleasePageParser() if path == WHATS_NEW else PageParser()
    parser.feed(html)
    return parser


def render_site_footer(page: Path, html: str, template: str, errors: list[str]) -> str:
    before, _, remainder = html.partition(FOOTER_START)
    _, end, after = remainder.partition(FOOTER_END)
    if (
        html.count(FOOTER_START) != 1
        or html.count(FOOTER_END) != 1
        or not end
        or not after.lstrip().startswith("</body>")
    ):
        errors.append(f"{page.relative_to(ROOT)}: expected one generated site footer block before </body>")
        return html

    root_prefix = "../" * len(page.relative_to(ROOT).parent.parts)
    footer = indent(template.replace("{root}", root_prefix), "  ")
    return f"{before}{FOOTER_START}{footer}\n{FOOTER_END}{after}"


def public_url(page: Path) -> str:
    path = page.relative_to(ROOT).as_posix()
    if page.name == "index.html":
        path = path.removesuffix("index.html")
    encoded_path = quote(normalize("NFC", path), safe=URL_PATH_DELIMITERS)
    return f"{SITE_ORIGIN}/{encoded_path}"


def validate_sitemap(parsed_pages: dict[Path, PageParser], errors: list[str]) -> None:
    path = ROOT / "sitemap.xml"
    try:
        sitemap = ElementTree.parse(path).getroot()
    except (OSError, ElementTree.ParseError) as error:
        errors.append(f"{path}: {error}")
        return

    if sitemap.tag != f"{SITEMAP_NAMESPACE}urlset":
        errors.append(f"{path}: expected a sitemap urlset")
        return

    sitemap_urls = Counter(
        loc.text or "" for loc in sitemap.findall(f"{SITEMAP_NAMESPACE}url/{SITEMAP_NAMESPACE}loc")
    )
    canonical_urls = set()
    noindex_urls = set()
    for page, parser in parsed_pages.items():
        url = public_url(page)
        if parser.blocks_indexing:
            noindex_urls.add(url)
        elif parser.canonical_urls != [url]:
            errors.append(f"{page.relative_to(ROOT)}: expected one canonical URL matching {url}")
        else:
            canonical_urls.add(url)
    for url in sorted(canonical_urls):
        if sitemap_urls[url] != 1:
            errors.append(f"{path}: expected one entry for {url}")
    for url in sorted(sitemap_urls.keys() - canonical_urls):
        if url in noindex_urls:
            errors.append(f"{path}: exclude noindex URL {url}")
        else:
            errors.append(f"{path}: unexpected URL {url!r}")


def validate_guides(parsed_pages: dict[Path, PageParser], errors: list[str]) -> None:
    titles: set[str] = set()
    descriptions: set[str] = set()
    for page, parser in parsed_pages.items():
        if GUIDES not in page.parents:
            continue
        label = page.relative_to(ROOT)
        title = " ".join("".join(parser.title_parts).split()).casefold()
        description = " ".join((parser.meta_description or "").split()).casefold()
        if title in titles:
            errors.append(f"{label}: guide title must be unique")
        if not description or description in descriptions:
            errors.append(f"{label}: guide meta description must be nonempty and unique")
        titles.add(title)
        descriptions.add(description)

        # The guide illustrations are part of the instructions.
        for src, alt in parser.images:
            if not alt or not alt.strip():
                errors.append(f"{label}: image {src!r} needs descriptive alt text")

        for container, filenames in REQUIRED_GUIDE_IMAGES.get(page, {}).items():
            sources = (
                parser.image_sources_by_container.get(container, [])
                if container
                else [src for src, _ in parser.images if src]
            )
            image_targets = {
                resolved[0]
                for src in sources
                if (resolved := local_target(page, src))
            }
            location = f"{label}#{container}" if container else str(label)
            for filename in filenames:
                if GUIDE_IMAGES / filename not in image_targets:
                    errors.append(f"{location}: missing required image {filename}")

        for container, required_download in REQUIRED_GUIDE_DOWNLOADS.get(page, {}).items():
            links = (
                parser.download_links_by_container.get(container, [])
                if container
                else parser.download_links
            )
            download_targets = {
                resolved[0] for href in links if (resolved := local_target(page, href))
            }
            if required_download not in download_targets:
                location = f"{label}#{container}" if container else str(label)
                errors.append(f"{location}: missing download link for {required_download.name}")

        app_store_container = REQUIRED_GUIDE_APP_STORE_LINKS.get(page)
        if app_store_container:
            urls = map(urlparse, parser.links_by_container.get(app_store_container, []))
            if not any(
                url.scheme == "https"
                and url.netloc == "apps.apple.com"
                and url.path.rstrip("/").endswith("/id6768400422")
                for url in urls
            ):
                errors.append(f"{label}#{app_store_container}: missing Happy ColorPad App Store link")

    guide_pages = tuple(
        page for page, parser in parsed_pages.items()
        if GUIDES in page.parents and page != GUIDE_INDEX and not parser.blocks_indexing
    )
    for (source, container), targets in REQUIRED_GUIDE_LINKS.items():
        if source == GUIDE_INDEX:
            targets += guide_pages
        parser = parsed_pages.get(source)
        label = source.relative_to(ROOT)
        if parser is None:
            errors.append(f"{label}: missing page with required guide links")
            continue
        links = parser.links_by_container.get(container, []) if container else parser.links_outside_site_footer
        destinations = {
            resolved[0] for link in links if (resolved := local_target(source, link))
        }
        location = f"{label}#{container}" if container else str(label)
        for target in targets:
            if target not in destinations:
                errors.append(f"{location}: missing link to {target.relative_to(ROOT)}")


def validate_releases(
    parsed_pages: dict[Path, PageParser],
    errors: list[str],
    expected_version: str | None,
) -> None:
    label = WHATS_NEW.relative_to(ROOT)
    parser = parsed_pages.get(WHATS_NEW)
    if not isinstance(parser, ReleasePageParser) or not parser.entries:
        errors.append(f"{label}: expected at least one release entry")
        return

    home = parsed_pages.get(HOME)
    footer_links = home.links_by_container.get("links", []) if home else []
    if (WHATS_NEW, "") not in {local_target(HOME, href) for href in footer_links}:
        errors.append(f"index.html#links: missing link to {label}")

    versions = []
    release_order = []
    for entry in parser.entries:
        location = f"{label}#{entry.anchor}" if entry.anchor else str(label)
        heading = RELEASE_HEADING.fullmatch(entry.headings[0]) if len(entry.headings) == 1 else None
        if heading is None:
            errors.append(f"{location}: expected one Version X.Y.Z heading")
            continue
        version_parts = heading.groups()
        version = ".".join(version_parts)
        versions.append(version)
        anchor = "v" + "-".join(version_parts)
        if entry.anchor != anchor or entry.permalinks != [f"#{anchor}"]:
            errors.append(f"{location}: expected anchor and heading permalink #{anchor}")
        if parser.ids[anchor] > 1:
            errors.append(f"{location}: duplicate release anchor #{anchor}")
        if not entry.notes or not all(entry.notes):
            errors.append(f"{location}: expected a list of nonempty release notes")
        if len(entry.dates) != 1:
            errors.append(f"{location}: expected one release date")
            continue
        date_value, display_date = entry.dates[0]
        try:
            published = date.fromisoformat(date_value)
        except ValueError:
            errors.append(f"{location}: invalid release date {date_value!r}")
            continue
        if date_value != published.isoformat() or display_date != f"{published:%B} {published.day}, {published.year}":
            errors.append(f"{location}: release date must use YYYY-MM-DD and display Month D, YYYY")
        release_order.append((published, tuple(map(int, version_parts))))

    if len(versions) != len(set(versions)):
        errors.append(f"{label}: duplicate release version")
    if release_order != sorted(release_order, reverse=True):
        errors.append(f"{label}: list releases newest first")
    if expected_version is not None and versions[:1] != [expected_version]:
        errors.append(f"{label}: expected latest release {expected_version}")


def main() -> int:
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument(
        "--expected-release-version",
        help="Check that the first What’s New entry matches the release being shipped (X.Y.Z).",
    )
    arguments.add_argument(
        "--sync-footers",
        action="store_true",
        help=f"Regenerate the site footer blocks from {FOOTER_TEMPLATE.relative_to(ROOT)}.",
    )
    options = arguments.parse_args()
    try:
        footer_template = FOOTER_TEMPLATE.read_text(encoding="utf-8").strip()
    except OSError as error:
        arguments.exit(1, f"Could not read the site footer template: {error}\n")

    pages = sorted(
        path
        for path in ROOT.rglob("*.html")
        if not {".git", "node_modules", "_site"}.intersection(path.relative_to(ROOT).parts)
    )
    errors: list[str] = []
    parsed_pages: dict[Path, PageParser] = {}
    updated_pages: dict[Path, str] = {}
    for page in pages:
        html = page.read_text(encoding="utf-8")
        if page != NOT_FOUND:
            rendered = render_site_footer(page, html, footer_template, errors)
            if rendered != html:
                if options.sync_footers:
                    updated_pages[page] = html = rendered
                else:
                    errors.append(
                        f"{page.relative_to(ROOT)}: site footer differs from the template. "
                        "Run python3 scripts/check_links.py --sync-footers."
                    )
        parsed_pages[page.resolve()] = parse_page(page, html)

    for page, parser in parsed_pages.items():
        label = page.relative_to(ROOT)
        if not parser.language:
            errors.append(f"{label}: missing html lang attribute")
        if not "".join(parser.title_parts).strip():
            errors.append(f"{label}: missing title")
        if not parser.has_viewport:
            errors.append(f"{label}: missing viewport meta tag")
        if parser.h1_count != 1:
            errors.append(f"{label}: expected one h1, found {parser.h1_count}")
        if page != NOT_FOUND and (parser.site_footer_ids != ["links"] or parser.ids["links"] != 1):
            errors.append(f"{label}: expected exactly one site-level footer with id=\"links\"")

        for reference in parser.references:
            resolved = local_target(page, reference)
            if resolved is None:
                continue
            target, fragment = resolved
            if not target.is_relative_to(ROOT) or not target.is_file():
                errors.append(f"{label}: {reference!r} points to missing {target}")
                continue
            if fragment and target.suffix.lower() == ".html":
                target_parser = parsed_pages.get(target)
                if target_parser is None or fragment not in target_parser.ids:
                    errors.append(f"{label}: {reference!r} points to missing fragment")

    validate_guides(parsed_pages, errors)
    validate_releases(parsed_pages, errors, options.expected_release_version)
    validate_sitemap(parsed_pages, errors)

    if errors:
        print("Site validation failed:")
        for error in errors:
            print(f"- {error}")
        return 1

    for page, html in updated_pages.items():
        page.write_text(html, encoding="utf-8")
    if updated_pages:
        print(f"Synced site footers in {len(updated_pages)} HTML pages.")

    print(f"Validated {len(pages)} HTML pages: links, structure, site footers, guides, release notes, and sitemap are OK.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
