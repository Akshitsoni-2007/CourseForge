"""Manual integration check with a uniquely identified, disposable course."""
from uuid import uuid4

import httpx
from sqlmodel import Session, select

from main import Course, Lesson, engine
from roadmaps import Roadmap

if __name__ == "__main__":
    marker = "check-" + uuid4().hex
    with httpx.Client(base_url="http://127.0.0.1:3000/api/courses/", timeout=30, follow_redirects=True) as client:
        before = client.get("").raise_for_status().json()
        with Session(engine) as db:
            item = Course(title=marker, playlist_id=marker, thumbnail="", channel="TEST", skipped=0)
            db.add(item)
            db.flush()
            key = item.id
            db.add(Lesson(course_id=key, position=1, title="Temporary", video_id=marker,
                          description="", thumbnail="", duration=10))
            db.commit()
        path = str(key)
        try:
            test = client.get(path).raise_for_status().json()
            if test["playlist_id"] != marker:
                raise RuntimeError("Different database")
            draft = {"revision":0, "modules":[dict(title="Initial", description="Test",
                     objectives="Check", milestone="Verify", end=1)]}
            draft["modules"][0]["title"] = "Updated"
            client.put(path+"/roadmap",json=draft).raise_for_status()
            assert client.get(path).json()["roadmap"]["modules"][0]["title"] == "Updated"
        finally:
            if client.get(path).raise_for_status().json()["playlist_id"] == marker:
                client.delete(path).raise_for_status()
        with Session(engine) as db:
            assert db.get(Course,key) is None and db.get(Roadmap,key) is None
            assert db.exec(select(Lesson).where(Lesson.course_id==key)).first() is None
        assert client.get("").json() == before
        print("Round trip and deletion verified. Original library unchanged.")