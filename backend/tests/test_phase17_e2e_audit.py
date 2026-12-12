from __future__ import annotations

from contextlib import asynccontextmanager
from urllib.parse import quote

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from starlette.websockets import WebSocketDisconnect

from app import database
from app.db_models import (
    AuditPolicy,
    Base,
    Candidate,
    InterviewSession,
    JobApplication,
    JobDrive,
    User,
)
from app.main import app
from app.services.auth_service import create_access_token
from app.services.proctor_engine import ProctorSessionTracker
from app.services.voice_session import (
    SessionTerminatedError,
    VoiceInterrogationController,
)


@pytest.fixture
def audit_client(tmp_path, monkeypatch):
    test_engine = create_engine(
        f"sqlite:///{tmp_path / 'phase17-audit.sqlite'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(test_engine)
    test_session_local = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=test_engine,
    )

    def override_get_db():
        db = test_session_local()
        try:
            yield db
        finally:
            db.close()

    @asynccontextmanager
    async def skip_application_lifespan(_app):
        yield

    app.dependency_overrides[database.get_db] = override_get_db
    monkeypatch.setattr(app.router, "lifespan_context", skip_application_lifespan)
    monkeypatch.setattr(database, "SessionLocal", test_session_local)
    from app.routers import interview_router

    monkeypatch.setattr(interview_router, "SessionLocal", test_session_local)

    with test_session_local() as db:
        student = User(
            id="USR-STUDENT-1",
            email="student@example.test",
            full_name="Test Student",
            password_hash="unused",
            role="student",
            is_demo=False,
        )
        university = User(
            id="USR-UNIVERSITY-1",
            email="university@example.test",
            full_name="Test University",
            password_hash="unused",
            role="university",
            is_demo=False,
        )
        recruiter_a = User(
            id="USR-RECRUITER-A",
            email="recruiter-a@example.test",
            full_name="Recruiter A",
            password_hash="unused",
            role="recruiter",
            is_demo=False,
        )
        recruiter_b = User(
            id="USR-RECRUITER-B",
            email="recruiter-b@example.test",
            full_name="Recruiter B",
            password_hash="unused",
            role="recruiter",
            is_demo=False,
        )
        db.add_all([student, university, recruiter_a, recruiter_b])
        db.flush()

        candidate_a = Candidate(
            id="CAND-STUDENT-1",
            owner_user_id=student.id,
            name="Test Candidate",
            dataset_source="resume_upload",
            target_role="Backend Engineer",
            suitability_score=50,
            authenticity_score=100,
            is_demo=False,
        )
        candidate_b = Candidate(
            id="CAND-RECRUITER-B",
            owner_user_id=student.id,
            name="Other Candidate",
            dataset_source="resume_upload",
            target_role="Backend Engineer",
            suitability_score=50,
            authenticity_score=100,
            is_demo=False,
        )
        shared_candidate = Candidate(
            id="CAND-SHARED",
            owner_user_id=student.id,
            name="Shared Candidate",
            dataset_source="resume_upload",
            target_role="Backend Engineer",
            suitability_score=55,
            authenticity_score=96,
            is_demo=False,
        )
        drive_a = JobDrive(
            id="DRV-RECRUITER-A",
            recruiter_id=recruiter_a.id,
            company_name="Company A",
            title="Drive A",
            required_skills=[],
            invite_code="FNC-RECRUITER-A",
            is_active=True,
            is_demo=False,
        )
        drive_b = JobDrive(
            id="DRV-RECRUITER-B",
            recruiter_id=recruiter_b.id,
            company_name="Company B",
            title="Drive B",
            required_skills=[],
            invite_code="FNC-RECRUITER-B",
            is_active=True,
            is_demo=False,
        )
        db.add_all([candidate_a, candidate_b, shared_candidate, drive_a, drive_b])
        db.flush()
        db.add(
            JobApplication(
                id="APP-RECRUITER-B",
                drive_id=drive_b.id,
                candidate_id=candidate_b.id,
                student_user_id=student.id,
                status="applied",
            )
        )
        db.add_all(
            [
                JobApplication(
                    id="APP-SHARED-A",
                    drive_id=drive_a.id,
                    candidate_id=shared_candidate.id,
                    student_user_id=student.id,
                    status="applied",
                ),
                JobApplication(
                    id="APP-SHARED-B",
                    drive_id=drive_b.id,
                    candidate_id=shared_candidate.id,
                    student_user_id=student.id,
                    status="applied",
                    recruiter_notes="Private notes for recruiter B",
                ),
                InterviewSession(
                    id="SESSION-SHARED-B",
                    candidate_id=shared_candidate.id,
                    drive_id=drive_b.id,
                    session_mode="official",
                    status="terminated_malpractice",
                    terminated_for_malpractice=True,
                    termination_reason="Private session detail",
                    proctor_events=[],
                    proctor_summary={},
                ),
            ]
        )
        db.add(
            AuditPolicy(
                id=1,
                policy_name="Standard Forensic Audit",
                base_question_count=8,
                duration_minutes=15,
                auto_scale_to_claims=True,
                allow_practice_mode=True,
                trap_strictness="standard",
            )
        )
        db.commit()
        users = {
            "student": student,
            "university": university,
            "recruiter_a": recruiter_a,
            "recruiter_b": recruiter_b,
        }
        tokens = {
            role: create_access_token(user)
            for role, user in users.items()
        }

    with TestClient(app) as client:
        yield {
            "client": client,
            "session_local": test_session_local,
            "users": users,
            "token": lambda role: tokens[role],
        }

    app.dependency_overrides.clear()
    test_engine.dispose()


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_checks_database_and_sets_security_headers(audit_client):
    response = audit_client["client"].get("/api/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "fennec-ai",
        "db": "connected",
    }
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert (
        response.headers["referrer-policy"]
        == "strict-origin-when-cross-origin"
    )


