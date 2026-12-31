import httpx
import pytest
from fastapi.testclient import TestClient
from sqlmodel import create_engine
import main
import youtube

url = "https://www.youtube.com/watch?v=abc&list=PLdemo"


def respond(req):
    path = req.url.path.split("/")[-1]
    if path == "playlists":
        data = {"items": [{"snippet": {"title": "Python"}}]}
    elif path == "playlistItems":
        ids = ["a"] if "pageToken" in req.url.params else ["b", "gone", "a"]
        data = {"items": [{"contentDetails": {"videoId": i}} for i in ids]}
        if len(ids) > 1:
            data["nextPageToken"] = "next"
    else:
        data = {"items": [{"id": i, "snippet": {"title": i},
                           "contentDetails": {"duration": "PT1M2S"}} for i in "ab"]}
    return httpx.Response(200, json=data)


@pytest.fixture
def api(tmp_path, monkeypatch):
    def signed_in(request: main.Request):
        request.state.user = "test"
        request.state.login = "test-login"
    monkeypatch.setitem(main.app.dependency_overrides, main.identity.authorize, signed_in)
    monkeypatch.setattr(main.workspaces, "workspace", lambda engine, uid: engine)
    monkeypatch.setattr(main, "engine", create_engine(f"sqlite:///{tmp_path}/test.db"))
    with TestClient(main.app) as client:
        yield client


def test_library(api, monkeypatch):
    with httpx.Client(base_url="https://example.org/", transport=httpx.MockTransport(respond)) as mock:
        monkeypatch.setattr(youtube, "download", lambda pid: youtube.read_playlist(pid, mock))
        assert api.post("/api/courses", json={"url": url}).status_code == 201
        assert api.post("/api/courses", json={"url": url}).status_code == 409
    path = "/api/courses/1"
    course = api.get(path).json()
    assert course["skipped"] == 1
    assert [l["video_id"] for l in course["lessons"]] == ["b", "a", "a"]
    for i in range(1, 4):
        assert api.patch(f"{path}/lessons/{i}", json={"complete": True}).is_success
    row = api.get("/api/courses").json()[0]
    assert (row["status"], row["done"], row["seconds"]) == ("Completed", 3, 186)
    api.patch(path + "/lessons/1", json={"complete": False})
    assert api.get(path).json()["status"] == "In progress"
    assert api.patch(path, json={"status": "Paused"}).is_success
    assert api.get(path).json()["status"] == "Paused"


def test_errors(api, monkeypatch):
    monkeypatch.delenv("YOUTUBE_API_KEY", raising=False)
    for link, status in [(url.replace("youtube", "fake"), 422), (url, 503)]:
        assert api.post("/api/courses", json={"url": link}).status_code == status
    assert api.get("/api/courses").json() == []
    assert api.get("/api/courses/99").status_code == 404


@pytest.mark.parametrize("status,expected", [(403, 502), (404, 404), (500, 502)])
def test_youtube_errors(status, expected):
    with httpx.Client(base_url="https://example.org/", transport=httpx.MockTransport(
            lambda req: httpx.Response(status))) as mock:
        with pytest.raises(youtube.HTTPException) as exc:
            youtube.read_playlist("PLdemo", mock)
        assert exc.value.status_code == expected