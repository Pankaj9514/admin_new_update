from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Any

import requests

from app.core.config import settings

VOICE_VALUES = {"alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer"}


def _sanitize_filename(value: str, fallback: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", value).strip("-_.")
    return cleaned or fallback


def _normalize_voice(value: str | None) -> str:
    normalized = str(value or "").strip().lower()
    if normalized in VOICE_VALUES:
        return normalized
    return str(getattr(settings, "OPENAI_TTS_VOICE", "alloy") or "alloy").strip().lower() or "alloy"


def _estimate_duration_seconds(text: str) -> int:
    words = [part for part in re.split(r"\s+", text.strip()) if part]
    if not words:
        return 0
    # ~155 words / minute speaking rate.
    return max(8, int(round((len(words) / 155) * 60)))


def _create_presenter_avatar_svg(presenter_name: str) -> str:
    name = presenter_name.strip() or "AI Instructor"
    initials = "".join(part[0].upper() for part in name.split()[:2] if part) or "AI"
    return (
        "<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512' viewBox='0 0 512 512'>"
        "<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>"
        "<stop offset='0%' stop-color='#f97316'/>"
        "<stop offset='100%' stop-color='#fdba74'/>"
        "</linearGradient></defs>"
        "<rect width='512' height='512' rx='64' fill='url(#g)'/>"
        "<circle cx='256' cy='192' r='92' fill='#fff6ed'/>"
        "<rect x='120' y='300' width='272' height='152' rx='76' fill='#fff6ed'/>"
        f"<text x='256' y='210' text-anchor='middle' font-family='Arial,sans-serif' font-size='58' font-weight='700' fill='#7c2d12'>{initials}</text>"
        "</svg>"
    )


def _build_narration_script(
    *,
    course_title: str,
    lesson_title: str,
    lesson_description: str,
    presenter_name: str,
) -> str:
    title = lesson_title.strip() or "Lesson"
    description = lesson_description.strip()
    script = f"For {course_title}, this lesson focuses on {title}. "
    if description:
        script += f"{description} "
    else:
        script += "We will break the topic into clear concepts and practical examples. "
    script += (
        f"As your instructor, {presenter_name}, I will highlight one immediate action "
        "you can apply after this lesson."
    )
    return script[:1800]


def _synthesize_tts_mp3(text: str, voice: str, output_path: Path) -> bool:
    api_key = (settings.OPENAI_API_KEY or "").strip()
    if not api_key:
        return False

    model = str(getattr(settings, "OPENAI_TTS_MODEL", "") or "gpt-4o-mini-tts").strip()
    base_url = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
    timeout = max(10, int(settings.OPENAI_TIMEOUT_SECONDS or 45))

    payload = {
        "model": model,
        "voice": voice,
        "input": text,
        "response_format": "mp3",
    }

    try:
        response = requests.post(
            f"{base_url}/audio/speech",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=timeout,
        )
        if response.status_code >= 400 or not response.content:
            return False
        output_path.write_bytes(response.content)
        return True
    except Exception:
        return False


def generate_presenter_bundle(
    *,
    tenant_id: int,
    course_title: str,
    micro_lessons: list[dict[str, Any]],
    presenter_name: str | None = None,
    presenter_voice: str | None = None,
) -> dict[str, Any]:
    normalized_presenter = (presenter_name or "").strip() or "AI Instructor"
    normalized_voice = _normalize_voice(presenter_voice)

    static_root = Path(__file__).resolve().parents[2] / "static"
    course_media_dir = static_root / "course-media"
    course_media_dir.mkdir(parents=True, exist_ok=True)

    avatar_file = f"presenter_{tenant_id}_{uuid.uuid4().hex}.svg"
    avatar_path = course_media_dir / avatar_file
    avatar_path.write_text(_create_presenter_avatar_svg(normalized_presenter), encoding="utf-8")
    avatar_url = f"/static/course-media/{avatar_file}"

    narrated_lessons: list[dict[str, Any]] = []
    audio_generated_count = 0

    for index, lesson in enumerate(micro_lessons, start=1):
        lesson_title = str(lesson.get("title") or f"Micro-Lesson {index}").strip()
        lesson_description = str(lesson.get("description") or "").strip()
        script = _build_narration_script(
            course_title=course_title.strip() or "Generated Course",
            lesson_title=lesson_title,
            lesson_description=lesson_description,
            presenter_name=normalized_presenter,
        )
        duration_seconds = _estimate_duration_seconds(script)

        audio_url = None
        audio_file = f"lesson_{tenant_id}_{_sanitize_filename(str(index), '1')}_{uuid.uuid4().hex}.mp3"
        audio_path = course_media_dir / audio_file
        if _synthesize_tts_mp3(script, normalized_voice, audio_path):
            audio_url = f"/static/course-media/{audio_file}"
            audio_generated_count += 1

        narrated_lessons.append(
            {
                "lesson_index": index,
                "title": lesson_title,
                "script": script,
                "voice": normalized_voice,
                "duration_estimate_seconds": duration_seconds,
                "audio_url": audio_url,
                "presenter_name": normalized_presenter,
                "presenter_avatar_url": avatar_url,
            }
        )

    return {
        "presenter": {
            "name": normalized_presenter,
            "voice": normalized_voice,
            "avatar_url": avatar_url,
            "audio_generated_lessons": audio_generated_count,
            "total_lessons": len(micro_lessons),
        },
        "narrated_lessons": narrated_lessons,
    }
