"""Completion timestamps, written in the same transaction as progress."""
from time import time
from sqlmodel import SQLModel, Field, select
from sqlalchemy import delete
import knowledge
import exercises
import roadmaps


class Completion(SQLModel, table=True):
    course_id: int = Field(primary_key=True, foreign_key="course.id")
    kind: str = Field(primary_key=True)
    item: int = Field(primary_key=True)
    at: int = Field(default_factory=lambda: int(time()))
    seconds: int = 0


class WeeklyGoal(SQLModel, table=True):
    id: int = Field(primary_key=True)
    target: int


def record(db, cid, kind, item=0, seconds=0):
    db.add(Completion(course_id=cid, kind=kind, item=item, seconds=seconds or 0))


def clear(db, cid, kind=None, item=0):
    query = delete(Completion).where(Completion.course_id == cid)
    if kind:
        query = query.where(Completion.kind == kind, Completion.item == item)
    db.exec(query)


def report(db, courses, lesson):
    goal = db.get(WeeklyGoal, 1)
    graph = knowledge.current(db)
    events = db.exec(select(Completion).order_by(Completion.at.desc())).all()
    plans = {p.course_id: p.modules for p in db.exec(select(roadmaps.Roadmap))}
    passed = set(db.exec(select(exercises.Exercise.course_id, exercises.Exercise.end)
                         .where(exercises.Exercise.complete)).all())
    upcoming = {}
    seconds = 0
    query = select(lesson.course_id, lesson.id, lesson.position, lesson.complete,
                   lesson.duration).order_by(lesson.course_id, lesson.position)
    for cid, lid, position, done, duration in db.exec(query):
        if done:
            seconds += duration or 0
        else:
            upcoming.setdefault(cid, (lid, position))
    for c in courses:
        cid = c["id"]
        pending = next((m for m in plans.get(cid, []) if (cid, m["end"]) not in passed), None)
        lid, pos = upcoming.get(cid, (None, None))
        step = f"learn/{lid}" if lid else ""
        if pending and (not pos or pos > pending["end"]):
            step = "exercise/" + str(pending["end"])
        c.update(step=step, milestone=pending and pending["milestone"],
                 checkpoint=pending and pending["end"], position=pos)
    return dict(courses=courses, seconds=seconds, goal=goal.target if goal else None,
                events=events, nodes=graph.data["nodes"] if graph else [],
                edges=graph.data["edges"] if graph else [])