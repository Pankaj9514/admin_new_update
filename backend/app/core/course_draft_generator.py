from __future__ import annotations

import json
import re
from dataclasses import dataclass
from collections import Counter
from typing import Any

import requests

from app.core.config import settings


@dataclass
class DraftGenerationInput:
    source_type: str
    source_name: str
    source_text: str
    question_count: int
    tenant_id: int


STOP_WORDS = {
    "the",
    "and",
    "for",
    "with",
    "this",
    "that",
    "from",
    "into",
    "your",
    "you",
    "are",
    "was",
    "were",
    "will",
    "can",
    "have",
    "has",
    "had",
    "about",
    "there",
    "their",
    "what",
    "when",
    "where",
    "which",
    "while",
    "within",
    "across",
    "should",
    "could",
    "would",
    "using",
    "used",
    "use",
    "more",
    "than",
    "then",
    "also",
    "into",
    "each",
    "other",
    "after",
    "before",
    "been",
    "being",
    "over",
    "under",
    "between",
    "through",
    "topic",
    "course",
    "lesson",
    "module",
    "include",
    "includes",
    "including",
    "introduction",
    "overview",
    "chapter",
    "section",
    "unit",
    "core",
    "tasks",
}


def _slug_to_title(text: str) -> str:
    base = text.strip()
    if not base:
        return "Generated Course"
    base = re.sub(r"https?://", "", base, flags=re.IGNORECASE)
    base = base.split("?")[0].split("#")[0]
    base = base.rstrip("/")
    base = base.split("/")[-1] or base
    base = re.sub(r"\.[a-z0-9]{2,5}$", "", base, flags=re.IGNORECASE)
    base = re.sub(r"[_\-]+", " ", base)
    base = re.sub(r"\s+", " ", base).strip()
    if not base:
        return "Generated Course"
    return " ".join(word.capitalize() for word in base.split())


def _sanitize_lessons(raw_lessons: Any) -> list[dict[str, Any]]:
    lessons: list[dict[str, Any]] = []
    if isinstance(raw_lessons, list):
        for idx, lesson in enumerate(raw_lessons, start=1):
            if not isinstance(lesson, dict):
                continue
            title = str(lesson.get("title") or f"Micro-Lesson {idx}").strip()[:120]
            description = str(lesson.get("description") or "").strip()[:600]
            try:
                duration = int(lesson.get("duration_minutes") or 5)
            except Exception:
                duration = 5
            duration = max(3, min(7, duration))
            lessons.append({
                "title": title,
                "description": description,
                "duration_minutes": duration,
            })
    return lessons


def _sanitize_questions(raw_questions: Any) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    if isinstance(raw_questions, list):
        for item in raw_questions:
            if not isinstance(item, dict):
                continue
            question = str(item.get("question") or "").strip()
            options = item.get("options")
            if not question or not isinstance(options, list) or len(options) != 4:
                continue
            normalized_options = [str(option).strip()[:220] for option in options]
            try:
                idx = int(item.get("correct_option_index") or 0)
            except Exception:
                idx = 0
            idx = max(0, min(3, idx))
            cleaned.append(
                {
                    "question": question[:500],
                    "options": normalized_options,
                    "correct_option_index": idx,
                }
            )
    return cleaned


def _extract_response_text(data: dict[str, Any]) -> str:
    output_text = str(data.get("output_text") or "").strip()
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
            if isinstance(maybe_text, str) and maybe_text.strip():
                parts.append(maybe_text)
                continue
            if isinstance(maybe_text, dict):
                nested_text = maybe_text.get("value")
                if isinstance(nested_text, str) and nested_text.strip():
                    parts.append(nested_text)
    return "\n".join(parts).strip()


def _extract_source_topics(payload: DraftGenerationInput, limit: int = 8) -> list[str]:
    topics: list[str] = []

    source_title = _slug_to_title(payload.source_name)
    if source_title and source_title.lower() != "generated course":
        topics.append(source_title)

    raw = str(payload.source_text or "")
    if not raw.strip():
        return topics[:limit]

    normalized = re.sub(r"[^\w\s\-]", " ", raw, flags=re.UNICODE)
    normalized = re.sub(r"\s+", " ", normalized).strip().lower()
    raw_tokens = [token.strip("-_") for token in normalized.split(" ") if token.strip("-_")]
    tokens = [token for token in raw_tokens if len(token) >= 4 and token not in STOP_WORDS and not token.isdigit()]
    token_counts = Counter(tokens)

    bigrams: list[str] = []
    first_token_blocklist = {"learning", "course", "module", "topic", "assessment"}
    for i in range(len(raw_tokens) - 1):
        first, second = raw_tokens[i], raw_tokens[i + 1]
        if (
            len(first) >= 4
            and len(second) >= 4
            and first not in STOP_WORDS
            and second not in STOP_WORDS
            and first not in first_token_blocklist
            and not first.isdigit()
            and not second.isdigit()
        ):
            bigrams.append(f"{first} {second}")
    bigram_counts = Counter(bigrams)

    seen = {topic.lower() for topic in topics}
    for phrase, _ in bigram_counts.most_common(limit * 3):
        phrase_title = " ".join(part.capitalize() for part in phrase.split())
        key = phrase_title.lower()
        if key in seen:
            continue
        seen.add(key)
        topics.append(phrase_title)
        if len(topics) >= limit:
            return topics[:limit]

    for token, count in token_counts.most_common(limit * 3):
        if count < 2:
            continue
        topic_title = " ".join(part.capitalize() for part in token.replace("-", " ").split())
        key = topic_title.lower()
        if key in seen:
            continue
        seen.add(key)
        topics.append(topic_title)
        if len(topics) >= limit:
            break

    return topics[:limit]


def _source_aligned_questions(payload: DraftGenerationInput) -> list[dict[str, Any]]:
    topics = _extract_source_topics(payload, limit=max(4, min(10, payload.question_count)))
    if not topics:
        topics = [_slug_to_title(payload.source_name)]

    question_templates = [
        lambda topic: {
            "question": f"In {topic}, what is the best first action before execution?",
            "options": [
                f"Define scope, objective, and success criteria for {topic}",
                "Skip planning and start implementation directly",
                "Ignore assumptions and constraints",
                "Use one fixed approach for every context",
            ],
            "correct_option_index": 0,
        },
        lambda topic: {
            "question": f"Which approach shows correct practical understanding of {topic}?",
            "options": [
                "Memorize terms without applying them",
                f"Apply {topic} in a realistic scenario with measurable output",
                "Avoid documenting decisions and outcomes",
                "Treat all edge cases as irrelevant",
            ],
            "correct_option_index": 1,
        },
        lambda topic: {
            "question": f"When reviewing work related to {topic}, what should be checked first?",
            "options": [
                "Only formatting and visual style",
                "Only speed of completion",
                f"Accuracy, assumptions, and expected outcome for {topic}",
                "Whether it matches a previous unrelated example",
            ],
            "correct_option_index": 2,
        },
        lambda topic: {
            "question": f"Which mistake most often reduces quality in {topic} workflows?",
            "options": [
                "Validating with examples",
                "Breaking large tasks into steps",
                "Summarizing key outcomes",
                f"Skipping verification and feedback loops in {topic}",
            ],
            "correct_option_index": 3,
        },
    ]

    questions: list[dict[str, Any]] = []
    for index in range(payload.question_count):
        topic = topics[index % len(topics)]
        template = question_templates[index % len(question_templates)]
        questions.append(template(topic))
    return questions


def _fallback_draft(payload: DraftGenerationInput) -> dict[str, Any]:
    source_title = _slug_to_title(payload.source_name)
    course_title = f"{source_title} Course"
    assessment_title = f"{source_title} Assessment"

    lessons = [
        {
            "title": "Foundations and Context",
            "description": "Set context, key terminology, and expected outcomes from this source.",
            "duration_minutes": 4,
        },
        {
            "title": "Core Concepts",
            "description": "Break down the most important concepts and explain when to apply them.",
            "duration_minutes": 6,
        },
        {
            "title": "Practical Workflow",
            "description": "Translate concepts into a practical, step-by-step workflow for learners.",
            "duration_minutes": 5,
        },
        {
            "title": "Common Mistakes and Review",
            "description": "Highlight pitfalls, recap major ideas, and reinforce retention.",
            "duration_minutes": 5,
        },
    ]

    questions = _source_aligned_questions(payload)

    return {
        "course_title": course_title,
        "course_description": (
            f"Auto-generated course draft from {payload.source_type.replace('_', ' ')} source "
            f"\"{payload.source_name}\". Review and refine before publishing."
        ),
        "topic_tag": source_title,
        "role_tag": "Foundation Track",
        "micro_lessons": lessons,
        "assessment_title": assessment_title,
        "assessment_questions": questions,
        "used_ai": False,
        "provider": "fallback",
    }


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


def _call_openai(payload: DraftGenerationInput) -> dict[str, Any] | None:
    api_key = (settings.OPENAI_API_KEY or "").strip()
    if not api_key:
        return None

    model = (settings.OPENAI_MODEL or "gpt-4o-mini").strip()
    base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")

    excerpt = (payload.source_text or "").strip()
    if excerpt:
        excerpt = excerpt[:6000]
    else:
        excerpt = f"No source text available. Source name: {payload.source_name}"

    prompt = (
        "Generate a JSON object only for a course + assessment draft. "
        "The JSON must include keys: course_title, course_description, topic_tag, role_tag, "
        "micro_lessons (array of 4-8 items with title, description, duration_minutes 3-7), "
        "assessment_title, assessment_questions (exactly "
        f"{payload.question_count} items with question, options[4], correct_option_index 0-3). "
        "Assessment questions must be source-aligned and specific to the provided source excerpt."
    )

    req_body = {
        "model": model,
        "temperature": 0.3,
        "input": [
            {
                "role": "system",
                "content": [
                    {
                        "type": "input_text",
                        "text": (
                            "You are an LMS content authoring assistant. Output strict JSON only. "
                            "No markdown or prose."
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
                            f"source_type={payload.source_type}\n"
                            f"source_name={payload.source_name}\n"
                            f"tenant_id={payload.tenant_id}\n"
                            f"source_excerpt:\n{excerpt}\n\n{prompt}"
                        ),
                    }
                ],
            },
        ],
    }

    timeout = max(10, int(settings.OPENAI_TIMEOUT_SECONDS or 45))

    try:
        res = requests.post(
            f"{base_url}/responses",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=req_body,
            timeout=timeout,
        )
        if res.status_code >= 400:
            return None

        data = res.json()
        if not isinstance(data, dict):
            return None
        output_text = _extract_response_text(data)
        parsed = _extract_json_object(output_text)
        return parsed
    except Exception:
        return None


def generate_draft(payload: DraftGenerationInput) -> dict[str, Any]:
    ai_raw = _call_openai(payload)
    if not isinstance(ai_raw, dict):
        return _fallback_draft(payload)

    lessons = _sanitize_lessons(ai_raw.get("micro_lessons"))
    questions = _sanitize_questions(ai_raw.get("assessment_questions"))

    fallback = _fallback_draft(payload)
    if not lessons:
        lessons = fallback["micro_lessons"]
    if len(questions) < payload.question_count:
        fallback_questions = fallback["assessment_questions"]
        while len(questions) < payload.question_count and fallback_questions:
            questions.append(fallback_questions[len(questions) % len(fallback_questions)])

    course_title = str(ai_raw.get("course_title") or fallback["course_title"]).strip()[:180]
    course_description = str(ai_raw.get("course_description") or fallback["course_description"]).strip()[:2000]
    topic_tag = str(ai_raw.get("topic_tag") or fallback["topic_tag"]).strip()[:80]
    role_tag = str(ai_raw.get("role_tag") or fallback["role_tag"]).strip()[:80]
    assessment_title = str(ai_raw.get("assessment_title") or fallback["assessment_title"]).strip()[:180]

    return {
        "course_title": course_title or fallback["course_title"],
        "course_description": course_description or fallback["course_description"],
        "topic_tag": topic_tag or fallback["topic_tag"],
        "role_tag": role_tag or fallback["role_tag"],
        "micro_lessons": lessons,
        "assessment_title": assessment_title or fallback["assessment_title"],
        "assessment_questions": questions[: payload.question_count],
        "used_ai": True,
        "provider": "openai",
    }
