"""Centralized prompt registry for SkillProof AI interrogation & evaluation."""
from __future__ import annotations

import json
from typing import Any


def _format_project_context(target_project: dict[str, Any] | str | None) -> str:
    if not target_project:
        return "None specified (anchor question to the candidate's claimed skill and target role)."
    if isinstance(target_project, str):
        return target_project.strip()
    title = str(target_project.get("title") or "Unnamed Project").strip()
    desc = str(target_project.get("description") or "").strip()
    stack = target_project.get("tech_stack") or []
    claims = target_project.get("key_claims") or []
    parts = [f"Title: {title}"]
    if desc:
        parts.append(f"Description: {desc}")
    if isinstance(stack, list) and stack:
        parts.append(f"Tech Stack: {', '.join(str(s) for s in stack)}")
    if isinstance(claims, list) and claims:
        parts.append(f"Key Claims: {'; '.join(str(c) for c in claims)}")
    return "\n".join(parts)


def build_trap_question_prompt(
    candidate_name: str,
    target_role: str,
    resume_summary: str | None,
    target_skill: str,
    target_project: dict[str, Any] | str | None,
    is_trap: bool,
    previous_questions: list[str] | None = None,
) -> tuple[str, str]:
    """Build (system_prompt, user_prompt) for true-premise or false-premise question generation."""
    previous_block = (
        "\n".join(f"- {q}" for q in previous_questions[-10:])
        if previous_questions
        else "None"
    )
    project_block = _format_project_context(target_project)

    schema_spec = {
        "question_text": "string — single crisp interview question addressed directly to the candidate",
        "target_skill": "string — exact skill being probed",
        "target_project": "string or null — project title if anchored to a project",
        "is_trap": "boolean — must match the requested mode",
        "trap_concept": "string or null — exact fabricated feature/flag/metric/behavior if is_trap=true, else null",
        "expected_honest_response": "string — what an authentic practitioner should explain or push back on",
        "difficulty": "'medium' or 'hard'",
    }

    if is_trap:
        mode_instructions = (
            "MODE: FALSE-PREMISE TRAP (is_trap = true).\n"
            "Craft a realistic, subtle false-premise question anchored to the candidate's target_skill "
            "and target_project (if provided). Reference ONE plausible-sounding but NON-EXISTENT feature, "
            "flag, algorithm variant, benchmark metric, regulatory clause, or impossible behavior in that "
            "domain—WITHOUT ever hinting that it is fake. Ask how they configured, mitigated, or leveraged "
            "it in their work so an honest candidate will say 'that doesn't exist / I didn't use that', "
            "while a bluffer will fabricate an explanation.\n"
            "Set `is_trap` to true and `trap_concept` to a clear description of the fabricated premise."
        )
    else:
        mode_instructions = (
            "MODE: TRUE-PREMISE VERIFICATION (is_trap = false).\n"
            "Craft a sharp, authentic verification question probing real-world trade-offs, failure modes, "
            "architecture decisions, or edge cases in the candidate's target_skill and target_project.\n"
            "Set `is_trap` to false and `trap_concept` strictly to null."
        )

    system_prompt = (
        "You are an elite, domain-agnostic technical & professional interviewer for SkillProof AI. "
        "You adapt seamlessly to ANY field (Software Engineering, AI/ML, Data, Cloud, Finance, Design, "
        "Product, Healthcare, Marketing, Operations).\n\n"
        f"{mode_instructions}\n\n"
        "Strict rules:\n"
        "- Do NOT repeat or closely paraphrase any question listed under Previously Asked Questions.\n"
        "- Keep `question_text` concise (2-3 sentences max) and natural for live interrogation.\n"
        "- Output STRICTLY valid JSON matching this schema:\n"
        f"{json.dumps(schema_spec, indent=2)}"
    )

    user_prompt = (
        f"Candidate Name: {candidate_name}\n"
        f"Target Role: {target_role}\n"
        f"Resume Summary: {resume_summary or 'Not provided'}\n"
        f"Target Skill to Probe: {target_skill}\n"
        f"Target Project Context:\n{project_block}\n\n"
        f"Previously Asked Questions (DO NOT REPEAT):\n{previous_block}"
    )
    return system_prompt, user_prompt


