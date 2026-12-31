"""Explicit live Groq check. Uses quota for two calls on one batch only."""
from uuid import uuid4
import httpx
from sqlmodel import Session, select
from main import Course, Lesson, engine, lessons_for
from roadmaps import DraftCache, Roadmap, prepare


def check():
    from getpass import getpass
    marker = "check-" + uuid4().hex
    with httpx.Client(base_url="http://127.0.0.1:3000/api/", timeout=35) as web:
        web.headers.update({"X-CourseForge":"1", "X-AI-Provider":"groq"})
        web.put("ai/groq", json={"key":getpass("Groq key: ")}).raise_for_status()
        before = web.get("courses").raise_for_status().json()
        original = next((row for row in before if row["total"] == 21), before[0])
        source = "courses/" + str(original["id"])
        snapshot = web.get(source).raise_for_status().json()
        assert snapshot["ai_ready"]
        with Session(engine) as db:
            rows = lessons_for(db, original["id"])[:72]
            payload, _, end = prepare(original["title"], original["channel"],
                                      [(l.title, l.description) for l in rows], 0)
            print("New metadata characters", len(payload["messages"][1]["content"]), "lessons", end)
            item = Course(playlist_id=marker, title=original["title"], channel=original["channel"],
                          thumbnail="", skipped=0)
            db.add(item)
            db.flush()
            cid = item.id
            for lesson in rows[:end]:
                db.add(Lesson(**lesson.model_dump(exclude={"course_id","id"}), course_id=cid))
            db.commit()
        path = "courses/" + str(cid)
        route = path + "/roadmap/draft"

        def draft(**body):
            response = web.post(route, json=body)
            if not response.is_success:
                print("Draft failed", response.status_code, response.text[:180])
            return response.raise_for_status().json()

        try:
            assert web.get(path).raise_for_status().json()["playlist_id"] == marker
            assert draft(cache_only=True)["modules"] == []
            first = draft()
            print("Fresh", first["usage"], [m["end"] for m in first["modules"]])
            assert not first["cached"] and first["modules"][-1]["end"] == end
            cached = draft(cache_only=True)
            assert cached["cached"] and cached["modules"] == first["modules"] and cached["usage"] is None
            print("Cache hit without generation")
            web.put(path+"/roadmap",json=dict(revision=0,modules=first["modules"])).raise_for_status()
            second = draft(regenerate=True)
            print("Regenerated", second["usage"], [m["end"] for m in second["modules"]])
            assert not second["cached"]
            assert draft(cache_only=True)["modules"] == second["modules"]
            assert web.get(path).json()["roadmap"]["modules"] == first["modules"]
        finally:
            if web.get(path).raise_for_status().json()["playlist_id"] == marker:
                web.delete(path).raise_for_status()
            with Session(engine) as db:
                assert db.get(Course,cid) is None and db.get(Roadmap,cid) is None
                assert db.get(DraftCache,(cid,0)) is None and not lessons_for(db,cid)
            assert web.get(source).json() == snapshot and web.get("courses").json() == before
            print("Cleaned up. Original course and library unchanged.")
            web.delete("ai/groq").raise_for_status()


if __name__ == "__main__":
    check()