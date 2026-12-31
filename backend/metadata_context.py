"""Construct bounded Groq inputs without editing imported metadata."""
import json
import re
from collections import Counter
from math import ceil

NOISE = re.compile(
    r"\b(subscribe to|like and share|follow (?:me|us)|sponsored by|coupon code|"
    r"mentorship program|instagram|linkedin|telegram|happy learning)\b", re.I)
CONTACT = re.compile(r"(?:https?://|www\.)\S+|\S+@\S+\.\S+", re.I)
CHAPTER = re.compile(r"^\W*\d{1,3}:\d{2}(?::\d{2})?\W*")


def clean_lines(description):
    lines = []
    for raw in (description or "").splitlines():
        text = " ".join(CONTACT.sub("", raw).split()).strip(" :=|-")
        if NOISE.search(text) or not any(c.isalpha() for c in text):
            continue
        topic = CHAPTER.sub("", text)
        if topic and topic.lower() not in {"resources", "chapters", "timestamps", "links"}:
            lines.append((topic != text, topic))
    return lines


MAX_CONTEXT = 140
MAX_ROWS = 72
INPUT_TARGET = 3400
OUTPUT_RESERVE = 3000


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def estimate(text):
    # Conservative heuristic, not a tokenizer. Count multibyte text separately.
    non_ascii = sum(not ch.isascii() for ch in text)
    return ceil((len(text) - non_ascii) / 3.2) + 2 * non_ascii


def short_titles(titles, channel, course):
    # Keep the first segment and only remove recurring, delimited suffixes.
    parts = [re.split(r"\s*[|｜]\s*|\s+[-–—]\s+", title) for title in titles]
    counts = Counter(s.strip().casefold() for row in parts for s in set(row[1:]))
    known = {channel.strip().casefold(), course.strip().casefold()}
    result = []
    for title, row in zip(titles, parts):
        while len(row) > 1:
            tail = row[-1].strip().casefold()
            if tail not in known and counts[tail] < max(3, ceil(.7 * len(parts))):
                break
            row.pop()
        result.append((" | ".join(row).strip() or title) if row[0].strip() else title)
    # Don't collapse distinct lesson names into identical titles.
    duplicates = Counter(t.casefold() for t in result)
    return [raw if duplicates[t.casefold()] > 1 else t for raw, t in zip(titles, result)]


def lesson_context(lessons, offset, course, channel):
    titles = short_titles([t for t, _ in lessons], channel, course)
    groups = [clean_lines(d) for _, d in lessons]
    counts = Counter(t for group in groups for t in {line.casefold() for _, line in group})
    rows = []
    for number, (title, group) in enumerate(zip(titles, groups), offset + 1):
        chapters, notes, seen = [], [], {title.casefold()}
        for chapter, text in sorted(group, key=lambda x: not x[0]):
            key = text.casefold()
            if key in seen or counts[key] >= max(3, len(groups) / 2):
                continue
            seen.add(key)
            if chapter and key not in {"intro", "introduction", "outro", "conclusion"}:
                chapters.append(text)
            elif not chapter:
                notes.append(text)
        topics = list(chapters)
        if len(chapters) < 2:
            topics.extend(notes)
        excerpt = " | ".join(topics)
        if len(excerpt) > MAX_CONTEXT:
            cut = excerpt[:MAX_CONTEXT-1]
            excerpt = (cut.rsplit(" ", 1)[0] if " " in cut[80:] else cut).rstrip(" |") + "…"
        rows.append([number, title, excerpt] if excerpt else [number, title])
    return rows


def batch(course, channel, lessons, offset, overhead):
    rows = lesson_context(lessons, offset, course, channel)
    payload = {"course": course, "lessons": []}
    size = overhead + estimate(compact(payload))
    for row in rows:
        cost = estimate(compact(row)) + 1
        if payload["lessons"] and size + cost > INPUT_TARGET:
            break
        payload["lessons"].append(row)
        size += cost
    return compact(payload), offset + len(payload["lessons"])