from test_courses import api
from test_roadmaps import seed
import main
import exercises
from sqlmodel import Session, select


def test_checkpoints(api, monkeypatch):
    api.headers.update({"X-CourseForge":"1", "X-AI-Provider":"groq"})
    path = seed(api, monkeypatch, 4)
    modules = [dict(title="Topic", description="A", objectives="B", milestone="C", end=end)
               for end in (2, 4)]
    def save(revision):
        return api.put(path+"/roadmap", json=dict(modules=modules, revision=revision)).raise_for_status()
    def mark(n):
        return api.patch(path+"/lessons/"+str(n), json={"complete":True})
    save(0)
    calls = []
    def fake(*args):
        calls.append(args)
        return {"question":"Practice"}, {"total_tokens":10}
    monkeypatch.setattr(exercises, "generate", fake)
    first, last = path+"/exercises/2", path+"/exercises/4"
    rev = {"revision":1}
    assert mark(3).status_code == 409
    assert api.post(last,json=rev).status_code == 409
    assert api.patch(first,json=rev).status_code == 409
    assert not api.post(first,json=rev).json()["cached"]
    assert api.post(first,json=rev).json()["cached"] and len(calls)==1
    assert len(calls[0][3]) == 2
    assert api.patch(first,json=rev).status_code == 409
    mark(1).raise_for_status()
    mark(2).raise_for_status()
    api.patch(first,json=rev).raise_for_status()
    assert api.get(path).json()["pending"] == 4
    mark(3).raise_for_status()
    mark(4).raise_for_status()
    assert api.get(path).json()["status"] == "In progress"
    api.post(last,json=rev).raise_for_status()
    api.patch(last,json=rev).raise_for_status()
    assert api.get(path).json()["status"] == "Completed"
    assert api.get("/api/courses").json()[0]["passed"] == 2
    report = "/api/courses/insights"
    assert len(api.get(report).json()["events"]) == 7
    mark(4).raise_for_status()
    assert len(api.get(report).json()["events"]) == 7
    assert api.put(report+"/goal", json={"target": 8}).is_success
    assert api.get(report).json()["goal"] == 8
    modules[1]["title"] = "Changed"
    save(1)
    updated = api.get(path).json()
    assert updated["pending"] == 4 and updated["status"] == "In progress"
    assert len(api.get(report).json()["events"]) == 5
    assert api.get(report).json()["courses"][0]["step"] == "exercise/4"
    api.patch(path+"/lessons/1", json={"complete":False}).raise_for_status()
    assert len(api.get(report).json()["events"]) == 4
    assert len(updated["exercises"]) == 1 and updated["exercises"][0]["complete"]
    assert api.post(last,json=rev).status_code == 409
    api.delete(path).raise_for_status()
    assert not api.get(report).json()["events"]
    with Session(main.engine) as db:
        assert not db.exec(select(exercises.Exercise)).all()


def test_invalid_answer(monkeypatch):
    import pytest
    from fastapi import HTTPException
    monkeypatch.setattr(exercises.providers, "complete_json", lambda request, conn: ("{}", {}))
    with pytest.raises(HTTPException) as exc:
        exercises.generate("Math", "Study", {}, [("Area","")], exercises.providers.Connection())
    assert exc.value.status_code == 502