from app.core.course_draft_generator import DraftGenerationInput, generate_draft


def test_fallback_questions_are_source_aligned() -> None:
    payload = DraftGenerationInput(
        source_type="pdf",
        source_name="Machine_Learning_Course.pdf",
        source_text=(
            "Machine learning includes supervised learning, unsupervised learning, "
            "model evaluation, feature engineering, and cross validation."
        ),
        question_count=5,
        tenant_id=1,
    )

    draft = generate_draft(payload)
    questions = draft.get("assessment_questions") or []
    assert len(questions) == 5
    combined = " ".join(str(item.get("question", "")) for item in questions).lower()
    assert "learning" in combined or "model" in combined
