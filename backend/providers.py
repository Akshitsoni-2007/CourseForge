"""Temporary BYOK credentials. Shared encrypted state on serverless deployments."""
import cloudstate
import json
import secrets
from dataclasses import dataclass, field
from threading import Lock, Timer
from time import monotonic

import httpx
from fastapi import APIRouter, HTTPException, Request, Response

router = APIRouter(prefix="/api/ai")
COOKIE = "cf_ai_session"
TTL = 8 * 3600
MODELS = {"groq": "openai/gpt-oss-120b", "nvidia": "nvidia/nemotron-3.5-lightning-30b-a3b"}
URLS = {"groq": "https://api.groq.com/openai/v1/chat/completions",
        "nvidia": "https://integrate.api.nvidia.com/v1/chat/completions"}


@dataclass(frozen=True)
class Connection:
    provider: str = "groq"
    key: str = field(default="", repr=False)


@dataclass
class Settings:
    active: str = "groq"
    keys: dict = field(default_factory=dict, repr=False)
    verified: set = field(default_factory=set)
    expires: float = field(default_factory=lambda: monotonic() + TTL)
    version: int = 0

    def public(self):
        return dict(active=self.active, configured=list(self.keys), verified=sorted(self.verified),
                    models=MODELS)


sessions = {}
lock = Lock()


def current(request):
    if cloudstate.enabled():
        result = cloudstate.load(request)
        if not result:
            return Settings()
        data, version, expires = result
        return Settings(active=data["active"], keys=data["keys"], verified=set(data["verified"]),
                        expires=expires, version=version)
    # Called with lock held. Only an opaque random identifier reaches cookies.
    now = monotonic()
    for sid in list(sessions):
        if sessions[sid].expires <= now:
            del sessions[sid]
    return sessions.get((request.state.user, request.state.login, request.cookies.get(COOKIE)), Settings())


def guard(request):
    if request.headers.get("sec-fetch-site", "same-origin") != "same-origin":
        raise HTTPException(403, "Open CourseForge directly to manage AI settings.")
    if request.headers.get("x-courseforge") != "1":
        raise HTTPException(403, "Reload CourseForge before continuing.")


def connection(request: Request):
    with lock:
        s = current(request)
        return Connection(s.active, s.keys.get(s.active, ""))


def confirm_provider(request: Request, conn: Connection):
    guard(request)
    if request.headers.get("x-ai-provider") != conn.provider:
        raise HTTPException(409, "AI provider changed. Refresh before generating.")


@router.get("")
def status(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with lock:
        return current(request).public()


def store(request, response, s):
    if cloudstate.enabled():
        cloudstate.save(request, s, TTL)
        response.headers["Cache-Control"] = "no-store"
        return s.public()
    previous = sessions.pop((request.state.user, request.state.login, request.cookies.get(COOKIE)), None)
    if s.keys:
        if previous is None:
            # Drop keys even if the browser never returns.
            timer = Timer(TTL, expire, args=(s,))
            timer.daemon = True
            timer.start()
        token = secrets.token_urlsafe(32)
        sessions[(request.state.user, request.state.login, token)] = s
        response.set_cookie(COOKIE, token, path="/api", httponly=True, samesite="strict",
                            secure=request.url.scheme == "https")
    else:
        response.delete_cookie(COOKIE, path="/api")
    response.headers["Cache-Control"] = "no-store"
    return s.public()


def forget_user(uid):
    if cloudstate.enabled():
        return
    with lock:
        for key in list(sessions):
            if key[0] == uid:
                sessions.pop(key).keys.clear()


def expire(settings):
    with lock:
        settings.keys.clear()
        for sid in list(sessions):
            if sessions[sid] is settings:
                del sessions[sid]


def check_provider(provider):
    if provider not in MODELS:
        raise HTTPException(404, "Unknown AI provider.")


@router.put("/{provider}")
async def configure(provider: str, request: Request, response: Response):
    guard(request)
    check_provider(provider)
    # Avoid returning secret values in framework validation errors.
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "Invalid settings.") from None
    key = body.get("key", "") if isinstance(body, dict) else None
    if not isinstance(key, str) or (key and (not key.isascii() or not key.isprintable()
           or " " in key or not 12 <= len(key) <= 512)):
        raise HTTPException(422, "Check the API key format.")
    if key and ((provider == "groq" and key.startswith("nvapi-")) or
                (provider == "nvidia" and key.startswith("gsk_"))):
        raise HTTPException(422, "This key appears to belong to the other provider.")
    with lock:
        s = current(request)
        if key:
            s.keys[provider] = key
            s.verified.discard(provider)
        if provider not in s.keys:
            raise HTTPException(422, "Enter a key for this provider.")
        s.active = provider
        return store(request, response, s)


