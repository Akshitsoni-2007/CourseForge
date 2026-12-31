"""Optional live import check. Uses API quota and an isolated SQLite file."""
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlmodel import create_engine
import main


def check():
    url = "https://www.youtube.com/playlist?list=PLZHQObOWTQDMsr9K-rj53DwVRMYO3t5Yr"
    with TemporaryDirectory() as folder:
        db_url = f"sqlite:///{Path(folder).as_posix()}/check.db"
        engine = create_engine(db_url)
        try:
            with patch.object(main, "engine", engine), TestClient(main.app) as client:
                result = client.post("/api/courses", json={"url": url})
                if result.status_code != 201:
                    raise SystemExit((result.status_code, result.json()["detail"]))
                path = "/api/courses/" + str(result.json()["id"])
                lessons = client.get(path).json()["lessons"]
                assert lessons
                print(result.json()["title"], len(lessons), "lessons, skipped", result.json()["skipped"])
                assert client.patch(path + "/lessons/" + str(lessons[0]["id"]),
                                    json={"complete": True}).is_success
        finally:
            engine.dispose()
        engine = create_engine(db_url)
        try:
            with patch.object(main, "engine", engine), TestClient(main.app) as client:
                row = client.get("/api/courses").json()[0]
                assert row["done"] == 1 and row["total"] == len(lessons)
                assert client.get(path).json()["lessons"][0]["complete"]
                assert client.post("/api/courses", json={"url": url}).status_code == 409
                print("Progress persisted after reopening database. Duplicate rejected.")
        finally:
            engine.dispose()


if __name__ == "__main__":
    check()