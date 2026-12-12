"""Phase 15.1 verification: Demo/Live sandbox isolation & multi-tenant recruiter job drives.

Runs against an isolated temporary SQLite database (no Neon mutations).
Run from backend/:
    ./venv/Scripts/python.exe verify_phase15_1.py
"""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

# Ensure DATABASE_URL is defined before importing app.database
os.environ.setdefault("DATABASE_URL", "sqlite:///./_unused_placeholder.db")

import app.database as db_mod
import app.routers.interview_router as interview_router_mod
from app.db_models import Candidate, JobApplication, MarketCurriculumBenchmark, VerifiedSkill
from app.services.auth_service import decode_access_token


def run_verification() -> None:
    tmp_dir = tempfile.mkdtemp(prefix="sp_phase15_1_")
    sqlite_path = Path(tmp_dir) / "phase15_1_test.db"
    test_engine = create_engine(
        f"sqlite:///{sqlite_path}",
        connect_args={"check_same_thread": False},
    )
    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    # Swap engine/SessionLocal before calling init_db() and TestClient lifespan
    db_mod.engine = test_engine
    db_mod.SessionLocal = TestSessionLocal
    interview_router_mod.SessionLocal = TestSessionLocal

    db_mod.init_db()

    # Seed two showcase demo candidates (technical & behavioral) into the isolated test DB
    with TestSessionLocal() as db:
        demo_c1 = Candidate(
            id="JDS-DEMO-001",
            name="Aarav Demo Tech",
            dataset_source="technical",
            target_role="Backend AI Engineer",
            suitability_score=88.5,
            authenticity_score=96.0,
            is_demo=True,
        )
        demo_c2 = Candidate(
            id="SDS-DEMO-002",
            name="Meera Demo Frontend",
            dataset_source="behavioral",
            target_role="Full-Stack Developer",
            suitability_score=84.0,
            authenticity_score=94.0,
            is_demo=True,
        )
        db.add_all(
            [
                demo_c1,
                demo_c2,
                VerifiedSkill(
                    candidate_id="JDS-DEMO-001",
                    skill_name="Python",
                    category="Backend",
                    score=4.5,
                    source="github_pr",
                    is_verified=True,
                ),
                VerifiedSkill(
                    candidate_id="SDS-DEMO-002",
                    skill_name="React",
                    category="Frontend",
                    score=4.2,
                    source="resume_claim",
                    is_verified=False,
                ),
                MarketCurriculumBenchmark(
                    target_role="Backend AI Engineer",
                    skill_name="Python",
                    category="Backend",
                    market_demand=96,
                    in_syllabus=True,
                    syllabus_topic="Programming",
                    is_demo=True,
                ),
            ]
        )
        db.commit()

    # Re-run demo sandbox seed so showcase candidates are linked to APEX-AI26 / APEX-FS26
    from app.services.demo_seed import seed_demo_sandbox

    with TestSessionLocal() as db:
        seed_result = seed_demo_sandbox(db)
        assert seed_result["linked_applications"] == 2, f"Expected 2 linked demo apps, got {seed_result}"

    from app.main import app

    with TestClient(app) as client:
        # ------------------------------------------------------------------
        # 1. Demo Login & JWT Claims + Demo Showcase Isolation
        # ------------------------------------------------------------------
        demo_rec_login = client.post(
            "/api/auth/login",
            json={"email": "recruiter@skillproof.dev", "password": "SkillProof123!"},
        )
        assert demo_rec_login.status_code == 200, demo_rec_login.text
        demo_rec_body = demo_rec_login.json()
        assert demo_rec_body["user"]["is_demo"] is True
        demo_rec_token = demo_rec_body["access_token"]
        assert decode_access_token(demo_rec_token)["is_demo"] is True
        demo_rec_hdr = {"Authorization": f"Bearer {demo_rec_token}"}

        demo_stu_login = client.post(
            "/api/auth/login",
            json={"email": "student@skillproof.dev", "password": "SkillProof123!"},
        )
        assert demo_stu_login.status_code == 200
        demo_stu_body = demo_stu_login.json()
        assert demo_stu_body["user"]["is_demo"] is True
        demo_stu_hdr = {"Authorization": f"Bearer {demo_stu_body['access_token']}"}

        # Demo recruiter sees both seeded drives & demo candidates
        demo_drives = client.get("/api/drives", headers=demo_rec_hdr)
        assert demo_drives.status_code == 200
        demo_drive_codes = {d["invite_code"]: d for d in demo_drives.json()}
        assert "APEX-AI26" in demo_drive_codes and "APEX-FS26" in demo_drive_codes
        assert demo_drive_codes["APEX-AI26"]["applicant_count"] >= 1
        assert demo_drive_codes["APEX-FS26"]["applicant_count"] >= 1

        demo_cands = client.get("/api/dashboard/candidates", headers=demo_rec_hdr)
        assert demo_cands.status_code == 200
        demo_cand_ids = {c["candidate_id"] for c in demo_cands.json()}
        assert demo_cand_ids == {"JDS-DEMO-001", "SDS-DEMO-002"}

        # ------------------------------------------------------------------
        # 2. Real User Signups (is_demo=False) & Clean Sandbox
        # ------------------------------------------------------------------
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
            assert data["user"]["is_demo"] is False
            claims = decode_access_token(data["access_token"])
            assert claims["is_demo"] is False
            me = client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {data['access_token']}"},
            )
            assert me.status_code == 200
            assert me.json()["is_demo"] is False
            return data["access_token"], data["user"]

        rec_a_tok, rec_a_user = signup(
            "recruiter.a@acmecorp.io", "Recruiter Alpha", "recruiter", "Acme Corp"
        )
        rec_b_tok, rec_b_user = signup(
            "recruiter.b@betalabs.io", "Recruiter Beta", "recruiter", "Beta Labs"
        )
        stu_1_tok, stu_1_user = signup(
            "student1@realuniv.edu", "Real Student One", "student", "Real Univ"
        )
        stu_2_tok, stu_2_user = signup(
            "student2@realuniv.edu", "Real Student Two", "student", "Real Univ"
        )
        uni_tok, _ = signup(
            "dean@realuniv.edu", "Real Dean", "university", "Real Univ"
        )

        rec_a_hdr = {"Authorization": f"Bearer {rec_a_tok}"}
        rec_b_hdr = {"Authorization": f"Bearer {rec_b_tok}"}
        stu_1_hdr = {"Authorization": f"Bearer {stu_1_tok}"}
        stu_2_hdr = {"Authorization": f"Bearer {stu_2_tok}"}
        uni_hdr = {"Authorization": f"Bearer {uni_tok}"}

        # Brand-new Real Recruiter sees 0 candidates & 0 drives (zero bleed from demo!)
        assert client.get("/api/dashboard/candidates", headers=rec_a_hdr).json() == []
        assert client.get("/api/drives", headers=rec_a_hdr).json() == []

        # Student with NO resume profile gets 400 when applying
        no_profile_apply = client.post(
            "/api/drives/apply",
            headers=stu_1_hdr,
            json={"invite_code": "APEX-AI26"},
        )
        assert no_profile_apply.status_code == 400

        # Create real candidate profiles owned by Real Student 1 and Real Student 2 (is_demo=False)
        with TestSessionLocal() as db:
            s1_cand = Candidate(
                id="RES-REAL-001",
                owner_user_id=stu_1_user["id"],
                name="Real Student One",
                dataset_source="resume_upload",
                target_role="AI Platform Engineer",
                suitability_score=82.0,
                authenticity_score=95.0,
                is_demo=False,
            )
            s2_cand = Candidate(
                id="RES-REAL-002",
                owner_user_id=stu_2_user["id"],
                name="Real Student Two",
                dataset_source="resume_upload",
                target_role="Frontend Systems Engineer",
                suitability_score=79.5,
                authenticity_score=91.0,
                is_demo=False,
            )
            db.add_all(
                [
                    s1_cand,
                    s2_cand,
                    VerifiedSkill(
                        candidate_id="RES-REAL-001",
                        skill_name="FastAPI",
                        category="Backend",
                        score=4.3,
                        source="resume_claim",
                        is_verified=False,
                    ),
                    VerifiedSkill(
                        candidate_id="RES-REAL-002",
                        skill_name="TypeScript",
                        category="Frontend",
                        score=4.1,
                        source="resume_claim",
                        is_verified=False,
                    ),
                ]
            )
            db.commit()

        # Real Student 1 cannot see or apply to Demo drives
        real_stu_drives_before = client.get("/api/drives", headers=stu_1_hdr).json()
        assert all(d["invite_code"] not in ("APEX-AI26", "APEX-FS26") for d in real_stu_drives_before)
        cross_demo_apply = client.post(
            "/api/drives/apply",
            headers=stu_1_hdr,
            json={"invite_code": "APEX-AI26"},
        )
        assert cross_demo_apply.status_code == 404

        # Demo Recruiter cannot view Real Student's dossier (403)
        assert (
            client.get("/api/dashboard/candidate/RES-REAL-001", headers=demo_rec_hdr).status_code
            == 403
        )

        # Real University sees ONLY real candidates (2) and 0 demo benchmarks
        uni_gap = client.get("/api/dashboard/university/curriculum-gap", headers=uni_hdr)
        assert uni_gap.status_code == 200
        assert uni_gap.json()["summary"]["total_candidates"] == 2
        assert uni_gap.json()["summary"]["total_benchmarks"] == 0

        # ------------------------------------------------------------------
        # 3. Cross-Recruiter Multi-Tenant Drive & Applicant Isolation
        # ------------------------------------------------------------------
        # Students cannot create drives
        assert (
            client.post(
                "/api/drives",
                headers=stu_1_hdr,
                json={"title": "Unauthorized Drive"},
            ).status_code
            == 403
        )

        drv_a_resp = client.post(
            "/api/drives",
            headers=rec_a_hdr,
            json={
                "company_name": "Acme Corp",
                "title": "Acme Backend AI Engineer",
                "required_skills": ["Python", "FastAPI", "PostgreSQL"],
            },
        )
        assert drv_a_resp.status_code == 201, drv_a_resp.text
        drv_a = drv_a_resp.json()
        assert drv_a["is_demo"] is False
        assert drv_a["invite_code"].startswith("SP-")

        drv_b_resp = client.post(
            "/api/drives",
            headers=rec_b_hdr,
            json={
                "company_name": "Beta Labs",
                "title": "Beta Frontend Engineer",
                "required_skills": ["TypeScript", "React"],
            },
        )
        assert drv_b_resp.status_code == 201, drv_b_resp.text
        drv_b = drv_b_resp.json()

        # Demo Student cannot see or apply to Real Recruiter A's drive
        demo_stu_drives = client.get("/api/drives", headers=demo_stu_hdr).json()
        assert all(d["id"] != drv_a["id"] for d in demo_stu_drives)
        # Seed a candidate for demo student to test cross-scope apply -> 404
        with TestSessionLocal() as db:
            db.add(
                Candidate(
                    id="RES-DEMO-STU",
                    owner_user_id=demo_stu_body["user"]["id"],
                    name="Demo Student Profile",
                    dataset_source="resume_upload",
                    target_role="Backend Engineer",
                    is_demo=True,
                )
            )
            db.commit()
        assert (
            client.post(
                "/api/drives/apply",
                headers=demo_stu_hdr,
                json={"invite_code": drv_a["invite_code"]},
            ).status_code
            == 404
        )

        # Student 1 applies to Recruiter A's drive via invite_code
        apply_1 = client.post(
            "/api/drives/apply",
            headers=stu_1_hdr,
            json={"invite_code": drv_a["invite_code"].lower()},
        )
        assert apply_1.status_code == 200, apply_1.text
        assert apply_1.json()["already_applied"] is False
        assert apply_1.json()["status"] == "applied"

        # Student 2 applies to Recruiter B's drive via invite_code
        apply_2 = client.post(
            "/api/drives/apply",
            headers=stu_2_hdr,
            json={"invite_code": drv_b["invite_code"]},
        )
        assert apply_2.status_code == 200, apply_2.text

        # Idempotent re-apply check + invalid invite code check
        reapply_1 = client.post(
            "/api/drives/apply",
            headers=stu_1_hdr,
            json={"invite_code": drv_a["invite_code"]},
        )
        assert reapply_1.status_code == 200
        assert reapply_1.json()["already_applied"] is True
        with TestSessionLocal() as db:
            app_count = db.scalar(
                select(func.count(JobApplication.id)).where(
                    JobApplication.drive_id == drv_a["id"],
                    JobApplication.candidate_id == "RES-REAL-001",
                )
            )
            assert app_count == 1, f"Duplicate application created: {app_count}"

        assert (
            client.post(
                "/api/drives/apply",
                headers=stu_1_hdr,
                json={"invite_code": "INVALID-CODE-999"},
            ).status_code
            == 404
        )

        # Recruiter A sees ONLY Student 1; 403 on Student 2 dossier/graph/gap/history/decision
        rec_a_cands = client.get("/api/dashboard/candidates", headers=rec_a_hdr).json()
        assert [c["candidate_id"] for c in rec_a_cands] == ["RES-REAL-001"]
        assert rec_a_cands[0]["applied_drive_id"] == drv_a["id"]
        assert rec_a_cands[0]["application_status"] == "applied"
        assert (
            client.get(
                f"/api/dashboard/candidates?drive_id={drv_b['id']}", headers=rec_a_hdr
            ).status_code
            == 403
        )
        assert (
            client.get("/api/dashboard/candidate/RES-REAL-002", headers=rec_a_hdr).status_code
            == 403
        )
        assert (
            client.get("/api/dashboard/graph/RES-REAL-002", headers=rec_a_hdr).status_code
            == 403
        )
        assert (
            client.get("/api/dashboard/gap/RES-REAL-002", headers=rec_a_hdr).status_code
            == 403
        )
        assert (
            client.get("/api/interview/history/RES-REAL-002", headers=rec_a_hdr).status_code
            == 403
        )
        assert (
            client.patch(
                "/api/recruiter/candidates/RES-REAL-002/decision",
                headers=rec_a_hdr,
                json={"decision": "SHORTLISTED"},
            ).status_code
            == 403
        )

        # Recruiter B sees ONLY Student 2; 403 on Student 1 dossier/graph/gap/history
        rec_b_cands = client.get("/api/dashboard/candidates", headers=rec_b_hdr).json()
        assert [c["candidate_id"] for c in rec_b_cands] == ["RES-REAL-002"]
        assert (
            client.get("/api/dashboard/candidate/RES-REAL-001", headers=rec_b_hdr).status_code
            == 403
        )
        assert (
            client.get("/api/dashboard/graph/RES-REAL-001", headers=rec_b_hdr).status_code
            == 403
        )

        # Recruiter A shortlists Student 1 on Drive A; Recruiter B cannot patch Drive A
        patch_s1 = client.patch(
            f"/api/drives/{drv_a['id']}/applications/RES-REAL-001",
            headers=rec_a_hdr,
            json={"status": "shortlisted", "recruiter_notes": "Strong FastAPI depth"},
        )
        assert patch_s1.status_code == 200, patch_s1.text
        assert patch_s1.json()["status"] == "shortlisted"
        assert patch_s1.json()["recruiter_notes"] == "Strong FastAPI depth"

        assert (
            client.patch(
                f"/api/drives/{drv_a['id']}",
                headers=rec_b_hdr,
                json={"title": "Hijacked"},
            ).status_code
            == 403
        )
        assert (
            client.patch(
                f"/api/drives/{drv_a['id']}/applications/RES-REAL-001",
                headers=rec_b_hdr,
                json={"status": "rejected"},
            ).status_code
            == 403
        )

        # Student 1's my-applications reflects shortlisted status without leaking recruiter_notes
        my_apps = client.get("/api/drives/my-applications", headers=stu_1_hdr)
        assert my_apps.status_code == 200
        assert len(my_apps.json()) == 1
        assert my_apps.json()[0]["status"] == "shortlisted"
        assert "recruiter_notes" not in my_apps.json()[0]

        # Closed drive blocks new applications
        close_b = client.patch(
            f"/api/drives/{drv_b['id']}",
            headers=rec_b_hdr,
            json={"is_active": False},
        )
        assert close_b.status_code == 200
        assert close_b.json()["is_active"] is False
        assert (
            client.post(
                "/api/drives/apply",
                headers=stu_1_hdr,
                json={"drive_id": drv_b["id"]},
            ).status_code
            == 400
        )

        # Student 1 also applies to a newly reopened Drive B -> shared applicant isolation check
        reopen_b = client.patch(
            f"/api/drives/{drv_b['id']}",
            headers=rec_b_hdr,
            json={"is_active": True},
        )
        assert reopen_b.status_code == 200
        shared_apply = client.post(
            "/api/drives/apply",
            headers=stu_1_hdr,
            json={"invite_code": drv_b["invite_code"]},
        )
        assert shared_apply.status_code == 200

        # Recruiter A sees shortlisted + notes; Recruiter B sees applied + None notes for SAME candidate
        rec_a_s1 = client.get("/api/dashboard/candidate/RES-REAL-001", headers=rec_a_hdr)
        assert rec_a_s1.status_code == 200
        assert rec_a_s1.json()["application_status"] == "shortlisted"
        assert rec_a_s1.json()["recruiter_notes"] == "Strong FastAPI depth"

        rec_b_s1 = client.get(
            f"/api/dashboard/candidate/RES-REAL-001?drive_id={drv_b['id']}",
            headers=rec_b_hdr,
        )
        assert rec_b_s1.status_code == 200
        assert rec_b_s1.json()["application_status"] == "applied"
        assert rec_b_s1.json()["recruiter_notes"] is None
        assert client.get("/api/dashboard/graph/RES-REAL-001", headers=rec_a_hdr).status_code == 200
        assert client.get("/api/dashboard/gap/RES-REAL-001", headers=rec_a_hdr).status_code == 200
        assert client.get("/api/interview/history/RES-REAL-001", headers=rec_a_hdr).status_code == 200

        # Real University ingests 'Python' benchmark (same skill name as Demo) -> zero conflict & zero bleed
        job_ingest = client.post(
            "/api/ingest/jobs",
            headers=uni_hdr,
            json={
                "target_role": "AI Engineer",
                "skill_demands": [{"skill_name": "Python", "category": "Backend", "market_demand": 99}],
            },
        )
        assert job_ingest.status_code == 200, job_ingest.text
        uni_gap_after = client.get("/api/dashboard/university/curriculum-gap", headers=uni_hdr).json()
        assert uni_gap_after["summary"]["total_benchmarks"] == 1
        assert uni_gap_after["items"][0]["market_demand"] == 99

        demo_uni_login = client.post(
            "/api/auth/login",
            json={"email": "university@skillproof.dev", "password": "SkillProof123!"},
        )
        assert demo_uni_login.status_code == 200
        demo_uni_hdr = {"Authorization": f"Bearer {demo_uni_login.json()['access_token']}"}
        demo_uni_gap = client.get("/api/dashboard/university/curriculum-gap", headers=demo_uni_hdr).json()
        assert demo_uni_gap["summary"]["total_candidates"] == 3
        assert demo_uni_gap["items"][0]["market_demand"] == 96

        # ------------------------------------------------------------------
        # 4. Per-Recruiter Audit Policy Isolation
        # ------------------------------------------------------------------
        pol_a_upd = client.put(
            "/api/recruiter/audit-policy",
            headers=rec_a_hdr,
            json={
                "drive_id": drv_a["id"],
                "policy_name": "Acme Strict Audit",
                "base_question_count": 11,
                "duration_minutes": 22,
                "trap_strictness": "strict",
            },
        )
        assert pol_a_upd.status_code == 200, pol_a_upd.text
        assert pol_a_upd.json()["base_question_count"] == 11
        assert pol_a_upd.json()["trap_strictness"] == "strict"

        # Recruiter B is completely unaffected!
        pol_b_get = client.get("/api/interview/policy", headers=rec_b_hdr)
        assert pol_b_get.status_code == 200
        assert pol_b_get.json()["base_question_count"] == 8
        assert pol_b_get.json()["trap_strictness"] == "standard"

        # Student querying with drive_id resolves Recruiter A's policy; without drive_id gets default
        stu_pol_drive = client.get(
            f"/api/interview/policy?drive_id={drv_a['id']}&candidate_id=RES-REAL-001",
            headers=stu_1_hdr,
        )
        assert stu_pol_drive.status_code == 200
        assert stu_pol_drive.json()["base_question_count"] == 11
        assert stu_pol_drive.json()["trap_strictness"] == "strict"

        stu_pol_default = client.get(
            "/api/interview/policy?candidate_id=RES-REAL-001",
            headers=stu_1_hdr,
        )
        assert stu_pol_default.status_code == 200
        assert stu_pol_default.json()["base_question_count"] == 8
        assert stu_pol_default.json()["trap_strictness"] == "standard"

    test_engine.dispose()
    try:
        sqlite_path.unlink(missing_ok=True)
        Path(tmp_dir).rmdir()
    except OSError:
        pass
    print("ALL PHASE 15.1 VERIFICATION CHECKS PASSED!")


if __name__ == "__main__":
    run_verification()
