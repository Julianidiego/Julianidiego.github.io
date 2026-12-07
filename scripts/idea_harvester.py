#!/usr/bin/env python3
"""Collect limited RSS metadata for the static editorial idea index."""

from __future__ import annotations

import argparse
import email.utils
import hashlib
import http.client
import json
import logging
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Callable, Mapping, Sequence

SOURCE_PAGE = "https://vonneumannmachine.wordpress.com/tag/john-von-neumann/"
FEED_URL = urllib.parse.urljoin(SOURCE_PAGE, "feed/")
USER_AGENT = "Julianidiego-IdeaHarvester/1.0 (+https://github.com/Julianidiego/Julianidiego.github.io)"
MAX_EXCERPT_LENGTH = 600
MAX_RESPONSE_BYTES = 2_000_000
RESPONSE_READ_CHUNK_BYTES = 64_000
READING_WORDS_PER_MINUTE = 200
RETRYABLE_STATUSES = {429, 500, 502, 503, 504}
STOP_WORDS = {
    "about", "after", "again", "also", "and", "are", "because", "been",
    "before", "being", "between", "both", "could", "desde", "donde", "during",
    "each", "esta", "este", "estos", "fueron", "have", "into", "is", "its",
    "more", "most", "other", "over", "para", "pero", "por", "same", "some",
    "such", "than", "that", "their", "them", "then", "there", "these", "they",
    "the", "this", "those", "through", "under", "una", "unas", "uno", "unos", "were",
    "what", "when", "where", "which", "while", "with", "would", "your",
}

LOGGER = logging.getLogger("idea_harvester")


class JsonLogFormatter(logging.Formatter):
    """Format log records as compact JSON lines."""

    def format(self, record: logging.LogRecord) -> str:
        return json.dumps(
            {
                "level": record.levelname.lower(),
                "message": record.getMessage(),
                "logger": record.name,
            },
            ensure_ascii=False,
        )


@dataclass(frozen=True)
class HttpResponse:
    """Minimal HTTP response value used by the network and test layers."""

    status: int
    headers: Mapping[str, str]
    body: bytes


Transport = Callable[[str, Mapping[str, str], float], HttpResponse]
Sleeper = Callable[[float], None]


class HarvesterError(RuntimeError):
    """Raised when source access or source data cannot be processed safely."""


class TextExtractor(HTMLParser):
    """Extract text from an RSS-provided excerpt without retaining markup."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.suppressed_depth = 0

    def handle_starttag(self, tag: str, _attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style"}:
            self.suppressed_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style"} and self.suppressed_depth:
            self.suppressed_depth -= 1

    def handle_data(self, data: str) -> None:
        if not self.suppressed_depth:
            self.parts.append(data)


def clean_text(value: str) -> str:
    """Return normalized plain text from a short source-provided excerpt."""
    parser = TextExtractor()
    parser.feed(value)
    parser.close()
    return re.sub(r"\s+", " ", " ".join(parser.parts)).strip()


def _local_name(element: ET.Element) -> str:
    return element.tag.rsplit("}", 1)[-1].lower()


def _child_text(element: ET.Element, *names: str) -> str:
    wanted = {name.lower() for name in names}
    for child in element.iter():
        if child is element or _local_name(child) not in wanted:
            continue
        text = "".join(child.itertext()).strip()
        if text:
            return text
    return ""


def _entry_url(entry: ET.Element) -> str:
    for child in entry:
        if _local_name(child) == "link":
            href = child.attrib.get("href", "").strip()
            if href:
                return href
            if child.text and child.text.strip():
                return child.text.strip()
    return ""


def _entry_tags(entry: ET.Element) -> list[str]:
    tags: list[str] = []
    for child in entry.iter():
        if _local_name(child) != "category":
            continue
        value = child.attrib.get("term") or child.attrib.get("label") or child.text or ""
        tag = clean_text(value)
        if tag and tag not in tags:
            tags.append(tag)
    return tags


def parse_published_date(value: str) -> str:
    """Normalize RSS/Atom publication dates to an ISO calendar date."""
    if not value:
        return ""
    parsed: datetime | None = None
    try:
        parsed = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError, OverflowError):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return ""
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(timezone.utc)
    return parsed.date().isoformat()


def parse_feed(xml_text: str) -> list[dict[str, object]]:
    """Parse RSS or Atom entries, retaining only metadata and short excerpts."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as error:
        raise HarvesterError("El feed RSS/Atom no contiene XML válido.") from error

    entries = [node for node in root.iter() if _local_name(node) in {"item", "entry"}]
    ideas: list[dict[str, object]] = []
    for entry in entries:
        title = clean_text(_child_text(entry, "title"))[:300]
        url = _entry_url(entry) or _child_text(entry, "guid", "id")
        if not title or not url:
            LOGGER.warning("entry_skipped_missing_title_or_url")
            continue
        try:
            parsed_url = urllib.parse.urlsplit(url)
        except ValueError:
            LOGGER.warning("entry_skipped_invalid_url")
            continue
        if (
            parsed_url.scheme != "https"
            or not parsed_url.netloc
            or parsed_url.username
            or parsed_url.password
        ):
            LOGGER.warning("entry_skipped_invalid_url")
            continue

        published = parse_published_date(
            clean_text(_child_text(entry, "pubDate", "published", "updated", "date"))[:100]
        )
        excerpt_source = _child_text(entry, "description", "summary")
        excerpt = clean_text(excerpt_source)[:MAX_EXCERPT_LENGTH].rstrip()
        tags = _entry_tags(entry)[:12]
        try:
            identity = canonical_url(url)
        except ValueError:
            LOGGER.warning("entry_skipped_invalid_url")
            continue
        ideas.append(
            {
                "content_hash": hashlib.sha256(identity.encode("utf-8")).hexdigest(),
                "title": title,
                "published": published,
                "url": url,
                "tags": tags,
                "summary": excerpt,
                "reading_time": estimate_reading_time(excerpt),
                "keywords": extract_keywords(f"{title} {excerpt}", tags),
                "source": SOURCE_PAGE,
            }
        )
    return ideas


def canonical_url(url: str) -> str:
    """Normalize URL identity by removing fragments and default ports."""
    parts = urllib.parse.urlsplit(url.strip())
    hostname = (parts.hostname or "").lower()
    if (
        parts.scheme.lower() != "https"
        or not hostname
        or parts.username
        or parts.password
    ):
        raise ValueError("La URL de identidad debe ser HTTPS y no incluir credenciales.")
    port = parts.port
    netloc = hostname
    if port and not ((parts.scheme == "https" and port == 443) or (parts.scheme == "http" and port == 80)):
        netloc = f"{hostname}:{port}"
    return urllib.parse.urlunsplit(
        (parts.scheme.lower(), netloc, parts.path or "/", parts.query, "")
    )


def estimate_reading_time(text: str) -> str:
    """Estimate time for the available excerpt, using a one-minute minimum."""
    words = re.findall(r"[^\W_]+(?:['’][^\W_]+)*", text, flags=re.UNICODE)
    minutes = max(1, (len(words) + READING_WORDS_PER_MINUTE - 1) // READING_WORDS_PER_MINUTE)
    return f"{minutes} min (extracto)"


def extract_keywords(text: str, tags: Sequence[str] = (), limit: int = 8) -> list[str]:
    """Rank informative terms by frequency, excluding common function words."""
    normalized = unicodedata_normalize(f"{text} {' '.join(tags)}")
    words = re.findall(r"[a-z0-9]{3,}", normalized)
    counts = Counter(
        word for word in words
        if word not in STOP_WORDS and not word.isdigit()
    )
    return [
        word
        for word, _ in sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:limit]
    ]


def unicodedata_normalize(value: str) -> str:
    """Fold accents and case to make frequency matching deterministic."""
    import unicodedata

    folded = unicodedata.normalize("NFKD", value.casefold())
    return "".join(character for character in folded if not unicodedata.combining(character))


def urllib_transport(url: str, headers: Mapping[str, str], timeout: float) -> HttpResponse:
    """Perform one bounded urllib request and return status, headers and bytes."""
    request = urllib.request.Request(url, headers=dict(headers))
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return HttpResponse(
                status=response.status,
                headers=dict(response.headers.items()),
                body=_read_bounded_body(response.read),
            )
    except urllib.error.HTTPError as error:
        return HttpResponse(
            status=error.code,
            headers=dict(error.headers.items()) if error.headers else {},
            body=_read_bounded_body(error.read),
        )


def _read_bounded_body(read: Callable[[int], bytes]) -> bytes:
    """Read at most the configured response limit plus one detection byte."""
    body = bytearray()
    while len(body) <= MAX_RESPONSE_BYTES:
        remaining = MAX_RESPONSE_BYTES + 1 - len(body)
        chunk = read(min(RESPONSE_READ_CHUNK_BYTES, remaining))
        if not chunk:
            break
        body.extend(chunk)
    return bytes(body)


class IdeaHarvester:
    """Fetch a public feed respectfully and append only previously unseen ideas."""

    def __init__(
        self,
        output_path: Path,
        transport: Transport = urllib_transport,
        sleeper: Sleeper = time.sleep,
        *,
        attempts: int = 3,
        timeout: float = 15.0,
        backoff_seconds: float = 1.0,
    ) -> None:
        if attempts < 1:
            raise ValueError("attempts debe ser al menos 1.")
        if timeout <= 0 or backoff_seconds < 0:
            raise ValueError("timeout debe ser positivo y backoff no negativo.")
        self.output_path = output_path
        self.transport = transport
        self.sleeper = sleeper
        self.attempts = attempts
        self.timeout = timeout
        self.backoff_seconds = backoff_seconds

    def fetch(self, url: str, *, allow_404: bool = False) -> HttpResponse:
        """Request a URL with capped exponential backoff for transient failures."""
        for attempt in range(self.attempts):
            try:
                response = self.transport(
                    url,
                    {"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/atom+xml, text/plain"},
                    self.timeout,
                )
            except (
                TimeoutError,
                OSError,
                urllib.error.URLError,
                http.client.HTTPException,
            ) as error:
                if attempt + 1 == self.attempts:
                    raise HarvesterError(f"Fallo de red al consultar {url}.") from error
                self._wait(attempt, None)
                continue

            if len(response.body) > MAX_RESPONSE_BYTES:
                raise HarvesterError(f"La respuesta de {url} excede el límite de tamaño.")
            if response.status in RETRYABLE_STATUSES and attempt + 1 < self.attempts:
                retry_after = next(
                    (value for key, value in response.headers.items() if key.lower() == "retry-after"),
                    None,
                )
                self._wait(attempt, retry_after)
                continue
            if response.status == 404 and allow_404:
                return response
            if not 200 <= response.status < 300:
                raise HarvesterError(f"Respuesta HTTP no válida ({response.status}) para {url}.")
            return response
        raise HarvesterError(f"No se pudo consultar {url} tras {self.attempts} intentos.")

    def _wait(self, attempt: int, retry_after: str | None) -> None:
        delay: float
        try:
            delay = min(60.0, max(0.0, float(retry_after))) if retry_after else 0.0
        except ValueError:
            delay = 0.0
        if delay == 0:
            delay = min(30.0, self.backoff_seconds * (2**attempt))
        LOGGER.warning("transient_request_failure_retrying")
        self.sleeper(delay)

    def robots_allow_feed(self) -> bool:
        """Check the source site's robots.txt policy before requesting its feed."""
        parts = urllib.parse.urlsplit(FEED_URL)
        robots_url = urllib.parse.urlunsplit((parts.scheme, parts.netloc, "/robots.txt", "", ""))
        response = self.fetch(robots_url, allow_404=True)
        if response.status == 404:
            return True
        text = response.body.decode("utf-8", errors="replace")
        allowed = _robots_allowed(text, USER_AGENT, urllib.parse.urlsplit(FEED_URL).path)
        if not allowed:
            LOGGER.warning("robots_policy_disallows_feed")
        return allowed

    def harvest(self) -> bool:
        """Fetch, deduplicate and atomically persist new feed records."""
        if not self.robots_allow_feed():
            raise HarvesterError("robots.txt no permite consultar la ruta del feed.")
        response = self.fetch(FEED_URL)
        feed_text = response.body.decode("utf-8", errors="replace")
        incoming = parse_feed(feed_text)
        existing_data = self._read_existing()
        existing_ideas = existing_data["ideas"]
        known_hashes = {
            idea.get("content_hash")
            for idea in existing_ideas
            if isinstance(idea, dict) and isinstance(idea.get("content_hash"), str)
        }
        additions: list[dict[str, object]] = []
        seen_in_feed: set[str] = set()
        for idea in incoming:
            content_hash = str(idea["content_hash"])
            if content_hash not in known_hashes and content_hash not in seen_in_feed:
                additions.append(idea)
                seen_in_feed.add(content_hash)
        if not additions:
            LOGGER.info("feed_checked_no_new_ideas")
            return False

        combined = existing_ideas + additions
        payload = {
            "schemaVersion": 1,
            "source": SOURCE_PAGE,
            "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "ideas": combined,
        }
        self._write_atomic(payload)
        LOGGER.info("new_ideas_persisted:%d", len(additions))
        return True

    def _read_existing(self) -> dict[str, object]:
        if not self.output_path.exists():
            return {"ideas": []}
        try:
            with self.output_path.open(encoding="utf-8") as file:
                data = json.load(file)
        except (OSError, json.JSONDecodeError) as error:
            raise HarvesterError(f"No se pudo leer el historial {self.output_path}.") from error
        if not isinstance(data, dict) or not isinstance(data.get("ideas"), list):
            raise HarvesterError("El historial no cumple el esquema esperado.")
        if any(
            not isinstance(idea, dict)
            or not isinstance(idea.get("content_hash"), str)
            or not isinstance(idea.get("url"), str)
            or not isinstance(idea.get("title"), str)
            for idea in data["ideas"]
        ):
            raise HarvesterError("El historial contiene referencias malformadas.")
        return data

    def _write_atomic(self, payload: dict[str, object]) -> None:
        self.output_path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.output_path.with_suffix(f"{self.output_path.suffix}.tmp")
        try:
            with temporary.open("w", encoding="utf-8", newline="\n") as file:
                json.dump(payload, file, ensure_ascii=False, indent=2)
                file.write("\n")
            temporary.replace(self.output_path)
        finally:
            temporary.unlink(missing_ok=True)


def _robots_allowed(text: str, user_agent: str, path: str) -> bool:
    """Evaluate robots rules with Python's standard-library parser."""
    policy = urllib.robotparser.RobotFileParser()
    policy.parse(text.splitlines())
    target = urllib.parse.urlunsplit(
        urllib.parse.urlsplit(FEED_URL)._replace(path=path)
    )
    return policy.can_fetch(user_agent, target)


def main(argv: Sequence[str] | None = None) -> int:
    """Run one harvest and return a nonzero status on source or data errors."""
    logging.basicConfig(level=logging.INFO, handlers=[logging.StreamHandler(sys.stderr)])
    for handler in logging.getLogger().handlers:
        handler.setFormatter(JsonLogFormatter())
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data" / "ideas-feed.json",
        help="Ruta del índice de ideas (por defecto: data/ideas-feed.json).",
    )
    args = parser.parse_args(argv)
    try:
        changed = IdeaHarvester(args.output).harvest()
    except HarvesterError as error:
        LOGGER.error("%s", error)
        return 1
    LOGGER.info("harvest_finished:changed=%s", changed)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
