import os
import re
from urllib.parse import urlsplit, parse_qs

import httpx
from fastapi import HTTPException


def playlist_id(url: str):
    try:
        parts = urlsplit(url.strip())
        ids = parse_qs(parts.query).get("list", [])
        if (parts.scheme in ("https", "http")
                and parts.hostname in {"youtube.com", "www.youtube.com", "m.youtube.com",
                                       "music.youtube.com", "youtu.be"}
                and len(ids) == 1 and re.fullmatch(r"[\w-]{2,128}", ids[0], re.ASCII)):
            return ids[0]
    except ValueError:
        pass
    raise HTTPException(422, "Paste a YouTube URL containing a playlist ID (list=…).")


def seconds(duration):
    match = re.fullmatch(r"P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", duration)
    if match:
        return sum(int(n or 0) * scale for n, scale in zip(match.groups(), (86400, 3600, 60, 1)))
    return None


def thumbnail(info):
    images = info.get("thumbnails", {})
    return next((images[k]["url"] for k in ("high", "medium", "default") if k in images), "")


def fetch(client, endpoint, **params):
    try:
        response = client.get(endpoint, params=params)
        if response.status_code == 404:
            raise HTTPException(404, "Playlist not found or private.")
        if response.status_code in (400, 403, 429):
            raise HTTPException(502, "YouTube denied the request. Check playlist access, API key and quota.")
        response.raise_for_status()
        return response.json()
    except httpx.TimeoutException:
        raise HTTPException(504, "YouTube timed out. Please retry.") from None
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "Could not read playlist data from YouTube.") from None


def read_playlist(pid, client):
    lists = fetch(client, "playlists", part="snippet", id=pid)["items"]
    if not lists:
        raise HTTPException(404, "Playlist not found or private.")
    info = lists[0]["snippet"]
    token = None
    lessons = []
    skipped = 0
    while True:
        page = fetch(client, "playlistItems", part="contentDetails", maxResults=50,
                     playlistId=pid, **({"pageToken": token} if token else {}))
        ids = [row["contentDetails"].get("videoId", "") for row in page["items"]]
        query = ",".join(dict.fromkeys(filter(None, ids)))
        videos = fetch(client, "videos", part="snippet,contentDetails", id=query)["items"] if query else []
        by_id = {row["id"]: row for row in videos}
        for vid in ids:
            if vid not in by_id:
                skipped += 1
                continue
            video = by_id[vid]
            snippet = video["snippet"]
            lessons.append(dict(video_id=vid, title=snippet["title"],
                                description=snippet.get("description", ""),
                                thumbnail=thumbnail(snippet),
                                duration=seconds(video["contentDetails"].get("duration", ""))))
        token = page.get("nextPageToken")
        if not token:
            break
    if not lessons:
        raise HTTPException(422, "This playlist has no accessible videos.")
    return dict(title=info["title"], channel=info.get("channelTitle", ""),
                thumbnail=thumbnail(info) or lessons[0]["thumbnail"], skipped=skipped), lessons


def download(pid):
    key = os.getenv("YOUTUBE_API_KEY")
    if not key:
        raise HTTPException(503, "Add YOUTUBE_API_KEY to the root .env and restart the backend.")
    with httpx.Client(base_url="https://www.googleapis.com/youtube/v3/",
                      params={"key": key}, timeout=15) as client:
        return read_playlist(pid, client)