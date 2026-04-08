from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database import Base
import datetime


class Tenant(Base):
    __tablename__ = "tenants"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    slug = Column(String, nullable=False, unique=True, index=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("tenant_id", "email", name="ux_users_tenant_email"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    first_name = Column(String)
    last_name = Column(String, nullable=True)
    email = Column(String, index=True)
    phone = Column(String, nullable=True)
    gender = Column(String, nullable=True)
    date_of_birth = Column(String, nullable=True)
    address = Column(Text, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)
    country = Column(String, nullable=True)
    zip_code = Column(String, nullable=True)
    user_type = Column(String, default="student")
    status = Column(String, default="invited", index=True)
    profile_photo_url = Column(String, nullable=True)

    onboarding = Column(JSON, nullable=True)
    resume = Column(JSON, nullable=True)
    metadata_fields = Column(JSON, nullable=True)

    password_hash = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    profile = relationship("UserProfile", back_populates="user", uselist=False)


class Category(Base):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("tenant_id", "name", name="ux_categories_tenant_name"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    name = Column(String, index=True)
    description = Column(Text, nullable=True)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class UseCase(Base):
    __tablename__ = "use_cases"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    name = Column(String, index=True)
    description = Column(Text, nullable=True)
    category_id = Column(Integer, nullable=True)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)


class Course(Base):
    __tablename__ = "courses"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    title = Column(String, nullable=False, index=True)
    description = Column(Text, nullable=True)
    category = Column(String, nullable=False, default="DEVELOPMENTS", index=True)
    rating = Column(Float, nullable=False, default=0)
    students_count = Column(Integer, nullable=False, default=0)
    price = Column(String, nullable=False, default="$0.00")
    image_url = Column(String, nullable=True)
    status = Column(String, nullable=False, default="draft", index=True)
    version = Column(Integer, nullable=False, default=1)
    metadata_fields = Column(JSON, nullable=True)
    published_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class Assessment(Base):
    __tablename__ = "assessments"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    course_id = Column(Integer, ForeignKey("courses.id"), nullable=True, index=True)
    title = Column(String, nullable=False, index=True)
    description = Column(Text, nullable=True)
    status = Column(String, nullable=False, default="draft", index=True)
    version = Column(Integer, nullable=False, default=1)
    question_count = Column(Integer, nullable=False, default=0)
    pass_threshold = Column(Integer, nullable=False, default=70)
    mandatory = Column(Boolean, nullable=False, default=True)
    certificate_on_pass = Column(Boolean, nullable=False, default=False)
    completion_rate = Column(Integer, nullable=False, default=0)
    average_score = Column(Integer, nullable=False, default=0)
    questions = Column(JSON, nullable=True)
    metadata_fields = Column(JSON, nullable=True)
    published_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class MagicToken(Base):
    __tablename__ = "magic_tokens"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    token = Column(String, unique=True, index=True)
    email = Column(String)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    expires_at = Column(DateTime, nullable=True)


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, index=True)
    bio = Column(Text, nullable=True)
    skills = Column(JSON, nullable=True)
    professional_summary = Column(Text, nullable=True)
    education = Column(JSON, nullable=True)
    experience = Column(JSON, nullable=True)
    social_links = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    user = relationship("User", back_populates="profile")


class ResumeUploadLog(Base):
    __tablename__ = "resume_upload_logs"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    filename = Column(String, nullable=False)
    candidate_name = Column(String, nullable=True)
    email = Column(String, nullable=True, index=True)
    status = Column(String, nullable=False, index=True)  # success | duplicate | failed
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)


class InstanceConfig(Base):
    __tablename__ = "instance_config"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, unique=True, index=True)
    name = Column(String, nullable=False, default="GrowQR Instance")
    branding = Column(JSON, nullable=False, default=dict)
    settings = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class InstanceFeature(Base):
    __tablename__ = "instance_features"
    __table_args__ = (
        UniqueConstraint("tenant_id", "key", name="ux_instance_features_tenant_key"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    key = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=False, default="")
    enabled = Column(Boolean, nullable=False, default=False, index=True)
    locked = Column(Boolean, nullable=False, default=False)
    source = Column(String, nullable=True)
    category = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class FeatureToggleAuditLog(Base):
    __tablename__ = "feature_toggle_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    feature_key = Column(String, nullable=False, index=True)
    old_enabled = Column(Boolean, nullable=False, default=False)
    new_enabled = Column(Boolean, nullable=False, default=False)
    changed_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    reason = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)


