"""Phase 16.1 verification: Unified proctoring telemetry, escalation strikes, and RBAC reporting.

Runs against an isolated temporary SQLite database (no Neon mutations).
Run from backend/:
    ./venv/Scripts/python.exe verify_phase16_1.py
"""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from starlette.websockets import WebSocketDisconnect

os.environ.setdefault("DATABASE_URL", "sqlite:///./_unused_placeholder.db")

import app.database as db_mod
import app.routers.interview_router as interview_router_mod
import app.services.voice_session as voice_session_mod
from app.db_models import Candidate, InterviewSession, VerifiedSkill
from app.services.evaluation_engine import EvaluationResult
from app.services.proctor_engine import (
    MAX_PROCTOR_EVENTS,
    ProctorSessionTracker,
    compute_proctor_summary,
    normalize_proctor_events,
    record_event,
)
from app.services.trap_engine import GeneratedQuestion


def _verify_proctor_engine_unit() -> None:
    # 1. General cooldown deduplication + PROCTOR_UNAVAILABLE 0 penalty
    events: list[dict] = []
    e1 = record_event(
        events,
        {"code": "TAB_SWITCHED", "duration_ms": 1500, "detail": "Switched tab"},
        timestamp_sec=10,
        question_index=1,
    )
    assert e1 is not None and e1["severity"] == "high"
    assert (
        record_event(
            events,
            {"code": "TAB_SWITCHED", "duration_ms": 1200, "detail": "Burst duplicate"},
            timestamp_sec=12,
            question_index=1,
        )
        is None
    )
    e_unavail = record_event(
        events,
        {"code": "PROCTOR_UNAVAILABLE", "detail": "WebGL unavailable"},
        timestamp_sec=12,
        question_index=1,
    )
    assert e_unavail is not None and e_unavail["severity"] == "low"
    assert record_event(events, {"code": "UNKNOWN_HACK"}, timestamp_sec=13) is None
    assert record_event(events, "not-a-dict", timestamp_sec=13) is None

    summary_rev = compute_proctor_summary(events)
    assert summary_rev["integrity_score"] == 85.0, summary_rev
    assert summary_rev["verdict"] == "REVIEW_RECOMMENDED", summary_rev
    assert summary_rev["high_severity_count"] == 1
    assert summary_rev["total_strikes"] == 1
    assert summary_rev["max_total_strikes"] == 3
    assert summary_rev["device_strikes"] == 0
    assert summary_rev["counts_by_code"] == {"TAB_SWITCHED": 1, "PROCTOR_UNAVAILABLE": 1}

    clean_summary = compute_proctor_summary(
        [{"code": "PROCTOR_UNAVAILABLE", "timestamp_sec": 5, "duration_ms": 0, "detail": "No WASM"}]
    )
    assert clean_summary["integrity_score"] == 100.0
    assert clean_summary["verdict"] == "CLEAN"
    assert clean_summary["total_strikes"] == 0

    # FACE_ABSENT < 3000ms => 0 penalty; >= 3000ms => -10
    assert compute_proctor_summary(
        [{"code": "FACE_ABSENT", "timestamp_sec": 20, "duration_ms": 1500}]
    )["integrity_score"] == 100.0
    assert compute_proctor_summary(
        [{"code": "FACE_ABSENT", "timestamp_sec": 20, "duration_ms": 3500}]
    )["integrity_score"] == 90.0

    # GAZE_DEVIATION < 6000ms => low (-4); >= 6000ms => medium (-8)
    gaze_events = normalize_proctor_events(
        [
            {"code": "GAZE_DEVIATION", "timestamp_sec": 10, "duration_ms": 2500},
            {"code": "GAZE_DEVIATION", "timestamp_sec": 20, "duration_ms": 7000},
        ]
    )
    assert gaze_events[0]["severity"] == "low"
    assert gaze_events[1]["severity"] == "medium"
    assert compute_proctor_summary(gaze_events)["integrity_score"] == 88.0

    # HIGH_RISK: 2 high-severity events or score < 60
    high_risk = compute_proctor_summary(
        [
            {"code": "MULTIPLE_FACES", "timestamp_sec": 10, "duration_ms": 2000},
            {"code": "CAMERA_BLOCKED", "timestamp_sec": 30, "duration_ms": 5000},
        ]
    )
    assert high_risk["integrity_score"] == 58.0
    assert high_risk["verdict"] == "HIGH_RISK"

    # Cap at 100 events
    burst = [
        {"code": "PROCTOR_UNAVAILABLE", "timestamp_sec": i * 10, "duration_ms": 0}
        for i in range(150)
    ]
    assert len(normalize_proctor_events(burst)) == MAX_PROCTOR_EVENTS

    # 2. ProctorSessionTracker 2-Strike Device Policy + 10s Grace Window
    tracker = ProctorSessionTracker()
    s1 = tracker.process_event(
        {
            "code": "PROHIBITED_DEVICE",
            "device_label": "cell phone",
            "confidence": 0.91,
            "detail": "Phone detected in hand",
        },
        timestamp_sec=10,
        question_index=1,
        now_monotonic=100.0,
    )
    assert s1["action"] == "warn"
    assert s1["strike"] == 1
    assert s1["max_strikes"] == 3
    assert s1["device_strikes"] == 1
    assert s1["max_device_strikes"] == 2
    assert s1["grace_seconds"] == 10
    assert "Warning 1 of 3" in s1["message"]
    assert "cell phone" in s1["message"]
    assert tracker.device_strikes == 1
    assert tracker.total_strikes == 1
    assert tracker.terminated_for_malpractice is False

    # Within 10s grace window (2s later) -> grace_ignored
    s_grace = tracker.process_event(
        {"code": "PROHIBITED_DEVICE", "device_label": "cell phone", "confidence": 0.88},
        timestamp_sec=12,
        question_index=1,
        now_monotonic=102.0,
    )
    assert s_grace["action"] == "grace_ignored"
    assert tracker.device_strikes == 1
    assert tracker.total_strikes == 1
    assert tracker.terminated_for_malpractice is False

    # After 10s grace window (11s later) -> Strike 2 device terminate
    s2 = tracker.process_event(
        {"code": "PROHIBITED_DEVICE", "device_label": "cell phone", "confidence": 0.94},
        timestamp_sec=21,
        question_index=1,
        now_monotonic=111.0,
    )
    assert s2["action"] == "terminate"
    assert s2["strike"] == 2
    assert s2["max_strikes"] == 3
    assert s2["device_strikes"] == 2
    assert s2["max_device_strikes"] == 2
    assert tracker.device_strikes == 2
    assert tracker.terminated_for_malpractice is True
    assert "2/2 strikes" in (tracker.termination_reason or "")

    term_summary = tracker.build_summary()
    assert term_summary["verdict"] == "TERMINATED_MALPRACTICE"
    assert term_summary["integrity_score"] <= 15.0
    assert term_summary["device_strikes"] == 2
    assert term_summary["total_strikes"] == 2
    assert term_summary["max_total_strikes"] == 3
    assert term_summary["terminated_for_malpractice"] is True

    # 3. Unified Mixed Malpractice Escalation (3 strikes) + PROCTOR_UNAVAILABLE exempt + 6s tab grace
    mixed = ProctorSessionTracker()
    u_note = mixed.process_event(
        {"code": "PROCTOR_UNAVAILABLE", "detail": "WebGL disabled"},
        timestamp_sec=2,
        question_index=1,
        now_monotonic=200.0,
    )
    assert u_note["action"] == "recorded"
    assert mixed.total_strikes == 0

    m1 = mixed.process_event(
        {"code": "TAB_SWITCHED", "duration_ms": 1200, "detail": "Switched browser tab"},
        timestamp_sec=5,
        question_index=1,
        now_monotonic=205.0,
    )
    assert m1["action"] == "warn"
    assert m1["strike"] == 1 and m1["max_strikes"] == 3 and m1["grace_seconds"] == 6
    assert "Warning 1 of 3" in m1["message"]

    # Duplicate TAB_SWITCHED 3s later (inside 6s grace) -> grace_ignored
    m_dup = mixed.process_event(
        {"code": "TAB_SWITCHED", "duration_ms": 800},
        timestamp_sec=8,
        question_index=1,
        now_monotonic=208.0,
    )
    assert m_dup["action"] == "grace_ignored"
    assert mixed.total_strikes == 1

    m2 = mixed.process_event(
        {"code": "MULTIPLE_FACES", "duration_ms": 2200, "detail": "2 faces detected"},
        timestamp_sec=10,
        question_index=1,
        now_monotonic=210.0,
    )
    assert m2["action"] == "warn"
    assert m2["strike"] == 2 and m2["max_strikes"] == 3 and m2["grace_seconds"] == 10

    m3 = mixed.process_event(
        {"code": "FACE_ABSENT", "duration_ms": 3400, "detail": "Face absent >3s"},
        timestamp_sec=15,
        question_index=1,
        now_monotonic=215.0,
    )
    assert m3["action"] == "terminate"
    assert m3["strike"] == 3 and m3["max_strikes"] == 3
    assert "3 repeated proctoring violations" in m3["reason"]
    mixed_sum = mixed.build_summary()
    assert mixed_sum["verdict"] == "TERMINATED_MALPRACTICE"
    assert mixed_sum["total_strikes"] == 3
    assert mixed_sum["device_strikes"] == 0
    assert mixed_sum["integrity_score"] <= 15.0

    # 4. Shared focus-loss cooldown group (6.0s): WINDOW_BLUR + TAB_SWITCHED 50ms later => ONLY 1 strike
    focus_tracker = ProctorSessionTracker()
    f1 = focus_tracker.process_event(
        {"code": "WINDOW_BLUR", "detail": "Window blurred"},
        timestamp_sec=10,
        question_index=1,
        now_monotonic=300.0,
    )
    assert f1["action"] == "warn"
    assert f1["strike"] == 1
    assert focus_tracker.total_strikes == 1

    f2 = focus_tracker.process_event(
        {"code": "TAB_SWITCHED", "detail": "Tab hidden 50ms later"},
        timestamp_sec=10,
        question_index=1,
        now_monotonic=300.05,
    )
    assert f2["action"] == "grace_ignored", f2
    assert f2["strike"] == 1
    assert focus_tracker.total_strikes == 1
    assert len(focus_tracker.events) == 1

    # Reverse order inside 6.0s shared group also grace_ignored; >6.0s later counts as strike 2
    f3 = focus_tracker.process_event(
        {"code": "TAB_SWITCHED", "detail": "Separate tab switch after 6s grace"},
        timestamp_sec=17,
        question_index=1,
        now_monotonic=306.5,
    )
    assert f3["action"] == "warn"
    assert f3["strike"] == 2
    assert focus_tracker.total_strikes == 2
    f4 = focus_tracker.process_event(
        {"code": "WINDOW_BLUR", "detail": "Blur 50ms after TAB_SWITCHED"},
        timestamp_sec=17,
        question_index=1,
        now_monotonic=306.55,
    )
    assert f4["action"] == "grace_ignored"
    assert focus_tracker.total_strikes == 2


