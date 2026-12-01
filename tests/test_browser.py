from __future__ import annotations

import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import pytest
from playwright.sync_api import Route, expect, sync_playwright

from scripts import prepare_tizen

pytestmark = pytest.mark.browser
ROOT = Path(__file__).resolve().parents[1]
BASE = "http://127.0.0.1:4173"
POSTER = "data:image/svg+xml," + (
    "%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='900'%3E"
    "%3Crect width='600' height='900' fill='%23231e16'/%3E%3C/svg%3E"
)


@pytest.fixture(scope="module")
def preview_server():
    dist = ROOT / "apps" / "client" / "dist"
    if not dist.is_dir():
        pytest.skip("Run the client build before browser tests")

    class Handler(SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path.startswith("/static/assets/"):
                self.path = self.path.removeprefix("/static")
            elif self.path in {"/", "/display", "/admin"}:
                self.path = "/index.html"
            super().do_GET()

        def log_message(self, format, *args):
            del format, args

    server = ThreadingHTTPServer(("127.0.0.1", 4173), partial(Handler, directory=str(dist)))
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield
    server.shutdown()
    thread.join(timeout=10)


def display_state(rotation: int):
    return {
        "mode": "now_playing",
        "headline": "Now Playing",
        "title": "A Deliberately Long Feature Title for Layout Validation",
        "poster_url": POSTER,
        "event_date": None,
        "showtime": None,
        "playback_status": "playing",
        "position_seconds": 600,
        "duration_seconds": 7200,
        "observed_at": "2026-01-01T00:00:00Z",
        "rotation": rotation,
        "slideshow_interval_seconds": 60,
    }


@pytest.mark.parametrize(
    ("viewport", "rotation"),
    [
        ({"width": 1080, "height": 1920}, 0),
        ({"width": 1920, "height": 1080}, 90),
        ({"width": 1920, "height": 1080}, 270),
    ],
)
def test_display_viewports_and_poster_containment(preview_server, viewport, rotation):
    del preview_server
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport=viewport)

        def handler(route: Route):
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(display_state(rotation)),
            )

        page.route("**/api/display", handler)
        page.goto(f"{BASE}/display")
        page.locator(".poster-frame img").wait_for()
        assert (
            page.locator(".display-canvas").get_attribute("class").find("is-rotated") >= 0
            if rotation
            else True
        )
        assert (
            page.locator(".poster-frame img").evaluate("node => getComputedStyle(node).objectFit")
            == "contain"
        )
        # The poster spans the full width of the portrait canvas.
        canvas = page.locator(".display-canvas").evaluate("node => node.clientWidth")
        poster = page.locator(".poster-frame img").evaluate("node => node.clientWidth")
        assert poster == canvas
        browser.close()


@pytest.mark.parametrize(
    ("viewport", "rotation"),
    [({"width": 1080, "height": 1920}, 0), ({"width": 1920, "height": 1080}, 90)],
)
def test_idle_display_shows_a_clock_in_the_poster_frame(preview_server, viewport, rotation):
    del preview_server
    idle = {
        **display_state(rotation),
        "mode": "setup",
        "headline": "Frame",
        "title": "",
        "poster_url": None,
        "playback_status": None,
        "position_seconds": None,
        "duration_seconds": None,
        "observed_at": None,
    }
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport=viewport, locale="en-US", timezone_id="UTC")
        page.clock.set_fixed_time("2026-11-30T19:30:00Z")
        page.route("**/api/display", lambda route: route.fulfill(json=idle))
        page.goto(f"{BASE}/display")
        expect(page.get_by_role("heading", name="Monday")).to_be_visible()
        expect(page.locator(".clock-time")).to_have_text("7:30PM")
        expect(page.locator(".clock-date")).to_have_text("November 30")
        # Nothing about the admin or the server leaks onto the wall.
        assert page.get_by_text("admin", exact=False).count() == 0
        # The card takes the poster's place: full canvas width, 2:3.
        canvas = page.locator(".display-canvas").evaluate("node => node.clientWidth")
        card = page.locator(".clock-card").evaluate(
            "node => [node.clientWidth, node.clientHeight]"
        )
        assert card[0] == canvas
        assert abs(card[1] - card[0] * 1.5) <= 1
        browser.close()


