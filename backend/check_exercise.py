"""Manual integration check. Uses one Groq call on a temporary copy of a saved module."""
from uuid import uuid4
import httpx
from sqlmodel import Session, select
from main import Course, Lesson, engine, lessons_for
from exercises import Exercise


def check():
    from getpass import getpass
    marker = "exercise-check-" + uuid4().hex
    with httpx.Client(base_url="http://127.0.0.1:3000/api/", timeout=35) as web:
        web.headers.update({"X-CourseForge":"1", "X-AI-Provider":"groq"})
        web.put("ai/groq", json={"key":getpass("Groq key: ")}).raise_for_status()
        before = web.get("courses").raise_for_status().json()
        source = next(c for c in before if c["checkpoints"])
        path = "courses/" + str(source["id"])
        old = web.get(path).raise_for_status().json()
        modules = old["roadmap"]["modules"][:2]
        first = modules[0]["end"]
        with Session(engine) as db:
            rows = lessons_for(db, source["id"])[:modules[-1]["end"]]
            course = Course(playlist_id=marker, title=source["title"], channel=source["channel"],
                            thumbnail="", skipped=0)
            db.add(course)
            db.flush()
            cid = course.id
            for row in rows:
                db.add(Lesson(course_id=cid, **row.model_dump(exclude={"id","course_id","complete"})))
            db.commit()
        test = "courses/" + str(cid)
        try:
            snapshot = web.get(test).raise_for_status().json()
            assert snapshot["playlist_id"] == marker
            web.put(test+"/roadmap", json={"revision":0,"modules":modules}).raise_for_status()
            exercise = test+"/exercises/"+str(first)
            rev = {"revision":1}
            def mark(index):
                return web.patch(test+"/lessons/"+str(snapshot["lessons"][index]["id"]),
                                 json={"complete":True})
            if first < len(rows):
                assert mark(first).status_code == 409
            response = web.post(exercise,json=rev)
            if not response.is_success:
                print(response.status_code, response.text[:160])
            result = response.raise_for_status().json()
            print("Usage", result["usage"])
            print("Question", result["exercise"]["content"]["question"][:180])
            assert web.post(exercise,json=rev).json()["cached"]
            assert web.patch(exercise,json=rev).status_code == 409
            for i in range(first):
                mark(i).raise_for_status()
            web.patch(exercise,json=rev).raise_for_status()
            if first < len(rows):
                mark(first).raise_for_status()
            current = web.get(test).json()
            assert current["exercises"][0]["complete"]
            print("Checkpoint saved and next lesson unlocked",first,len(rows))
        finally:
            if web.get(test).raise_for_status().json()["playlist_id"] == marker:
                web.delete(test).raise_for_status()
            with Session(engine) as db:
                assert not db.exec(select(Exercise).where(Exercise.course_id==cid)).all()
            assert web.get(path).json() == old and web.get("courses").json()==before
            print("Test copy removed. Original course unchanged.")
            web.delete("ai/groq").raise_for_status()


if __name__ == "__main__":
    check()