def test_authentication_and_student_role_boundaries(audit_client):
    client = audit_client["client"]
    assert client.get("/api/auth/me").status_code == 401

    headers = _auth(audit_client["token"]("student"))
    assert (
        client.get(
            "/api/dashboard/university/curriculum-gap",
            headers=headers,
        ).status_code
        == 403
    )
    assert (
        client.put(
            "/api/recruiter/audit-policy",
            json={"policy_name": "Student override"},
            headers=headers,
        ).status_code
        == 403
    )


def test_recruiter_cannot_access_another_tenant_drive_or_candidate(audit_client):
    client = audit_client["client"]
    headers = _auth(audit_client["token"]("recruiter_a"))

    assert (
        client.patch(
            "/api/drives/DRV-RECRUITER-B",
            json={"title": "Changed by recruiter A"},
            headers=headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/dashboard/candidates?drive_id=DRV-RECRUITER-B",
            headers=headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/dashboard/candidate/CAND-RECRUITER-B",
            headers=headers,
        ).status_code
        == 403
    )
    drives = client.get("/api/drives", headers=headers)
    assert drives.status_code == 200
    assert all(drive["id"] != "DRV-RECRUITER-B" for drive in drives.json())


def test_shared_candidate_updates_and_proctor_data_stay_drive_scoped(audit_client):
    client = audit_client["client"]
    headers = _auth(audit_client["token"]("recruiter_a"))

    updated = client.patch(
        "/api/recruiter/candidates/CAND-SHARED/decision?drive_id=DRV-RECRUITER-A",
        json={"decision": "SHORTLISTED", "notes": "Recruiter A notes"},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["recruiter_decision"] == "SHORTLISTED"

    with audit_client["session_local"]() as db:
        application_a = db.get(JobApplication, "APP-SHARED-A")
        application_b = db.get(JobApplication, "APP-SHARED-B")
        shared = db.get(Candidate, "CAND-SHARED")
        assert application_a.status == "shortlisted"
        assert application_a.recruiter_notes == "Recruiter A notes"
        assert application_b.status == "applied"
        assert application_b.recruiter_notes == "Private notes for recruiter B"
        assert shared.recruiter_decision == "PENDING"
        assert shared.recruiter_notes is None

    assert (
        client.delete(
            "/api/recruiter/candidates/CAND-SHARED",
            headers=headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/dashboard/candidate/CAND-SHARED?drive_id=DRV-RECRUITER-B",
            headers=headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/api/interview/history/CAND-SHARED?drive_id=DRV-RECRUITER-B",
            headers=headers,
        ).status_code
        == 403
    )

    candidates = client.get(
        "/api/dashboard/candidates?drive_id=DRV-RECRUITER-A",
        headers=headers,
    )
    assert candidates.status_code == 200
    shared_row = next(
        row for row in candidates.json() if row["candidate_id"] == "CAND-SHARED"
    )
    assert shared_row["terminated_for_malpractice"] is False

    detail = client.get(
        "/api/dashboard/candidate/CAND-SHARED?drive_id=DRV-RECRUITER-A",
        headers=headers,
    )
    assert detail.status_code == 200
    assert detail.json()["terminated_for_malpractice"] is False


def test_generated_and_legacy_invite_codes_and_invalid_lookup(audit_client):
    client = audit_client["client"]
    recruiter_headers = _auth(audit_client["token"]("recruiter_a"))
    student_headers = _auth(audit_client["token"]("student"))

    generated = client.post(
        "/api/drives",
        json={"title": "Generated drive"},
        headers=recruiter_headers,
    )
    assert generated.status_code == 201
    assert generated.json()["invite_code"].startswith("FNC-")

    legacy = client.post(
        "/api/drives",
        json={"title": "Legacy drive", "invite_code": "SP-LEGACY17"},
        headers=recruiter_headers,
    )
    assert legacy.status_code == 201
    applied = client.post(
        "/api/drives/apply",
        json={
            "invite_code": "sp-legacy17",
            "candidate_id": "CAND-STUDENT-1",
        },
        headers=student_headers,
    )
    assert applied.status_code == 200
    assert applied.json()["invite_code"] == "SP-LEGACY17"

    invalid = client.post(
        "/api/drives/apply",
        json={
            "invite_code": "FNC-NOT-VALID",
            "candidate_id": "CAND-STUDENT-1",
        },
        headers=student_headers,
    )
    assert invalid.status_code == 404
    assert isinstance(invalid.json()["detail"], str)


@pytest.mark.parametrize(
    ("codes", "expected_strikes"),
    [
        (["TAB_SWITCHED", "GAZE_DEVIATION", "CAMERA_BLOCKED"], 3),
        (["PROHIBITED_DEVICE", "PROHIBITED_DEVICE"], 2),
    ],
)
def test_websocket_strike_cutoff_terminates_and_blocks_follow_up(
    audit_client, monkeypatch, codes, expected_strikes
):
    from app.routers import interview_router
    from app.schemas.models import VoiceSessionInitPayload

    controllers = []
    evaluated_answers = []

    class FakeController:
        def __init__(self, candidate_id, **_kwargs):
            self.session_id = f"WS-TERMINATED-{expected_strikes}"
            self.candidate_id = candidate_id
            self.is_practice_mode = False
            self.mode = "text_fallback"
            self.bridge = None
            self.stage = "intro"
            self._started_ok = True
            self._session_persisted = False
            self.proctor_tracker = ProctorSessionTracker(max_total_strikes=3)
            self._clock = 0.0
            controllers.append(self)

        def record_proctor_event(self, payload):
            self._clock += 11.0
            return self.proctor_tracker.process_event(
                payload,
                timestamp_sec=int(self._clock),
                now_monotonic=self._clock,
            )

        def terminate_for_malpractice(self, db):
            self.is_complete = True
            db.add(
                InterviewSession(
                    id=self.session_id,
                    candidate_id=self.candidate_id,
                    session_mode="official",
                    status="terminated_malpractice",
                    terminated_for_malpractice=True,
                    termination_reason=self.proctor_tracker.termination_reason,
                    proctor_events=self.proctor_tracker.events,
                    proctor_integrity_score=0,
                    proctor_summary={},
                )
            )
            db.commit()
            self._session_persisted = True

        async def close(self):
            return None

    async def fake_start(_controller):
        return VoiceSessionInitPayload(
            session_id="ws-session",
            candidate_id="CAND-STUDENT-1",
            candidate_name="Test Candidate",
            mode="text_fallback",
            greeting_text="Ready",
        )

    def track_answer(_controller, answer_text, time_expired=False):
        evaluated_answers.append(answer_text)

    monkeypatch.setattr(interview_router, "create_voice_controller", FakeController)
    monkeypatch.setattr(interview_router, "_start_controller", fake_start)
    monkeypatch.setattr(interview_router, "_process_turn_with_db", track_answer)
    monkeypatch.setattr(
        interview_router,
        "synthesize_speech_b64",
        lambda *_args, **_kwargs: None,
    )

    token = quote(audit_client["token"]("student"), safe="")
    client = audit_client["client"]
    with client.websocket_connect(
        f"/api/interview/ws/CAND-STUDENT-1?token={token}"
    ) as websocket:
        websocket.receive_json()
        assert websocket.receive_json()["type"] == "session_init"
        for index, code in enumerate(codes):
            websocket.send_json(
                {
                    "type": "proctor_event",
                    "code": code,
                    "duration_ms": 1000,
                    "device_label": "phone",
                }
            )
            result = websocket.receive_json()
            if index == len(codes) - 1:
                assert result["type"] == "session_terminated"
                assert result["terminated_for_malpractice"] is True
            else:
                assert result["type"] == "proctor_warning"

        with pytest.raises(WebSocketDisconnect):
            websocket.receive_json()

    assert not evaluated_answers
    assert controllers[0].proctor_tracker.total_strikes == expected_strikes
    with audit_client["session_local"]() as db:
        persisted = db.get(InterviewSession, controllers[0].session_id)
        assert persisted is not None
        assert persisted.terminated_for_malpractice is True


def test_persisted_termination_rejects_direct_score_submission(audit_client):
    controller = VoiceInterrogationController("CAND-STUDENT-1")
    controller.session_id = "PERSISTED-TERMINATION"
    with audit_client["session_local"]() as db:
        db.add(
            InterviewSession(
                id=controller.session_id,
                candidate_id="CAND-STUDENT-1",
                session_mode="official",
                status="terminated_malpractice",
                terminated_for_malpractice=True,
            )
        )
        db.commit()

        with pytest.raises(SessionTerminatedError):
            controller.process_candidate_turn(db, "replayed answer")


@pytest.mark.parametrize(
    ("filename", "content", "expected_status"),
    [
        ("resume.txt", b"not a PDF", 400),
        ("empty.pdf", b"", 400),
        ("oversized.pdf", b"%PDF-" + b"x" * (10 * 1024 * 1024), 413),
    ],
)
def test_resume_upload_rejects_invalid_files_cleanly(
    audit_client, filename, content, expected_status
):
    response = audit_client["client"].post(
        "/api/ingest/resume",
        files={"file": (filename, content, "application/pdf")},
        headers=_auth(audit_client["token"]("student")),
    )

    assert response.status_code == expected_status
    assert isinstance(response.json()["detail"], str)


def test_missing_invalid_github_usernames_and_candidate_id_are_client_errors(
    audit_client,
):
    client = audit_client["client"]
    headers = _auth(audit_client["token"]("student"))

    missing_username = client.post(
        "/api/ingest/github/CAND-STUDENT-1",
        headers=headers,
    )
    assert missing_username.status_code == 400

    invalid_username = client.post(
        "/api/ingest/github/CAND-STUDENT-1",
        json={"github_username": "not a valid username!"},
        headers=headers,
    )
    assert invalid_username.status_code == 400

    malformed_candidate = client.get(
        "/api/dashboard/candidate/not-a-candidate",
        headers=headers,
    )
    assert malformed_candidate.status_code == 404


def test_github_timeout_returns_service_unavailable(audit_client, monkeypatch):
    from app.routers import ingest_router

    def timeout(*_args, **_kwargs):
        raise httpx.ReadTimeout("upstream timed out")

    monkeypatch.setattr(ingest_router, "verify_github_profile", timeout)
    response = audit_client["client"].post(
        "/api/ingest/github/CAND-STUDENT-1",
        json={"github_username": "valid-user"},
        headers=_auth(audit_client["token"]("student")),
    )

    assert response.status_code == 503
    assert response.json()["detail"] == (
        "GitHub verification timed out. Please try again later."
    )


def test_gemini_timeouts_return_service_unavailable(audit_client, monkeypatch):
    from app.routers import ingest_router, interview_router

    def timeout(*_args, **_kwargs):
        raise TimeoutError("provider timed out")

    monkeypatch.setattr(ingest_router, "parse_resume_pdf", timeout)
    resume_response = audit_client["client"].post(
        "/api/ingest/resume",
        files={"file": ("resume.pdf", b"%PDF-1.7\n", "application/pdf")},
        headers=_auth(audit_client["token"]("student")),
    )
    assert resume_response.status_code == 503
    assert resume_response.json()["detail"] == (
        "AI resume parsing timed out. Please try again later."
    )

    monkeypatch.setattr(interview_router, "generate_interview_question", timeout)
    interview_response = audit_client["client"].post(
        "/api/interview/start",
        json={
            "candidate_id": "CAND-STUDENT-1",
            "interview_type": "technical",
        },
        headers=_auth(audit_client["token"]("student")),
    )
    assert interview_response.status_code == 503
    assert interview_response.json()["detail"] == (
        "AI interview service timed out. Please try again later."
    )


def test_disallowed_origin_receives_no_cors_permission(audit_client):
    response = audit_client["client"].get(
        "/api/health",
        headers={"Origin": "https://not-allowed.example"},
    )

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers
