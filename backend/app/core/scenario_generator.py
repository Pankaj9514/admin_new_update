from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

import requests

from app.core.config import settings


@dataclass
class ScenarioGenerationInput:
    scenario_title: str
    industry: str
    role_practiced: str
    difficulty: str
    situation_description: str
    system_prompt_hint: str
    category_name: str
    tenant_id: int


def _normalize_difficulty(value: str) -> str:
    normalized = (value or "").strip().lower().replace("_", " ")
    if normalized in {"easy", "medium", "hard"}:
        return normalized.title()
    if normalized in {"enable all", "all", "adaptive"}:
        return "Enable All"
    return "Medium"


def _extract_json_object(text: str) -> dict[str, Any] | None:
    if not text:
        return None

    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL | re.IGNORECASE)
    candidate = fenced.group(1) if fenced else text

    start = candidate.find("{")
    end = candidate.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None

    snippet = candidate[start : end + 1]
    try:
        parsed = json.loads(snippet)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def _extract_response_text(data: dict[str, Any]) -> str:
    output_text = str(data.get("output_text") or "")
    if output_text:
        return output_text

    output = data.get("output")
    if not isinstance(output, list):
        return ""

    parts: list[str] = []
    for item in output:
        if not isinstance(item, dict):
            continue
        content = item.get("content")
        if not isinstance(content, list):
            continue
        for content_part in content:
            if not isinstance(content_part, dict):
                continue
            maybe_text = content_part.get("text")
            if isinstance(maybe_text, str):
                parts.append(maybe_text)
    return "\n".join(parts)


def _fallback(payload: ScenarioGenerationInput) -> dict[str, Any]:
    difficulty = _normalize_difficulty(payload.difficulty)
    scenario_title = (payload.scenario_title or "Scenario").strip()[:120]
    industry = (payload.industry or "General").strip()[:80]
    role = (payload.role_practiced or "Professional").strip()[:80]
    category_name = (payload.category_name or "Roleplay").strip()[:80]
    situation = (payload.situation_description or "").strip()[:500]

    system_prompt = (
        f"You are an expert roleplay simulator for {industry}.\n"
        f"Role under practice: {role}.\n"
        f"Difficulty: {difficulty}.\n"
        f"Category: {category_name}.\n"
        "Objectives: ask realistic follow-up questions, evaluate clarity, empathy, and structure.\n"
        "Constraints: keep one question at a time, avoid unsafe advice, stay within business context.\n"
        "Scoring rubric: communication clarity, domain correctness, confidence, and action orientation."
    )[:1000]

    sample_question = (
        f"As a {role} in {industry}, what is your next best step in this situation: "
        f"\"{situation[:180]}\"?"
    )[:300]

    return {
        "scenario_title": scenario_title,
        "situation_description": situation,
        "system_prompt": system_prompt,
        "sample_question": sample_question,
        "used_ai": False,
        "provider": "fallback",
    }


def _call_openai(payload: ScenarioGenerationInput) -> dict[str, Any] | None:
    api_key = (settings.OPENAI_API_KEY or "").strip()
    if not api_key:
        return None

    model = (settings.OPENAI_MODEL or "gpt-4o-mini").strip()
    base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
    timeout = max(10, int(settings.OPENAI_TIMEOUT_SECONDS or 45))
    difficulty = _normalize_difficulty(payload.difficulty)

    instructions = (
        "Return strict JSON only with keys: scenario_title, situation_description, system_prompt, sample_question. "
        "Constraints: scenario_title <= 120 chars, situation_description <= 500 chars, "
        "system_prompt <= 1000 chars, sample_question <= 300 chars."
    )

    req_body = {
        "model": model,
        "temperature": 0.4,
        "input": [
            {
                "role": "system",
                "content": [
                    {
                        "type": "input_text",
                        "text": (
                            "You are a university roleplay scenario design assistant. "
                            "Produce concise, practical, and safe content. Output JSON only."
                        ),
                    }
                ],
            },
            {
                "role": "user",
                "content": [
                    {
                        "type": "input_text",
                        "text": (
                            f"tenant_id={payload.tenant_id}\n"
                            f"scenario_title={payload.scenario_title}\n"
                            f"industry={payload.industry}\n"
                            f"role_practiced={payload.role_practiced}\n"
                            f"difficulty={difficulty}\n"
                            f"category_name={payload.category_name}\n"
                            f"situation_description={payload.situation_description}\n"
                            f"system_prompt_hint={payload.system_prompt_hint}\n\n"
                            f"{instructions}"
                        ),
                    }
                ],
            },
        ],
    }

    try:
        response = requests.post(
            f"{base_url}/responses",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=req_body,
            timeout=timeout,
        )
        if response.status_code >= 400:
            return None

        body = response.json()
        if not isinstance(body, dict):
            return None

        text = _extract_response_text(body)
        return _extract_json_object(text)
    except Exception:
        return None


def generate_scenario(payload: ScenarioGenerationInput) -> dict[str, Any]:
    fallback = _fallback(payload)
    ai_raw = _call_openai(payload)
    if not isinstance(ai_raw, dict):
        return fallback

    scenario_title = str(ai_raw.get("scenario_title") or fallback["scenario_title"]).strip()[:120]
    situation_description = str(ai_raw.get("situation_description") or fallback["situation_description"]).strip()[:500]
    system_prompt = str(ai_raw.get("system_prompt") or fallback["system_prompt"]).strip()[:1000]
    sample_question = str(ai_raw.get("sample_question") or fallback["sample_question"]).strip()[:300]

    return {
        "scenario_title": scenario_title or fallback["scenario_title"],
        "situation_description": situation_description or fallback["situation_description"],
        "system_prompt": system_prompt or fallback["system_prompt"],
        "sample_question": sample_question or fallback["sample_question"],
        "used_ai": True,
        "provider": "openai",
    }