def run_verification() -> None:
    _verify_proctor_engine_unit()

    tmp_dir = tempfile.mkdtemp(prefix="sp_phase16_1_")
    sqlite_path = Path(tmp_dir) / "phase16_1_test.db"
    test_engine = create_engine(
        f"sqlite:///{sqlite_path}",
        connect_args={"check_same_thread": False},
    )
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    db_mod.engine = test_engine
    db_mod.SessionLocal = TestSessionLocal
    interview_router_mod.SessionLocal = TestSessionLocal

    db_mod.init_db()

    with TestSessionLocal() as db:
        db.add_all(
            [
                Candidate(
                    id="JDS-DEMO-001",
                    name="Aarav Demo Tech",
                    dataset_source="technical",
                    target_role="Backend AI Engineer",
                    suitability_score=88.5,
                    authenticity_score=96.0,
                    is_demo=True,
                ),
                Candidate(
                    id="SDS-DEMO-002",
                    name="Meera Demo Behavioral",
                    dataset_source="behavioral",
                    target_role="Full-Stack Developer",
                    suitability_score=84.0,
                    authenticity_score=94.0,
                    is_demo=True,
                ),
            ]
        )
        db.commit()
    from app.services.demo_seed import seed_demo_sandbox

    with TestSessionLocal() as db:
        seed_demo_sandbox(db)

    llm_call_counts = {"generate": 0, "evaluate": 0}
    clock_now = [1000.0]
    orig_gen = voice_session_mod.generate_interview_question
    orig_eval = voice_session_mod.evaluate_candidate_response
    orig_tts = interview_router_mod.synthesize_speech_b64
    orig_factory = interview_router_mod.create_voice_controller

    def _stub_generate_question(db, candidate_id, force_trap=None, **kwargs):
        llm_call_counts["generate"] += 1
        idx = llm_call_counts["generate"]
        return GeneratedQuestion(
            candidate_id=candidate_id,
            target_skill="FastAPI",
            target_project="Telemetry Service",
            question_text=f"Question {idx}: Explain async dependency lifecycle in FastAPI.",
            is_trap=False,
            trap_concept=None,
            expected_honest_response="Explain FastAPI Depends yield cleanup.",
            difficulty="medium",
            provider="deterministic_fallback",
        )

    def _stub_evaluate_response(**kwargs):
        llm_call_counts["evaluate"] += 1
        return EvaluationResult(
            verdict="VERIFIED",
            follow_up_question=None,
            reasoning="Clear and accurate explanation of FastAPI dependency cleanup.",
            trap_reveal_summary="Verified FastAPI understanding.",
            authenticity_delta=0.0,
            skill_verified=True,
            provider="deterministic_fallback",
        )

    async def _stub_tts(*args, **kwargs):
        return None

    def _stub_factory(*args, **kwargs):
        ctrl = orig_factory(*args, **kwargs)
        ctrl._proctor_clock = lambda: clock_now[0]
        return ctrl

    voice_session_mod.generate_interview_question = _stub_generate_question
    voice_session_mod.evaluate_candidate_response = _stub_evaluate_response
    interview_router_mod.synthesize_speech_b64 = _stub_tts
    interview_router_mod.create_voice_controller = _stub_factory

    try:
        from app.main import app

        with TestClient(app) as client:
            def signup(email: str, name: str, role: str, org: str) -> tuple[str, dict]:
                resp = client.post(
                    "/api/auth/signup",
                    json={
                        "email": email,
                        "password": "RealPassword123!",
                        "full_name": name,
                        "role": role,
                        "organization": org,
                    },
                )
                assert resp.status_code == 201, resp.text
                data = resp.json()
                return data["access_token"], data["user"]

            rec_a_tok, _ = signup("rec.a@acme.io", "Recruiter A", "recruiter", "Acme")
            rec_b_tok, _ = signup("rec.b@beta.io", "Recruiter B", "recruiter", "Beta")
            stu_tok, stu_user = signup("stu@univ.edu", "Real Student", "student", "Univ")
            stu2_tok, stu2_user = signup("stu2@univ.edu", "Second Student", "student", "Univ")

            rec_a_hdr = {"Authorization": f"Bearer {rec_a_tok}"}
            rec_b_hdr = {"Authorization": f"Bearer {rec_b_tok}"}
            stu_hdr = {"Authorization": f"Bearer {stu_tok}"}
            stu2_hdr = {"Authorization": f"Bearer {stu2_tok}"}

            with TestSessionLocal() as db:
                db.add_all(
                    [
                        Candidate(
                            id="RES-PROCTOR-001",
                            owner_user_id=stu_user["id"],
                            name="Real Student",
                            dataset_source="resume_upload",
                            target_role="Backend Engineer",
                            suitability_score=85.0,
                            authenticity_score=95.0,
                            is_demo=False,
                        ),
                        VerifiedSkill(
                            candidate_id="RES-PROCTOR-001",
                            skill_name="FastAPI",
                            category="Backend",
                            score=4.2,
                            source="resume_claim",
                            is_verified=False,
                        ),
                        Candidate(
                            id="RES-PROCTOR-002",
                            owner_user_id=stu2_user["id"],
                            name="Second Student",
                            dataset_source="resume_upload",
                            target_role="Backend Engineer",
                            suitability_score=82.0,
                            authenticity_score=93.0,
                            is_demo=False,
                        ),
                        VerifiedSkill(
                            candidate_id="RES-PROCTOR-002",
                            skill_name="FastAPI",
                            category="Backend",
                            score=4.0,
                            source="resume_claim",
                            is_verified=False,
                        ),
                    ]
                )
                db.commit()

            drv_a = client.post(
                "/api/drives",
                headers=rec_a_hdr,
                json={"company_name": "Acme", "title": "Backend Engineer"},
            ).json()
            assert (
                client.post(
                    "/api/drives/apply",
                    headers=stu_hdr,
                    json={"invite_code": drv_a["invite_code"], "candidate_id": "RES-PROCTOR-001"},
                ).status_code
                == 200
            )
            assert (
                client.post(
                    "/api/drives/apply",
                    headers=stu2_hdr,
                    json={"invite_code": drv_a["invite_code"], "candidate_id": "RES-PROCTOR-002"},
                ).status_code
                == 200
            )

            # --------------------------------------------------------------
            # 1. Official WebSocket: 2-Strike Device Policy + 10s Grace Window
            # --------------------------------------------------------------
            clock_now[0] = 1000.0
            with client.websocket_connect(
                f"/api/interview/ws/RES-PROCTOR-001?token={stu_tok}&session_mode=official&enable_live_audio=false&drive_id={drv_a['id']}"
            ) as ws:
                assert ws.receive_json()["type"] == "status"
                msg2 = ws.receive_json()
                assert msg2["type"] == "session_init"
                official_sid = msg2["payload"]["session_id"]

                ws.send_json({"type": "intro_reply", "text": "Hello, I am ready."})
                assert ws.receive_json()["type"] == "status"
                assert ws.receive_json()["type"] == "question_started"

                gen_before = llm_call_counts["generate"]
                eval_before = llm_call_counts["evaluate"]

                ws.send_json(
                    {
                        "type": "proctor_event",
                        "code": "PROHIBITED_DEVICE",
                        "device_label": "cell phone",
                        "confidence": 0.92,
                        "detail": "Cell phone detected in camera frame",
                    }
                )
                warn_msg = ws.receive_json()
                assert warn_msg["type"] == "proctor_warning", warn_msg
                assert warn_msg["code"] == "PROHIBITED_DEVICE"
                assert warn_msg["strike"] == 1
                assert warn_msg["max_strikes"] == 3
                assert warn_msg["grace_seconds"] == 10
                assert warn_msg["device_label"] == "cell phone"

                # Duplicate 2s later (inside 10s grace window) -> grace_ignored
                clock_now[0] = 1002.0
                ws.send_json(
                    {
                        "type": "proctor_event",
                        "code": "PROHIBITED_DEVICE",
                        "device_label": "cell phone",
                        "confidence": 0.87,
                    }
                )
                assert ws.receive_json() == {
                    "type": "proctor_ack",
                    "accepted": False,
                    "grace_ignored": True,
                }

                # Second detection after 10s grace window -> Strike 2 device termination
                clock_now[0] = 1012.5
                ws.send_json(
                    {
                        "type": "proctor_event",
                        "code": "PROHIBITED_DEVICE",
                        "device_label": "cell phone",
                        "confidence": 0.95,
                        "detail": "Cell phone detected again after grace window",
                    }
                )
                term_msg = ws.receive_json()
                assert term_msg["type"] == "session_terminated", term_msg
                assert term_msg["code"] == "PROHIBITED_DEVICE"
                assert term_msg["strike"] == 2
                assert term_msg["max_strikes"] == 3
                assert term_msg["terminated_for_malpractice"] is True
                assert term_msg["reported_to_recruiter"] is True
                assert "cell phone" in term_msg["reason"]

                closed = False
                try:
                    ws.receive_json()
                except WebSocketDisconnect:
                    closed = True
                assert closed

                assert llm_call_counts["generate"] == gen_before
                assert llm_call_counts["evaluate"] == eval_before

            with TestSessionLocal() as db:
                saved_official = db.get(InterviewSession, official_sid)
                assert saved_official is not None
                assert saved_official.terminated_for_malpractice is True
                assert saved_official.proctor_summary["verdict"] == "TERMINATED_MALPRACTICE"
                assert saved_official.proctor_summary["device_strikes"] == 2
                assert saved_official.proctor_summary["total_strikes"] == 2
                skill_row = db.scalar(
                    select(VerifiedSkill).where(
                        VerifiedSkill.candidate_id == "RES-PROCTOR-001",
                        VerifiedSkill.skill_name == "FastAPI",
                    )
                )
                assert skill_row is not None and skill_row.is_verified is False

            # --------------------------------------------------------------
            # 2. Official WebSocket: Mixed Malpractice Sequence (3/3) + 6s Grace + Exempt PROCTOR_UNAVAILABLE
            # --------------------------------------------------------------
            clock_now[0] = 1500.0
            with client.websocket_connect(
                f"/api/interview/ws/RES-PROCTOR-002?token={stu2_tok}&session_mode=official&enable_live_audio=false&drive_id={drv_a['id']}"
            ) as ws2:
                assert ws2.receive_json()["type"] == "status"
                s2_init = ws2.receive_json()
                assert s2_init["type"] == "session_init"
                mixed_sid = s2_init["payload"]["session_id"]

                ws2.send_json({"type": "intro_reply", "text": "Ready!"})
                assert ws2.receive_json()["type"] == "status"
                assert ws2.receive_json()["type"] == "question_started"

                # PROCTOR_UNAVAILABLE -> zero warnings, zero strikes, zero penalty
                ws2.send_json({"type": "proctor_event", "code": "PROCTOR_UNAVAILABLE"})
                assert ws2.receive_json() == {"type": "proctor_ack", "accepted": True}

                # Strike 1/3: TAB_SWITCHED -> proctor_warning 1/3
                clock_now[0] = 1505.0
                ws2.send_json({"type": "proctor_event", "code": "TAB_SWITCHED", "duration_ms": 1200})
                w1 = ws2.receive_json()
                assert w1["type"] == "proctor_warning"
                assert w1["code"] == "TAB_SWITCHED"
                assert w1["strike"] == 1 and w1["max_strikes"] == 3 and w1["grace_seconds"] == 6

                # Duplicate TAB_SWITCHED within 6s grace cooldown -> grace_ignored
                clock_now[0] = 1508.0
                ws2.send_json({"type": "proctor_event", "code": "TAB_SWITCHED", "duration_ms": 900})
                assert ws2.receive_json() == {
                    "type": "proctor_ack",
                    "accepted": False,
                    "grace_ignored": True,
                }

                # Strike 2/3: MULTIPLE_FACES -> proctor_warning 2/3
                clock_now[0] = 1510.0
                ws2.send_json({"type": "proctor_event", "code": "MULTIPLE_FACES", "duration_ms": 2000})
                w2 = ws2.receive_json()
                assert w2["type"] == "proctor_warning"
                assert w2["code"] == "MULTIPLE_FACES"
                assert w2["strike"] == 2 and w2["max_strikes"] == 3 and w2["grace_seconds"] == 10

                # Strike 3/3: FACE_ABSENT -> session_terminated 3/3 + DB persistence
                clock_now[0] = 1515.0
                ws2.send_json({"type": "proctor_event", "code": "FACE_ABSENT", "duration_ms": 3600})
                t_mixed = ws2.receive_json()
                assert t_mixed["type"] == "session_terminated"
                assert t_mixed["code"] == "FACE_ABSENT"
                assert t_mixed["strike"] == 3 and t_mixed["max_strikes"] == 3
                assert t_mixed["terminated_for_malpractice"] is True
                assert t_mixed["reported_to_recruiter"] is True

                closed2 = False
                try:
                    ws2.receive_json()
                except WebSocketDisconnect:
                    closed2 = True
                assert closed2

            with TestSessionLocal() as db:
                saved_mixed = db.get(InterviewSession, mixed_sid)
                assert saved_mixed is not None
                assert saved_mixed.terminated_for_malpractice is True
                assert saved_mixed.proctor_integrity_score <= 15.0
                assert saved_mixed.proctor_summary["verdict"] == "TERMINATED_MALPRACTICE"
                assert saved_mixed.proctor_summary["total_strikes"] == 3
                assert saved_mixed.proctor_summary["max_total_strikes"] == 3
                assert saved_mixed.proctor_summary["device_strikes"] == 0
                assert [e["code"] for e in saved_mixed.proctor_events] == [
                    "PROCTOR_UNAVAILABLE",
                    "TAB_SWITCHED",
                    "MULTIPLE_FACES",
                    "FACE_ABSENT",
                ]

            # --------------------------------------------------------------
            # 3. Practice Mode Isolation (mixed 3/3 termination over WS, 0 DB rows)
            # --------------------------------------------------------------
            clock_now[0] = 2000.0
            with client.websocket_connect(
                f"/api/interview/ws/RES-PROCTOR-001?token={stu_tok}&session_mode=practice&enable_live_audio=false"
            ) as pws:
                assert pws.receive_json()["type"] == "status"
                p_init = pws.receive_json()
                practice_sid = p_init["payload"]["session_id"]

                pws.send_json({"type": "intro_reply", "text": "Ready for practice"})
                assert pws.receive_json()["type"] == "status"
                assert pws.receive_json()["type"] == "question_started"

                pws.send_json({"type": "proctor_event", "code": "TAB_SWITCHED", "duration_ms": 1000})
                pw1 = pws.receive_json()
                assert pw1["type"] == "proctor_warning" and pw1["strike"] == 1 and pw1["max_strikes"] == 3

                clock_now[0] = 2004.0
                pws.send_json({"type": "proctor_event", "code": "MULTIPLE_FACES", "duration_ms": 2000})
                pw2 = pws.receive_json()
                assert pw2["type"] == "proctor_warning" and pw2["strike"] == 2 and pw2["max_strikes"] == 3

                clock_now[0] = 2008.0
                pws.send_json({"type": "proctor_event", "code": "FACE_ABSENT", "duration_ms": 3500})
                p_term = pws.receive_json()
                assert p_term["type"] == "session_terminated"
                assert p_term["strike"] == 3 and p_term["max_strikes"] == 3
                assert p_term["terminated_for_malpractice"] is True
                assert p_term["reported_to_recruiter"] is False

                p_closed = False
                try:
                    pws.receive_json()
                except WebSocketDisconnect:
                    p_closed = True
                assert p_closed

            with TestSessionLocal() as db:
                assert db.get(InterviewSession, practice_sid) is None
                all_s1 = list(
                    db.scalars(
                        select(InterviewSession).where(
                            InterviewSession.candidate_id == "RES-PROCTOR-001"
                        )
                    ).all()
                )
                assert len(all_s1) == 1 and all_s1[0].id == official_sid

            # --------------------------------------------------------------
            # 4. RBAC Privacy Verification
            # --------------------------------------------------------------
            rec_list = client.get("/api/dashboard/candidates", headers=rec_a_hdr).json()
            by_cid = {row["candidate_id"]: row for row in rec_list}
            assert by_cid["RES-PROCTOR-001"]["terminated_for_malpractice"] is True
            assert by_cid["RES-PROCTOR-001"]["proctor_alert_count"] == 2
            assert by_cid["RES-PROCTOR-002"]["terminated_for_malpractice"] is True
            assert by_cid["RES-PROCTOR-002"]["proctor_verdict"] == "TERMINATED_MALPRACTICE"
            assert by_cid["RES-PROCTOR-002"]["proctor_alert_count"] == 3  # PROCTOR_UNAVAILABLE excluded

            rec_detail_2 = client.get(
                "/api/dashboard/candidate/RES-PROCTOR-002", headers=rec_a_hdr
            ).json()
            assert rec_detail_2["terminated_for_malpractice"] is True
            assert rec_detail_2["proctor_summary"]["total_strikes"] == 3

            rec_hist_2 = client.get(
                "/api/interview/history/RES-PROCTOR-002", headers=rec_a_hdr
            ).json()
            assert rec_hist_2["terminated_for_malpractice"] is True
            assert len(rec_hist_2["proctor_events"]) == 4

            # Student querying their own endpoints receives None / [] / False
            stu_detail = client.get(
                "/api/dashboard/candidate/RES-PROCTOR-001", headers=stu_hdr
            ).json()
            assert stu_detail["proctor_integrity_score"] is None
            assert stu_detail["proctor_summary"] is None
            assert stu_detail["proctor_events"] == []
            assert stu_detail["terminated_for_malpractice"] is False

            stu_hist = client.get(
                "/api/interview/history/RES-PROCTOR-002", headers=stu2_hdr
            ).json()
            assert stu_hist["proctor_integrity_score"] is None
            assert stu_hist["proctor_summary"] is None
            assert stu_hist["proctor_events"] == []
            assert stu_hist["terminated_for_malpractice"] is False

            # Unauthorized Recruiter B receives 403
            assert (
                client.get(
                    "/api/dashboard/candidate/RES-PROCTOR-002", headers=rec_b_hdr
                ).status_code
                == 403
            )
            assert (
                client.get(
                    "/api/interview/history/RES-PROCTOR-002", headers=rec_b_hdr
                ).status_code
                == 403
            )

    finally:
        voice_session_mod.generate_interview_question = orig_gen
        voice_session_mod.evaluate_candidate_response = orig_eval
        interview_router_mod.synthesize_speech_b64 = orig_tts
        interview_router_mod.create_voice_controller = orig_factory
        test_engine.dispose()
        try:
            sqlite_path.unlink(missing_ok=True)
            Path(tmp_dir).rmdir()
        except OSError:
            pass

    print("ALL PHASE 16.1 VERIFICATION CHECKS PASSED!")


if __name__ == "__main__":
    run_verification()