@router.delete("/{provider}")
def remove(provider: str, request: Request, response: Response):
    guard(request)
    check_provider(provider)
    with lock:
        s = current(request)
        s.keys.pop(provider, None)
        s.verified.discard(provider)
        if provider == s.active:
            s.active = next(iter(s.keys), "groq")
        return store(request, response, s)


def adapt(payload, provider, task):
    result = {**payload, "model": MODELS[provider]}
    if provider == "nvidia":
        result["max_tokens"] = result.pop("max_completion_tokens")
        result["chat_template_kwargs"] = {"enable_thinking": task == "exercise"}
        if task == "exercise":
            result["reasoning_budget"] = 512
    return result


def complete_json(payload, conn):
    if not conn.key:
        raise HTTPException(409, "Connect your key in AI settings first. Keys expire after 8 hours or when your login ends.")
    if payload["model"] != MODELS[conn.provider]:
        raise HTTPException(409, "AI provider mismatch. Refresh the page.")
    try:
        result = httpx.post(URLS[conn.provider], headers={"Authorization": "Bearer " + conn.key},
                            timeout=25, json=payload)
        if result.status_code == 429:
            raise HTTPException(429, "Provider rate limit reached. Retry later.")
        if result.status_code in (401, 403):
            raise HTTPException(502, "Access denied. Check your key and model permissions in AI settings.")
        if result.status_code in (400, 404, 422):
            raise HTTPException(502, "Provider rejected the model or structured output settings.")
        result.raise_for_status()
        data = result.json()
        usage = data.get("usage") or {}
        return data["choices"][0]["message"]["content"], {
            k: usage.get(k) for k in ("prompt_tokens", "completion_tokens", "total_tokens")}
    except httpx.HTTPError:
        raise HTTPException(502, "Provider request failed. Check connectivity or retry later.") from None
    except (ValueError, TypeError, KeyError, AttributeError, IndexError):
        raise HTTPException(502, "Provider returned an unreadable response.") from None


@router.post("/{provider}/test")
def test_connection(provider: str, request: Request, response: Response):
    guard(request)
    check_provider(provider)
    with lock:
        s = current(request)
        conn = Connection(provider, s.keys.get(provider, ""))
        s.verified.discard(provider)
    payload = adapt({"max_completion_tokens": 256,
                     "messages": [{"role":"user","content":"Return JSON with ok set to true."}],
                     "response_format":{"type":"json_schema","json_schema":{
                         "name":"connection", "strict":True, "schema":{"type":"object",
                         "properties":{"ok":{"type":"boolean"}},"required":["ok"],
                         "additionalProperties":False}}}}, provider, "test")
    content, usage = complete_json(payload, conn)
    try:
        if json.loads(content) != {"ok": True}:
            raise ValueError()
    except (ValueError, TypeError):
        raise HTTPException(502, "Connection succeeded but the structured reply was invalid.") from None
    with lock:
        latest = current(request)
        changed = latest.version != s.version if cloudstate.enabled() else latest is not s
        if changed or latest.keys.get(provider) != conn.key:
            raise HTTPException(409, "Settings changed. Please retry.")
        s.verified.add(provider)
        if cloudstate.enabled():
            return dict(**store(request, response, s), usage=usage)
        response.headers["Cache-Control"] = "no-store"
        return dict(**s.public(), usage=usage)