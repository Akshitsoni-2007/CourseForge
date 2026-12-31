import httpx
from test_courses import api, url
import main
import roadmaps
import youtube
from sqlmodel import Session, select


def seed(api, monkeypatch, n=315):
    def fake(pid):
        return (dict(title="Temporary", channel="Tests", thumbnail="", skipped=0),
                [dict(title=f"Topic {i//8} lesson {i}", video_id=str(i),
                      duration=30, description=f"00:10 Concept {i}\nhttps://example.org", thumbnail="") for i in range(n)])
    monkeypatch.setattr(youtube, "download", fake)
    response = api.post("/api/courses", json={"url":url})
    return "/api/courses/" + str(response.json()["id"])


def test_lifecycle(api, monkeypatch):
    path = seed(api, monkeypatch)
    plan = path + "/roadmap"
    draft = {"modules": [dict(title="Study", description="Topics", objectives="Explain",
                             milestone="Practice", end=n) for n in (48, 315)]}
    ends = [m["end"] for m in draft["modules"]]
    assert ends == sorted(set(ends)) and ends[-1] == 315
    assert api.get(path).json()["roadmap"] is None
    draft["revision"] = 0
    draft["modules"][0]["title"] = "My edit"
    assert api.put(plan, json=draft).is_success
    assert api.put(plan, json=draft).status_code == 409
    draft["revision"] = 1
    draft["modules"][-1]["end"] = 314
    assert api.put(plan, json=draft).status_code == 422
    assert api.get(path).json()["roadmap"]["modules"][0]["title"] == "My edit"
    assert api.delete(path).status_code == 204
    assert api.delete(path).status_code == 404
    with Session(main.engine) as db:
        for model in (main.Course, main.Lesson, roadmaps.Roadmap):
            assert not db.exec(select(model)).all()


def test_groq(api, monkeypatch):
    path = seed(api, monkeypatch, 50) + "/roadmap/draft"
    api.headers.update({"X-CourseForge":"1", "X-AI-Provider":"groq"})
    data = {"offset":48}
    assert api.post(path,json=data).status_code == 409
    assert api.post(path,json={"mode":"local"}).status_code == 422
    api.put("/api/ai/groq", json={"key":"fake-test-key-123"}).raise_for_status()
    module = roadmaps.Module(title="Study", description="Topics", objectives="Explain\nApply",
                             milestone="Practice", end=2)
    status = 200

    def mock(url, **kwargs):
        assert url == "https://api.groq.com/openai/v1/chat/completions"
        assert kwargs["headers"]["Authorization"].split() == ["Bearer","fake-test-key-123"]
        assert kwargs["json"]["response_format"]["json_schema"]["strict"]
        system, data_message = kwargs["json"]["messages"]
        assert system["role"] == "system" and data_message["role"] == "user"
        prompt = data_message["content"]
        assert "Concept 49" in prompt and "example.org" not in prompt
        assert "lesson 49" in prompt and "lesson 47" not in prompt
        reply = roadmaps.Plan(modules=[module]).model_dump_json()
        return httpx.Response(status, request=httpx.Request("POST",url),
             json={"choices":[{"message":{"content":reply}}],"usage":{"total_tokens":123}})
    monkeypatch.setattr(httpx,"post",mock)
    assert api.post(path,json={**data,"cache_only":True}).json()["modules"] == []
    assert api.post(path,json=data).status_code == 502
    module.end = 50
    first = api.post(path,json=data).json()
    assert first["modules"][0]["end"] == 50 and first["usage"]["total_tokens"] == 123
    status = 429
    assert api.post(path,json=data).json()["cached"]
    assert api.post(path,json={**data,"regenerate":True}).status_code == 429
    status = 401
    assert api.post(path,json={**data,"regenerate":True}).status_code == 502
    assert api.post(path,json=data).json()["cached"]
    api.put("/api/ai/nvidia", json={"key":"fake-test-key-456"}).raise_for_status()
    api.headers["X-AI-Provider"] = "nvidia"
    assert not api.post(path,json={**data,"cache_only":True}).json()["cached"]
    assert api.delete(path.removesuffix("/roadmap/draft")).status_code == 204
    with Session(main.engine) as db:
        assert not db.exec(select(roadmaps.DraftCache)).all()


def test_context():
    rows = [("First", "Repeated ad\nBody text\n01:20 Gradient descent\nwww.example.com"),
            ("Second", "Repeated ad\nFollow us on LinkedIn\ncontact@example.org"),
            ("Third", "Repeated ad\n======="), ("Fourth", "")]
    result = roadmaps.context.lesson_context(rows, 48, "Course", "Channel")
    assert result[0] == [49, "First", "Gradient descent | Body text"]
    assert all(len(r) == 2 for r in result[1:])
    rows = [(f"Lesson {i} | Course | Channel", str(i)+" data"*500) for i in range(72)]
    compact = roadmaps.context.lesson_context(rows, 0, "Course", "Channel")
    assert compact[0][1] == "Lesson 0"
    assert all(len(r[2]) <= 140 for r in compact)
    short = [(f"Lesson {i}", "") for i in range(72)]
    assert roadmaps.prepare("Course", "Channel", rows, 0)[2] < roadmaps.prepare("Course", "Channel", short, 0)[2]