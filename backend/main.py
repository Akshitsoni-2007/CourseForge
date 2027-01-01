import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, Field as Input
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlmodel import SQLModel, Field, Session, create_engine, select

from fastapi import Request
import providers
import youtube
import roadmaps
import exercises
import knowledge
import activity
import identity
import accounts
import cloudstate
import workspaces
from sqlalchemy import delete

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
database_url = os.getenv("DATABASE_URL")
hosted = os.getenv("VERCEL") == "1"
if hosted:
    from urllib.parse import urlsplit
    from sqlalchemy.pool import NullPool
    required = ("DATABASE_URL", "AUTH_ISSUER", "AUTH_JWKS_URL", "CF_PROXY_SECRET", "CF_AI_ENCRYPTION_KEY", "YOUTUBE_API_KEY")
    if any(not os.getenv(name) for name in required):
        raise RuntimeError("Missing backend deployment variables; see docs/deployment.md.")
    if not database_url.startswith("postgresql+psycopg://") or urlsplit(database_url).hostname in ("localhost", "127.0.0.1"):
        raise RuntimeError("Configure a cloud PostgreSQL DATABASE_URL.")
    if not os.environ["AUTH_ISSUER"].startswith("https://") or os.environ["AUTH_JWKS_URL"] != os.environ["AUTH_ISSUER"] + "/api/auth/jwks":
        raise RuntimeError("Use the canonical frontend HTTPS origin for authentication.")
    if len(os.environ["CF_PROXY_SECRET"]) < 32:
        raise RuntimeError("CF_PROXY_SECRET must be at least 32 characters.")
    cloudstate.cipher()
    engine = create_engine(database_url, poolclass=NullPool, connect_args={"connect_timeout": 8, "prepare_threshold": None})
else:
    engine = create_engine(database_url or f"sqlite:///{ROOT}/backend/courses.db")


