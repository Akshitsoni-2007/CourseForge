import json
import providers
import youtube
from test_courses import api, url


def test_knowledge(api, monkeypatch):
    monkeypatch.setattr(youtube, "download", lambda pid: (
        dict(title="Python", channel="Test", thumbnail="", skipped=0),
        [dict(video_id="a", title="Loops", thumbnail="", description="", duration=60)]))
    api.post("/api/courses", json={"url": url})
    api.headers.update({"X-CourseForge": "1", "X-AI-Provider": "groq"})
    path = "/api/knowledge"
    graph = api.get(path).json()
    assert graph.pop("courses")[0]["status"] == "Planned"
    graph.update(nodes=[dict(id="n1", name="Loops", kind="Skill", level=0)],
                 edges=[dict(source="c1", target="n1", relation="covers")],
                 positions={"c1": [12, 30]})
    assert api.put(path, json=graph).json() == {"revision": 1}
    assert api.put(path, json=graph).status_code == 409
    graph.update(revision=1, edges=[dict(source="n9", target="n1", relation="covers")])
    assert api.put(path, json=graph).status_code == 422
    calls = []
    def infer(payload, conn):
        calls.append(payload)
        return json.dumps(dict(subjects=[], skills=["Loops"], concepts=[], prerequisites=[])), {}
    monkeypatch.setattr(providers, "complete_json", infer)
    assert not api.post(path + "/1/topics").json()["cached"]
    api.patch("/api/courses/1/lessons/1", json={"complete": True})
    assert api.post(path + "/1/topics").json()["cached"]
    assert len(calls) == 1
    saved = api.get(path).json()
    assert saved["courses"][0]["status"] == "Completed"
    assert saved["nodes"][0]["level"] == 0
    assert api.delete("/api/courses/1").status_code == 204
    saved = api.get(path).json()
    assert not saved["edges"] and not saved["positions"] and saved["nodes"] == graph["nodes"]