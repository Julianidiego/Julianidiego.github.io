"""Unit tests for RSS parsing, respectful requests and deduplicated persistence."""

from __future__ import annotations

import io
import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from typing import Mapping
from unittest.mock import patch

from scripts.idea_harvester import (
    FEED_URL,
    MAX_RESPONSE_BYTES,
    SOURCE_PAGE,
    HttpResponse,
    HarvesterError,
    IdeaHarvester,
    canonical_url,
    clean_text,
    estimate_reading_time,
    extract_keywords,
    parse_feed,
    urllib_transport,
)


ROBOTS_ALLOW = b"User-agent: *\nAllow: /\n"
ROBOTS_DENY = b"User-agent: *\nDisallow: /tag/john-von-neumann/\n"
RSS = """<?xml version="1.0"?>
<rss version="2.0"><channel><item>
  <title><![CDATA[Von Neumann and computer architecture]]></title>
  <link>https://example.test/architecture/#section</link>
  <pubDate>Mon, 07 Dec 2026 10:00:00 +0000</pubDate>
  <category><![CDATA[Computing]]></category>
  <category>History</category>
  <description><![CDATA[<p>Memory architecture and computer design.</p>]]></description>
</item></channel></rss>"""


def response(status: int, body: bytes, headers: Mapping[str, str] | None = None) -> HttpResponse:
    return HttpResponse(status=status, headers=headers or {}, body=body)


class IdeaHarvesterTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary_directory = tempfile.TemporaryDirectory()
        self.output_path = Path(self.temporary_directory.name) / "ideas.json"

    def tearDown(self) -> None:
        self.temporary_directory.cleanup()

    def test_parses_rss_metadata_excerpt_tags_keywords_and_hash(self) -> None:
        ideas = parse_feed(RSS)

        self.assertEqual(len(ideas), 1)
        idea = ideas[0]
        self.assertEqual(idea["title"], "Von Neumann and computer architecture")
        self.assertEqual(idea["published"], "2026-12-07")
        self.assertEqual(idea["url"], "https://example.test/architecture/#section")
        self.assertEqual(idea["tags"], ["Computing", "History"])
        self.assertEqual(idea["summary"], "Memory architecture and computer design.")
        self.assertEqual(idea["reading_time"], "1 min (extracto)")
        self.assertIn("architecture", idea["keywords"])
        self.assertEqual(len(idea["content_hash"]), 64)
        self.assertEqual(idea["source"], SOURCE_PAGE)

    def test_parses_atom_feed_and_skips_incomplete_or_unsafe_entries(self) -> None:
        atom = """<feed xmlns="http://www.w3.org/2005/Atom">
          <entry><title>Logic and computation</title>
          <link rel="alternate" href="https://example.test/logic"/>
          <updated>2026-12-07T10:00:00Z</updated>
          <category term="Logic"/><summary>Formal systems.</summary></entry>
          <entry><title>Missing URL</title></entry>
          <entry><title>Unsafe URL</title><link>javascript:alert(1)</link></entry>
        </feed>"""

        ideas = parse_feed(atom)

        self.assertEqual(len(ideas), 1)
        self.assertEqual(ideas[0]["url"], "https://example.test/logic")
        self.assertEqual(ideas[0]["tags"], ["Logic"])

    def test_cleans_html_and_limits_excerpt_without_losing_text(self) -> None:
        self.assertEqual(clean_text("<p>A &amp; B<br>second line</p>"), "A & B second line")
        self.assertEqual(
            clean_text("<p>Visible<script>not metadata</script><style>hidden</style> text</p>"),
            "Visible text",
        )
        long_feed = RSS.replace(
            "Memory architecture and computer design.",
            " ".join(["architecture"] * 400),
        )

        idea = parse_feed(long_feed)[0]

        self.assertLessEqual(len(idea["summary"]), 600)
        self.assertEqual(idea["reading_time"], "1 min (extracto)")

    def test_frequency_keywords_ignore_common_words_and_are_deterministic(self) -> None:
        terms = extract_keywords(
            "The matrix transforms data. Matrix operations transform data and data.",
            ["linear algebra"],
        )

        self.assertEqual(terms[:3], ["data", "matrix", "algebra"])
        self.assertNotIn("the", terms)

    def test_reading_time_uses_word_count_and_minimum(self) -> None:
        self.assertEqual(estimate_reading_time(""), "1 min (extracto)")
        self.assertEqual(estimate_reading_time("word " * 201), "2 min (extracto)")

    def test_canonical_url_ignores_fragment_and_default_https_port(self) -> None:
        first = canonical_url("https://Example.Test:443/post#first")
        second = canonical_url("https://example.test/post#second")

        self.assertEqual(first, second)

    def test_harvest_checks_robots_and_persists_only_new_entries(self) -> None:
        calls: list[str] = []

        def transport(url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            calls.append(url)
            if url.endswith("/robots.txt"):
                return response(200, ROBOTS_ALLOW)
            return response(200, RSS.encode())

        changed = IdeaHarvester(
            self.output_path,
            transport=transport,
            sleeper=lambda _delay: None,
        ).harvest()

        self.assertTrue(changed)
        self.assertEqual(calls, ["https://vonneumannmachine.wordpress.com/robots.txt", FEED_URL])
        data = json.loads(self.output_path.read_text(encoding="utf-8"))
        self.assertEqual(len(data["ideas"]), 1)
        self.assertEqual(data["source"], SOURCE_PAGE)
        self.assertIsNotNone(data["updated_at"])

    def test_robots_disallow_stops_before_feed_request(self) -> None:
        calls: list[str] = []

        def transport(url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            calls.append(url)
            return response(200, ROBOTS_DENY)

        with self.assertRaisesRegex(HarvesterError, "robots.txt"):
            IdeaHarvester(self.output_path, transport=transport).harvest()

        self.assertEqual(calls, ["https://vonneumannmachine.wordpress.com/robots.txt"])
        self.assertFalse(self.output_path.exists())

    def test_retries_transient_http_error_then_succeeds(self) -> None:
        statuses = iter(
            [
                response(503, b"temporarily unavailable"),
                response(200, ROBOTS_ALLOW),
                response(200, RSS.encode()),
            ]
        )
        delays: list[float] = []
        requests: list[str] = []

        def transport(url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            requests.append(url)
            return next(statuses)

        harvester = IdeaHarvester(
            self.output_path,
            transport=transport,
            sleeper=delays.append,
            backoff_seconds=0.25,
        )

        self.assertTrue(harvester.harvest())
        self.assertEqual(len(requests), 3)
        self.assertEqual(delays, [0.25])

    def test_retries_network_errors_and_raises_after_attempt_limit(self) -> None:
        calls = 0
        delays: list[float] = []

        def transport(_url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            nonlocal calls
            calls += 1
            raise TimeoutError("timed out")

        with self.assertRaisesRegex(HarvesterError, "Fallo de red"):
            IdeaHarvester(
                self.output_path,
                transport=transport,
                sleeper=delays.append,
                attempts=2,
            ).fetch(FEED_URL)

        self.assertEqual(calls, 2)
        self.assertEqual(delays, [1.0])

    def test_http_client_error_is_not_retried(self) -> None:
        calls = 0

        def transport(_url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            nonlocal calls
            calls += 1
            return response(404, b"not found")

        with self.assertRaisesRegex(HarvesterError, "404"):
            IdeaHarvester(self.output_path, transport=transport).fetch(FEED_URL)

        self.assertEqual(calls, 1)

    def test_rejects_responses_larger_than_the_configured_safety_limit(self) -> None:
        def transport(_url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            return response(200, b"x" * 2_000_001)

        with self.assertRaisesRegex(HarvesterError, "excede el límite"):
            IdeaHarvester(self.output_path, transport=transport).fetch(FEED_URL)

    def test_urllib_transport_bounds_success_and_http_error_body_reads(self) -> None:
        oversized_body = b"x" * (MAX_RESPONSE_BYTES + 100)

        class FakeResponse(io.BytesIO):
            status = 200
            headers = {"Content-Type": "application/rss+xml"}

            def __init__(self, body: bytes) -> None:
                super().__init__(body)
                self.bytes_read = 0

            def read(self, size: int = -1) -> bytes:
                chunk = super().read(size)
                self.bytes_read += len(chunk)
                return chunk

        successful_response = FakeResponse(oversized_body)
        with patch(
            "scripts.idea_harvester.urllib.request.urlopen",
            return_value=successful_response,
        ):
            result = urllib_transport(FEED_URL, {}, 1.0)

        self.assertEqual(len(result.body), MAX_RESPONSE_BYTES + 1)
        self.assertEqual(successful_response.bytes_read, MAX_RESPONSE_BYTES + 1)

        http_error = urllib.error.HTTPError(
            FEED_URL,
            503,
            "Service unavailable",
            {},
            io.BytesIO(oversized_body),
        )
        with patch(
            "scripts.idea_harvester.urllib.request.urlopen",
            side_effect=http_error,
        ):
            error_result = urllib_transport(FEED_URL, {}, 1.0)

        self.assertEqual(error_result.status, 503)
        self.assertEqual(len(error_result.body), MAX_RESPONSE_BYTES + 1)

    def test_duplicate_feed_entries_and_previous_hashes_are_not_rewritten(self) -> None:
        idea = parse_feed(RSS)[0]
        initial = {
            "schemaVersion": 1,
            "source": SOURCE_PAGE,
            "updated_at": "unchanged",
            "ideas": [idea],
        }
        self.output_path.write_text(json.dumps(initial), encoding="utf-8")
        original_bytes = self.output_path.read_bytes()
        duplicate_feed = RSS.replace(
            "</channel>",
            RSS[RSS.index("<item>"):RSS.index("</channel>")].replace(
                "https://example.test/architecture/#section",
                "https://example.test/architecture/#duplicate",
            ) + "</channel>",
        )
        responses = iter([response(200, ROBOTS_ALLOW), response(200, duplicate_feed.encode())])

        def transport(_url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            return next(responses)

        changed = IdeaHarvester(self.output_path, transport=transport).harvest()

        self.assertFalse(changed)
        self.assertEqual(self.output_path.read_bytes(), original_bytes)

    def test_malformed_xml_and_invalid_history_fail_explicitly(self) -> None:
        with self.assertRaisesRegex(HarvesterError, "XML válido"):
            parse_feed("<rss><broken></rss>")

        self.output_path.write_text("{bad json", encoding="utf-8")

        def transport(url: str, _headers: Mapping[str, str], _timeout: float) -> HttpResponse:
            return response(200, ROBOTS_ALLOW if url.endswith("robots.txt") else RSS.encode())

        with self.assertRaisesRegex(HarvesterError, "leer el historial"):
            IdeaHarvester(self.output_path, transport=transport).harvest()


if __name__ == "__main__":
    unittest.main()