class Course(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    playlist_id: str = Field(unique=True)
    title: str
    channel: str
    thumbnail: str
    skipped: int
    status: str = "Planned"


class Lesson(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    position: int
    video_id: str
    title: str
    description: str
    thumbnail: str
    duration: int | None
    complete: bool = False


@asynccontextmanager
async def lifespan(app):
    if engine.dialect.name == "sqlite":
        SQLModel.metadata.create_all(engine)
    yield


app = FastAPI(title="CourseForge", lifespan=lifespan, dependencies=[Depends(identity.authorize)],
              docs_url=None if hosted else "/docs", redoc_url=None if hosted else "/redoc",
              openapi_url=None if hosted else "/openapi.json")
app.include_router(providers.router)


class DeleteAccount(BaseModel):
    confirmation: Literal["DELETE"]


@app.delete("/api/account")
def delete_account(body: DeleteAccount, request: Request):
    providers.guard(request)
    uid = request.state.user
    accounts.erase(engine, uid, request.state.login, request.headers.get("x-delete-proof", ""))
    providers.forget_user(uid)
    return {"deleted": True}


def session(request: Request):
    with Session(workspaces.workspace(engine, request.state.user)) as db:
        yield db


class ImportRequest(BaseModel):
    url: str = Input(max_length=2048)


class State(BaseModel):
    status: Literal["Planned", "In progress", "Paused"]


class Progress(BaseModel):
    complete: bool


def course_for(db, cid):
    course = db.get(Course, cid)
    if not course:
        raise HTTPException(404, "Course not found.")
    return course


def lessons_for(db, cid):
    return db.exec(select(Lesson).where(Lesson.course_id == cid).order_by(Lesson.position)).all()


@app.get("/api/courses")
def library(db: Session = Depends(session)):
    query = (select(Course, func.count(Lesson.id), func.count(Lesson.id).filter(Lesson.complete),
                    func.sum(Lesson.duration)).join(Lesson).group_by(Course.id).order_by(Course.id.desc()))
    totals = {plan.course_id: len(plan.modules) for plan in db.exec(select(roadmaps.Roadmap))}
    counts = dict(db.exec(select(exercises.Exercise.course_id, func.count(exercises.Exercise.end))
                          .where(exercises.Exercise.complete).group_by(exercises.Exercise.course_id)).all())
    return [dict(**c.model_dump(), total=n, done=d, seconds=s or 0,
                 checkpoints=totals.get(c.id, 0), passed=counts.get(c.id, 0))
            for c, n, d, s in db.exec(query)]


@app.post("/api/courses", status_code=201)
def create(body: ImportRequest, db: Session = Depends(session)):
    pid = youtube.playlist_id(body.url)
    duplicate = HTTPException(409, "This playlist is already in your library.")
    if db.exec(select(Course).where(Course.playlist_id == pid)).first():
        raise duplicate
    db.rollback()  # Release the connection during YouTube requests.
    metadata, videos = youtube.download(pid)
    course = Course(playlist_id=pid, **metadata)
    try:
        db.add(course)
        db.flush()
        db.add_all([Lesson(course_id=course.id, position=i, **v) for i, v in enumerate(videos, 1)])
        db.commit()
    except IntegrityError:
        db.rollback()
        if db.exec(select(Course).where(Course.playlist_id == pid)).first():
            raise duplicate
        raise
    db.refresh(course)
    return course


@app.get("/api/courses/insights")
def insights(db: Session = Depends(session)):
    return activity.report(db, library(db), Lesson)


class Target(BaseModel):
    target: int = Input(ge=1, le=999)


@app.put("/api/courses/insights/goal")
def set_goal(body: Target, request: Request, db: Session = Depends(session)):
    providers.guard(request)
    db.merge(activity.WeeklyGoal(id=1, target=body.target))
    db.commit()
    return body


@app.get("/api/courses/{cid}")
def detail(cid: int, request: Request, db: Session = Depends(session)):
    course = course_for(db, cid)
    plan, items, pending = exercises.state(db, cid)
    return dict(**course.model_dump(), lessons=lessons_for(db, cid),
                roadmap=plan, exercises=items, pending=pending, ai_ready=bool(providers.connection(request).key))


def lock_course(db, cid):
    course = db.exec(select(Course).where(Course.id == cid).with_for_update()).first()
    if not course:
        raise HTTPException(404, "Course not found.")
    return course


@app.delete("/api/courses/{cid}", status_code=204)
def remove_course(cid: int, db: Session = Depends(session)):
    course = lock_course(db, cid)
    knowledge.detach(db, cid)
    activity.clear(db, cid)
    db.exec(delete(exercises.Exercise).where(exercises.Exercise.course_id == cid))
    db.exec(delete(roadmaps.DraftCache).where(roadmaps.DraftCache.course_id == cid))
    db.exec(delete(roadmaps.Roadmap).where(roadmaps.Roadmap.course_id == cid))
    db.exec(delete(Lesson).where(Lesson.course_id == cid))
    db.delete(course)
    db.commit()


@app.get("/api/knowledge")
def knowledge_view(db: Session = Depends(session)):
    row = knowledge.current(db)
    courses = [dict(id=f"c{c.id}", kind="Course", name=c.title, status=c.status)
               for c in db.exec(select(Course).order_by(Course.id))]
    data = row.data if row else dict(nodes=[], edges=[], positions={})
    return dict(**data, revision=row.revision if row else 0, courses=courses)


@app.put("/api/knowledge")
def save_graph(body: knowledge.Graph, request: Request, db: Session = Depends(session)):
    providers.guard(request)
    row = knowledge.current(db, True)
    if body.revision != (row.revision if row else 0):
        raise HTTPException(409, "Graph changed elsewhere. Refresh before editing.")
    body.check(db.exec(select(Course)).all())
    row = row or knowledge.Knowledge(id=1)
    row.revision = body.revision + 1
    row.data = body.model_dump(exclude={"revision"})
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Refresh to load the latest graph.") from None
    return {"revision": body.revision + 1}


@app.post("/api/knowledge/{cid}/topics")
def analyze(cid: int, request: Request, db: Session = Depends(session)):
    conn = providers.connection(request)
    providers.confirm_provider(request, conn)
    payload, key = knowledge.prepare(db, course_for(db, cid), Lesson, conn.provider)
    cached = db.get(knowledge.Insight, cid)
    if cached and cached.fingerprint == key:
        return dict(topics=cached.data, cached=True)
    db.rollback()
    topics, usage = knowledge.extract(payload, conn)
    if knowledge.prepare(db, lock_course(db, cid), Lesson, conn.provider)[1] != key:
        raise HTTPException(409, "Course changed during analysis. Retry.")
    db.merge(knowledge.Insight(course_id=cid, fingerprint=key, data=topics))
    db.commit()
    return dict(topics=topics, cached=False, usage=usage)


@app.post("/api/courses/{cid}/roadmap/draft")
def draft(cid: int, body: roadmaps.Draft, browser: Request, db: Session = Depends(session)):
    course = course_for(db, cid)
    query = select(Lesson.title, Lesson.description).where(Lesson.course_id == cid).order_by(Lesson.position)
    lessons = list(db.exec(query.offset(body.offset).limit(roadmaps.context.MAX_ROWS)).all())
    if not lessons:
        raise HTTPException(422, "Invalid lesson range.")
    conn = providers.connection(browser)
    providers.confirm_provider(browser, conn)
    request, fingerprint, end = roadmaps.prepare(course.title, course.channel, lessons, body.offset, conn.provider)
    key = (cid, body.offset)
    existing = db.get(roadmaps.DraftCache, key)
    if existing and existing.fingerprint == fingerprint and not body.regenerate:
        return dict(modules=existing.modules, cached=True, usage=None)
    if body.cache_only:
        return dict(modules=[], cached=False, usage=None)

    # Release the DB connection during inference. Failed requests keep the old cache.
    db.rollback()
    plan, usage = roadmaps.generate(request, body.offset, end, conn)
    lock_course(db, cid)
    entry = db.get(roadmaps.DraftCache, key) or roadmaps.DraftCache(
        course_id=cid, start_index=body.offset)
    entry.fingerprint = fingerprint
    entry.modules = [module.model_dump() for module in plan.modules]
    db.add(entry)
    db.commit()
    return dict(modules=plan.modules, cached=False, usage=usage)


@app.put("/api/courses/{cid}/roadmap")
def save_plan(cid: int, body: roadmaps.Edit, db: Session = Depends(session)):
    course = lock_course(db, cid)
    current = db.get(roadmaps.Roadmap, cid)
    if body.revision != (current.revision if current else 0):
        raise HTTPException(409, "Another tab saved changes. Reopen the course before editing.")
    total = db.exec(select(func.count(Lesson.id)).where(Lesson.course_id == cid)).one()
    try:
        body.check(0, total)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    old = exercises.ranges(current)
    updated = {module.end: (body.modules[i-1].end if i else 0, module.model_dump())
               for i, module in enumerate(body.modules)}
    for item in db.exec(select(exercises.Exercise).where(exercises.Exercise.course_id == cid)):
        if old.get(item.end) != updated.get(item.end):
            activity.clear(db, cid, "exercise", item.end)
            db.delete(item)
    saved = current or roadmaps.Roadmap(course_id=cid)
    saved.modules = [module.model_dump() for module in body.modules]
    saved.revision = body.revision + 1
    db.add(saved)
    db.flush()
    if course.status == "Completed" and exercises.state(db, cid)[2] is not None:
        activity.clear(db, cid, "course")
        course.status = "In progress"
    db.commit()
    db.refresh(saved)
    return saved


@app.patch("/api/courses/{cid}")
def change_status(cid: int, body: State, db: Session = Depends(session)):
    course = course_for(db, cid)
    if course.status == "Completed":
        raise HTTPException(409, "Uncheck a lesson to reopen this course.")
    if body.status == "Planned" and any(l.complete for l in lessons_for(db, cid)):
        raise HTTPException(409, "A started course can be paused.")
    course.status = body.status
    db.commit()
    return body


@app.patch("/api/courses/{cid}/lessons/{lid}")
def progress(cid: int, lid: int, body: Progress, db: Session = Depends(session)):
    course = db.exec(select(Course).where(Course.id == cid).with_for_update()).first()
    lesson = db.get(Lesson, lid)
    if not course or not lesson or lesson.course_id != cid:
        raise HTTPException(404, "Lesson not found.")
    pending = exercises.state(db, cid)[2]
    if pending is not None and lesson.position > pending:
        raise HTTPException(409, "Complete the previous exercise to unlock this lesson.")
    if body.complete != lesson.complete:
        if body.complete:
            activity.record(db, cid, "lesson", lid, lesson.duration)
        else:
            activity.clear(db, cid, "lesson", lid)
            activity.clear(db, cid, "course")
    previous = course.status
    lesson.complete = body.complete
    course.status = "Completed" if pending is None and all(l.complete for l in lessons_for(db, cid)) else "In progress"
    if previous != "Completed" and course.status == "Completed":
        activity.record(db, cid, "course")
    db.commit()
    return body


@app.post("/api/courses/{cid}/exercises/{end}")
def create_exercise(cid: int, end: int, body: exercises.Revision, browser: Request, db: Session = Depends(session)):
    course = course_for(db, cid)
    start, module, item = exercises.accessible(db, cid, end, body.revision)
    if item:
        return dict(exercise=item, cached=True, usage=None)
    rows = db.exec(select(Lesson.title, Lesson.description).where(
        Lesson.course_id == cid, Lesson.position > start, Lesson.position <= end
    ).order_by(Lesson.position)).all()
    title, channel = course.title, course.channel
    db.rollback()
    conn = providers.connection(browser)
    providers.confirm_provider(browser, conn)
    content, usage = exercises.generate(title, channel, module, rows, conn)
    lock_course(db, cid)
    _, _, item = exercises.accessible(db, cid, end, body.revision)
    if not item:
        item = exercises.Exercise(course_id=cid, end=end, content=content)
        db.add(item)
        db.commit()
        db.refresh(item)
    return dict(exercise=item, cached=False, usage=usage)


@app.patch("/api/courses/{cid}/exercises/{end}")
def complete_exercise(cid: int, end: int, body: exercises.Revision, db: Session = Depends(session)):
    course = lock_course(db, cid)
    start, _, item = exercises.accessible(db, cid, end, body.revision)
    if not item:
        raise HTTPException(409, "Generate the exercise first.")
    if item.complete:
        return {"complete": True}
    lessons = lessons_for(db, cid)
    if not all(l.complete for l in lessons[start:end]):
        raise HTTPException(409, "Finish the module lessons before continuing.")
    item.complete = True
    activity.record(db, cid, "exercise", end)
    db.flush()
    pending = exercises.state(db, cid)[2]
    course.status = "Completed" if pending is None and all(l.complete for l in lessons) else "In progress"
    if course.status == "Completed":
        activity.record(db, cid, "course")
    db.commit()
    return {"complete": True}