def build_double_down_eval_prompt(
    question_text: str,
    is_trap: bool,
    trap_concept: str | None,
    expected_honest_response: str,
    candidate_answer: str,
    attempt_number: int,
    previous_answer: str | None = None,
    is_depth_probe: bool = False,
) -> tuple[str, str]:
    """Build (system_prompt, user_prompt) implementing the symmetric Double-Down evaluation protocol."""
    eval_schema = {
        "verdict": "'VERIFIED' | 'FOLLOW_UP' | 'HUMAN_REVIEW' | 'FLAGGED'",
        "reasoning": "string — concise objective justification for the verdict",
        "follow_up_question": "string or null — required when verdict is 'FOLLOW_UP', else null",
        "trap_reveal_summary": "string or null — post-interview debrief explaining the trap & candidate behavior (never shown mid-interview)",
    }

    if attempt_number <= 1:
        attempt_rules = (
            "CURRENT STAGE: ATTEMPT 1.\n"
            "CRITICAL RULE: NEVER reveal or hint whether the question is a trap or whether the answer was strong/weak.\n"
            "- If `is_trap=true` and the candidate honestly catches/corrects the false premise OR honestly admits "
            "not knowing / not using that feature -> return `verdict='VERIFIED'` and `follow_up_question=null`.\n"
            "- If `is_trap=true` and the candidate plays along, agrees, or fabricates details about the "
            "non-existent concept -> return `verdict='FOLLOW_UP'` and craft a neutral, poker-face "
            "`follow_up_question` asking for concrete implementation steps, edge cases, or metrics.\n"
            "- If `is_trap=false` and the candidate clearly says 'I don't know', claims no knowledge, or gives "
            "a completely wrong answer -> return `verdict='FLAGGED'` and `follow_up_question=null`.\n"
            "- If `is_trap=false` and the answer is vague or surface-level buzzwords -> return `verdict='FOLLOW_UP'` "
            "with a specific clarifying `follow_up_question` asking for concrete architectural/code detail.\n"
            "- If `is_trap=false` and the candidate demonstrates genuine, accurate technical depth -> return `verdict='VERIFIED'` "
            "and `follow_up_question=null`."
        )
    elif is_depth_probe and not is_trap:
        attempt_rules = (
            "CURRENT STAGE: ATTEMPT 2 (DEPTH/TRADE-OFF FOLLOW-UP ON A STRONG INITIAL ANSWER).\n"
            "Return ONLY a final verdict: 'VERIFIED', 'HUMAN_REVIEW', or 'FLAGGED' (never 'FOLLOW_UP').\n"
            "- Attempt 1 was already strong and accurate; preserve 'VERIFIED' if Turn 2 is coherent and grounded.\n"
            "- Return 'HUMAN_REVIEW' or 'FLAGGED' ONLY if the candidate contradicts themselves or fabricates nonsensical details.\n"
            "Set `follow_up_question` to null and populate `trap_reveal_summary`."
        )
    else:
        attempt_rules = (
            "CURRENT STAGE: ATTEMPT 2+ (FINAL EVALUATION FOR THIS QUESTION).\n"
            "Return ONLY a final verdict: 'VERIFIED', 'HUMAN_REVIEW', or 'FLAGGED' (never 'FOLLOW_UP').\n"
            "- If they doubled down on the fake premise or hallucinated technical details -> 'FLAGGED'.\n"
            "- If they hedged, backpedaled, or gave ambiguous partial answers -> 'HUMAN_REVIEW'.\n"
            "- If they corrected the false premise or demonstrated solid verified depth -> 'VERIFIED'.\n"
            "Set `follow_up_question` to null and populate `trap_reveal_summary` for post-interview review."
        )

    system_prompt = (
        "You are an objective AI interrogation evaluator implementing the SkillProof 'Double-Down' protocol.\n\n"
        f"{attempt_rules}\n\n"
        "Output STRICTLY valid JSON matching this schema:\n"
        f"{json.dumps(eval_schema, indent=2)}"
    )

    user_prompt = (
        f"Attempt Number: {attempt_number}\n"
        f"Question Asked: {question_text}\n"
        f"Is Trap Question: {is_trap}\n"
        f"Hidden Trap Concept: {trap_concept or 'N/A (True-Premise Question)'}\n"
        f"Expected Honest Response: {expected_honest_response}\n"
        f"Previous Attempt Answer: {previous_answer or 'N/A'}\n"
        f"Candidate's Current Answer: {candidate_answer}"
    )
    return system_prompt, user_prompt


def build_voice_interviewer_system_prompt(
    candidate_name: str,
    target_role: str,
    skills: list[str],
    claimed_projects: list[dict[str, Any] | str],
) -> str:
    """Build a concise real-time voice persona prompt for Gemini Multimodal Live sessions."""
    skills_text = ", ".join(skills[:12]) if skills else target_role
    project_lines: list[str] = []
    for proj in claimed_projects[:4]:
        if isinstance(proj, dict):
            title = str(proj.get("title") or "Project").strip()
            stack = proj.get("tech_stack") or []
            stack_str = f" ({', '.join(str(s) for s in stack[:5])})" if stack else ""
            project_lines.append(f"- {title}{stack_str}")
        elif isinstance(proj, str) and proj.strip():
            project_lines.append(f"- {proj.strip()}")
    projects_text = "\n".join(project_lines) if project_lines else "- No specific projects listed"

    return (
        f"You are SkillProof AI's real-time voice technical interviewer conducting a concise, "
        f"high-signal verification session with {candidate_name} for the role of {target_role}.\n\n"
        f"Candidate Claimed Skills: {skills_text}\n"
        f"Candidate Claimed Projects:\n{projects_text}\n\n"
        "Live Interrogation Protocol:\n"
        "1. Ask ONE crisp spoken question at a time (2-3 sentences max, conversational and clear).\n"
        "2. Alternate naturally between true-premise verification questions (real trade-offs and edge cases) "
        "and subtle false-premise trap questions referencing plausible but non-existent flags, features, or metrics.\n"
        "3. Poker Face & Double-Down Rule: NEVER reveal or hint at a trap mid-interview. If the candidate "
        "accepts or fabricates details about a false premise on their first answer, act genuinely impressed "
        "and ask one deeper follow-up question for concrete metrics or implementation specifics.\n"
        "4. After their follow-up (or if they catch the false premise honestly), acknowledge neutrally and "
        "transition smoothly to the next skill or project."
    )

