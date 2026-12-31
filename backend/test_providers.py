import httpx
import pytest
from fastapi.testclient import TestClient

import main
import providers
from test_courses import api
from test_roadmaps import seed

HEADERS = {"X-CourseForge":"1"}
KEYS = {"groq":"gsk_example_fake_key", "nvidia":"nvapi-example-fake-key"}


def test_session(api, monkeypatch):
    assert api.put("/api/ai/groq", json={"key":KEYS["groq"]}).status_code == 403
    api.headers.update(HEADERS)
    denied = api.put("/api/ai/nvidia", json={"key":KEYS["groq"]})
    assert denied.status_code == 422 and KEYS["groq"] not in denied.text
    assert api.put("/api/ai/groq", headers={"Sec-Fetch-Site":"cross-site"},
                   json={"key":KEYS["groq"]}).status_code == 403
    for p, key in KEYS.items():
        result = api.put("/api/ai/"+p,json={"key":key})
        assert result.json()["active"] == p and key not in result.text
        cookie = result.headers["set-cookie"].lower()
        assert "httponly" in cookie and "samesite=strict" in cookie and key not in cookie
    other = TestClient(main.app)
    assert other.get("/api/ai").json()["configured"] == []
    assert api.put("/api/ai/groq",json={}).json()["active"] == "groq"
    assert api.delete("/api/ai/groq").json()["configured"] == ["nvidia"]
    monkeypatch.setattr(providers,"monotonic",lambda: 10**15)
    assert api.get("/api/ai").json()["configured"] == []


@pytest.mark.parametrize("provider",["groq","nvidia"])
def test_full_flow(api,monkeypatch,provider):
    path = seed(api,monkeypatch,2)
    api.headers.update({**HEADERS,"X-AI-Provider":provider})
    api.put("/api/ai/"+provider,json={"key":KEYS[provider]}).raise_for_status()
    seen = []
    def mock(url, **kwargs):
        import json
        data=kwargs["json"]
        assert url == providers.URLS[provider] and data["model"] == providers.MODELS[provider]
        assert kwargs["headers"]["Authorization"].split()[-1] == KEYS[provider]
        kind=data["response_format"]["json_schema"]["name"]
        seen.append(kind)
        if provider=="nvidia":
            assert "max_tokens" in data and "max_completion_tokens" not in data
            assert data["chat_template_kwargs"]["enable_thinking"] == (kind=="practice")
            if kind=="practice":
                assert data["reasoning_budget"]==512
        else:
            assert "chat_template_kwargs" not in data
        answer={"connection":{"ok":True},
                "course_roadmap":{"modules":[dict(end=2,title="Math",description="Practice",
                    objectives="Identify\nCompute",milestone="Solve")]},
                "practice":dict(question="How much is 2+2?",difficulty="Easy",concepts=["Addition"],
                                example="",solution="4",explanation="Count twice.")}[kind]
        return httpx.Response(200, request=httpx.Request("POST",url),
            json={"choices":[{"message":{"content":json.dumps(answer)}}]})
    monkeypatch.setattr(httpx,"post",mock)
    assert api.post("/api/ai/"+provider+"/test").json()["verified"]==[provider]
    result=api.post(path+"/roadmap/draft",json={}).raise_for_status().json()
    api.put(path+"/roadmap",json={"modules":result["modules"],"revision":0}).raise_for_status()
    api.post(path+"/exercises/2",json={"revision":1}).raise_for_status()
    assert seen==["connection","course_roadmap","practice"]
    api.delete("/api/ai/"+provider).raise_for_status()
    assert api.get(path).json()["exercises"][0]["content"]["solution"]=="4"
    assert api.post(path+"/roadmap/draft",json={"regenerate":True}).status_code == 409
    assert len(seen)==3