def test_display_recovers_from_offline_and_timed_out_polls(preview_server):
    del preview_server
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        connection = "offline"

        def handler(route: Route):
            if connection == "offline":
                route.abort("connectionrefused")
            elif connection == "online":
                route.fulfill(json=display_state(90))
            elif connection == "recovered":
                route.fulfill(
                    json={**display_state(90), "mode": "rotation", "headline": "Gallery"}
                )
            # Leave the request pending to simulate a server that accepts but never responds.

        page.route("**/api/display", handler)
        page.goto(f"{BASE}/display")
        offline = page.get_by_role("heading", name="Server offline")
        expect(offline).to_be_visible()

        connection = "online"
        expect(page.get_by_role("heading", name="Now Playing")).to_be_visible()
        expect(page.get_by_role("progressbar")).to_be_visible()

        connection = "stalled"
        expect(offline).to_be_visible(timeout=8000)
        expect(page.locator(".rotation-90").get_by_role("status")).to_be_visible()
        expect(page.locator(".poster-frame img")).to_have_count(0)
        expect(page.get_by_role("progressbar")).to_have_count(0)

        connection = "recovered"
        expect(page.get_by_role("heading", name="Gallery")).to_be_visible()
        expect(offline).to_have_count(0)
        browser.close()


def test_tizen_launcher_waits_for_the_display(live_server, settings, tmp_path, monkeypatch):
    settings.BASE_DIR = tmp_path
    output = tmp_path / "launcher"
    monkeypatch.setattr(prepare_tizen, "OUTPUT", output)
    monkeypatch.setattr("sys.argv", ["prepare_tizen.py", live_server.url])
    prepare_tizen.main()

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page()
        page.goto((output / "index.html").as_uri())
        expect(page.get_by_role("heading", name="Server offline")).to_be_visible()

        index = tmp_path / "apps" / "client" / "dist" / "index.html"
        index.parent.mkdir(parents=True)
        index.write_text("<h1>Frame display</h1>", encoding="utf-8")
        expect(page).to_have_url(f"{live_server.url}/display")
        expect(page.get_by_role("heading", name="Frame display")).to_be_visible()
        browser.close()


def test_phone_admin_is_usable_at_390_by_844(preview_server):
    del preview_server
    responses = {
        "/api/session": {
            "csrf_token": "test",
            "tmdb_enabled": False,
        },
        "/api/settings": {
            "rotation": 0,
            "slideshow_interval_seconds": 60,
            "timezone": "America/Chicago",
            "player_serial": "",
            "manual_host": "",
            "tmdb_enabled": False,
        },
        "/api/devices": [],
        "/api/movie-nights": [],
        "/api/collections": {"items": [], "active_id": None, "interval_seconds": 60},
        "/api/display/override": {
            "mode": "auto",
            "collection_id": None,
            "movie": None,
            "forced": False,
            "now": display_state(0),
        },
        "/api/health": {
            "status": "degraded",
            "database": True,
            "monitor": False,
            "player_connected": False,
            "tmdb_configured": False,
        },
    }
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})

        def handler(route: Route):
            path = route.request.url.split("?", 1)[0].replace(BASE, "")
            route.fulfill(
                status=200, content_type="application/json", body=json.dumps(responses[path])
            )

        page.route("**/api/**", handler)
        page.goto(f"{BASE}/admin")
        page.get_by_role("heading", name="Up next").wait_for()
        page.get_by_role("heading", name="On the TV").wait_for()
        assert page.get_by_role("radio", name="Automatic").is_checked()
        assert page.get_by_role("radio", name="Movie night").is_disabled()
        assert page.get_by_role("searchbox", name="Search TMDB").is_visible()
        assert page.get_by_role("button", name="Create your first collection").is_visible()
        assert page.get_by_text("Private by design.", exact=False).count() == 0
        assert page.locator("body").evaluate("node => node.scrollWidth <= window.innerWidth")
        page.get_by_role("button", name="Settings").click()
        page.get_by_role("heading", name="Settings").wait_for()
        assert page.get_by_role("heading", name="Server").is_visible()
        assert page.get_by_text("127.0.0.1", exact=True).is_visible()
        assert page.get_by_text(f"{BASE}/admin", exact=True).is_visible()
        assert page.locator("body").evaluate("node => node.scrollWidth <= window.innerWidth")
        page.get_by_role("button", name="Back").click()
        page.get_by_role("heading", name="Up next").wait_for()
        browser.close()