class FinanceRecord(Base):
    __tablename__ = "finance_records"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    record_type = Column(String, nullable=False, index=True)  # payment | revenue | refund | payout
    reference_id = Column(String, nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    amount = Column(Float, nullable=False, default=0.0)
    currency = Column(String, nullable=False, default="INR")
    status = Column(String, nullable=False, default="completed", index=True)
    description = Column(Text, nullable=True)
    metadata_fields = Column(JSON, nullable=True)
    occurred_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class DomainRequest(Base):
    __tablename__ = "domain_requests"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    requested_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    domain = Column(String, nullable=False, index=True)
    status = Column(String, nullable=False, default="submitted", index=True)
    admin_note = Column(Text, nullable=True)
    ops_note = Column(Text, nullable=True)
    submitted_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    resolved_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityCohort(Base):
    __tablename__ = "university_cohorts"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="ux_university_cohorts_tenant_code"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    code = Column(String, nullable=False, index=True)
    name = Column(String, nullable=False, index=True)
    department = Column(String, nullable=False, index=True)
    program = Column(String, nullable=False, index=True)
    semester = Column(String, nullable=True, index=True)
    batch = Column(String, nullable=True, index=True)
    section = Column(String, nullable=True, index=True)
    academic_year = Column(String, nullable=True, index=True)
    status = Column(String, nullable=False, default="active", index=True)
    metadata_fields = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityCohortMembership(Base):
    __tablename__ = "university_cohort_memberships"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "cohort_id",
            "user_id",
            "role",
            name="ux_university_cohort_memberships_unique",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    cohort_id = Column(Integer, ForeignKey("university_cohorts.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    role = Column(String, nullable=False, default="student", index=True)  # student | teacher | principal
    joined_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)


class UniversityCourseAssignment(Base):
    __tablename__ = "university_course_assignments"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    cohort_id = Column(Integer, ForeignKey("university_cohorts.id"), nullable=False, index=True)
    course_id = Column(Integer, ForeignKey("courses.id"), nullable=False, index=True)
    assigned_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    assigned_teacher_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    due_at = Column(DateTime, nullable=True, index=True)
    mandatory = Column(Boolean, nullable=False, default=True)
    status = Column(String, nullable=False, default="active", index=True)  # active | archived
    metadata_fields = Column(JSON, nullable=True)
    assigned_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityStudentCourseActivity(Base):
    __tablename__ = "university_student_course_activities"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "assignment_id",
            "student_id",
            name="ux_university_student_course_activities_unique",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    assignment_id = Column(Integer, ForeignKey("university_course_assignments.id"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    status = Column(String, nullable=False, default="not_started", index=True)  # not_started | in_progress | completed
    progress_percent = Column(Integer, nullable=False, default=0)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    last_activity_at = Column(DateTime, nullable=True, index=True)
    metadata_fields = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityTeacherReview(Base):
    __tablename__ = "university_teacher_reviews"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "assignment_id",
            "student_id",
            "teacher_id",
            name="ux_university_teacher_reviews_unique",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    assignment_id = Column(Integer, ForeignKey("university_course_assignments.id"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    reaction = Column(String, nullable=False, default="thumbs_up", index=True)  # thumbs_up | thumbs_down
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityAssessmentAssignment(Base):
    __tablename__ = "university_assessment_assignments"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    cohort_id = Column(Integer, ForeignKey("university_cohorts.id"), nullable=False, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False, index=True)
    assigned_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    assigned_teacher_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    due_at = Column(DateTime, nullable=True, index=True)
    mandatory = Column(Boolean, nullable=False, default=True)
    status = Column(String, nullable=False, default="active", index=True)  # active | archived
    metadata_fields = Column(JSON, nullable=True)
    assigned_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityStudentAssessmentActivity(Base):
    __tablename__ = "university_student_assessment_activities"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "assignment_id",
            "student_id",
            name="ux_university_student_assessment_activities_unique",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    assignment_id = Column(Integer, ForeignKey("university_assessment_assignments.id"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    status = Column(String, nullable=False, default="not_started", index=True)  # not_started | in_progress | completed
    progress_percent = Column(Integer, nullable=False, default=0)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    last_activity_at = Column(DateTime, nullable=True, index=True)
    metadata_fields = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityTeacherAssessmentReview(Base):
    __tablename__ = "university_teacher_assessment_reviews"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id",
            "assignment_id",
            "student_id",
            "teacher_id",
            name="ux_university_teacher_assessment_reviews_unique",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    assignment_id = Column(Integer, ForeignKey("university_assessment_assignments.id"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    teacher_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    reaction = Column(String, nullable=False, default="thumbs_up", index=True)  # thumbs_up | thumbs_down
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class UniversityActivityLog(Base):
    __tablename__ = "university_activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    event_type = Column(String, nullable=False, index=True)
    entity_type = Column(String, nullable=True, index=True)
    entity_id = Column(Integer, nullable=True, index=True)
    description = Column(Text, nullable=False)
    metadata_fields = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
