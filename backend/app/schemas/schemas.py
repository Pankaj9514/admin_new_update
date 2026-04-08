from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Any, Dict

class LoginRequest(BaseModel):
    email: str
    password: str

class UserBase(BaseModel):
    first_name: str
    last_name: Optional[str] = None
    email: str
    user_type: Optional[str] = "student"
    status: Optional[str] = 'invited'
    profile_photo_url: Optional[str] = None

class UserOut(UserBase):
    id: int
    created_at: Any
    model_config = ConfigDict(from_attributes=True)

class UserCreate(UserBase):
    password: Optional[str] = None


class UserUpdate(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    gender: Optional[str] = None
    date_of_birth: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    zip_code: Optional[str] = None
    user_type: Optional[str] = None
    status: Optional[str] = None
    profile_photo_url: Optional[str] = None
    password: Optional[str] = None

class CategoryCreate(BaseModel):
    name: str
    description: Optional[str] = None
    status: Optional[str] = 'active'

class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None

class UseCaseCreate(BaseModel):
    name: str
    description: Optional[str] = None
    category_id: Optional[int] = None
    status: Optional[str] = 'active'

class UseCaseUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category_id: Optional[int] = None
    status: Optional[str] = None


class UseCaseScenarioGenerateRequest(BaseModel):
    scenario_title: str
    industry: str
    role_practiced: str
    difficulty: Optional[str] = "Medium"
    situation_description: str
    system_prompt_hint: Optional[str] = ""
    category_name: Optional[str] = ""


class UseCaseScenarioGenerateResponse(BaseModel):
    scenario_title: str
    situation_description: str
    system_prompt: str
    sample_question: str
    used_ai: bool
    provider: str


class CourseBase(BaseModel):
    title: str
    description: Optional[str] = None
    category: Optional[str] = "DEVELOPMENTS"
    rating: Optional[float] = 0
    students_count: Optional[int] = 0
    price: Optional[str] = "$0.00"
    image_url: Optional[str] = None
    status: Optional[str] = "draft"
    version: Optional[int] = 1
    metadata_fields: Optional[Dict[str, Any]] = None


class CourseCreate(CourseBase):
    pass


class CourseUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    rating: Optional[float] = None
    students_count: Optional[int] = None
    price: Optional[str] = None
    image_url: Optional[str] = None
    status: Optional[str] = None
    version: Optional[int] = None
    metadata_fields: Optional[Dict[str, Any]] = None


class CourseOut(CourseBase):
    id: int
    created_at: Any
    updated_at: Any
    published_at: Optional[Any] = None
    model_config = ConfigDict(from_attributes=True)


class AssessmentBase(BaseModel):
    title: str
    description: Optional[str] = None
    course_id: Optional[int] = None
    status: Optional[str] = "draft"
    version: Optional[int] = 1
    question_count: Optional[int] = 0
    pass_threshold: Optional[int] = 70
    mandatory: Optional[bool] = True
    certificate_on_pass: Optional[bool] = False
    completion_rate: Optional[int] = 0
    average_score: Optional[int] = 0
    questions: Optional[List[Dict[str, Any]]] = None
    metadata_fields: Optional[Dict[str, Any]] = None


class AssessmentCreate(AssessmentBase):
    pass


class AssessmentUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    course_id: Optional[int] = None
    status: Optional[str] = None
    version: Optional[int] = None
    question_count: Optional[int] = None
    pass_threshold: Optional[int] = None
    mandatory: Optional[bool] = None
    certificate_on_pass: Optional[bool] = None
    completion_rate: Optional[int] = None
    average_score: Optional[int] = None
    questions: Optional[List[Dict[str, Any]]] = None
    metadata_fields: Optional[Dict[str, Any]] = None


class AssessmentOut(AssessmentBase):
    id: int
    created_at: Any
    updated_at: Any
    published_at: Optional[Any] = None
    model_config = ConfigDict(from_attributes=True)


class CandidateOnboardingUpdate(BaseModel):
    professional_identity: Optional[str] = None
    background_category: Optional[str] = None
    experience_level: Optional[str] = None
    career_objective: Optional[str] = None
    onboarding_completed: Optional[bool] = False

class ProfileUpdate(BaseModel):
    bio: Optional[str] = None
    skills: Optional[List[str]] = None
    professional_summary: Optional[str] = None
    education: Optional[List[Dict[str, Any]]] = None
    experience: Optional[List[Dict[str, Any]]] = None
    social_links: Optional[Dict[str, Any]] = None

class BatchUpdateSchema(BaseModel):
    ids: List[int]
    data: Dict[str, Any]

class BatchDeleteSchema(BaseModel):
    ids: List[int]


class FinanceRecordBase(BaseModel):
    reference_id: Optional[str] = None
    user_id: Optional[int] = None
    amount: float
    currency: Optional[str] = "INR"
    status: Optional[str] = "completed"
    description: Optional[str] = None
    occurred_at: Optional[Any] = None
    metadata_fields: Optional[Dict[str, Any]] = None


class FinanceRecordCreate(FinanceRecordBase):
    pass


class FinanceRecordOut(FinanceRecordBase):
    id: int
    record_type: str
    created_at: Any
    updated_at: Any
    model_config = ConfigDict(from_attributes=True)


class UniversityCohortBase(BaseModel):
    code: str
    name: str
    department: str
    program: str
    semester: Optional[str] = None
    batch: Optional[str] = None
    section: Optional[str] = None
    academic_year: Optional[str] = None
    status: Optional[str] = "active"
    metadata_fields: Optional[Dict[str, Any]] = None


class UniversityCohortCreate(UniversityCohortBase):
    pass


class UniversityCohortUpdate(BaseModel):
    code: Optional[str] = None
    name: Optional[str] = None
    department: Optional[str] = None
    program: Optional[str] = None
    semester: Optional[str] = None
    batch: Optional[str] = None
    section: Optional[str] = None
    academic_year: Optional[str] = None
    status: Optional[str] = None
    metadata_fields: Optional[Dict[str, Any]] = None


class UniversityCohortMembershipCreate(BaseModel):
    user_id: int
    role: str = "student"  # student | teacher | principal


class UniversityCourseAssignmentCreate(BaseModel):
    cohort_id: int
    course_id: int
    assigned_teacher_id: Optional[int] = None
    due_at: Optional[Any] = None
    mandatory: Optional[bool] = True
    metadata_fields: Optional[Dict[str, Any]] = None


class UniversityStudentCourseActivityUpdate(BaseModel):
    student_id: int
    status: Optional[str] = None  # not_started | in_progress | completed
    progress_percent: Optional[int] = None
    metadata_fields: Optional[Dict[str, Any]] = None


class UniversityTeacherReviewCreate(BaseModel):
    student_id: int
    reaction: str = "thumbs_up"  # thumbs_up | thumbs_down
    note: Optional[str] = None


class UniversityAssessmentAssignmentCreate(BaseModel):
    cohort_id: int
    assessment_id: int
    assigned_teacher_id: Optional[int] = None
    due_at: Optional[Any] = None
    mandatory: Optional[bool] = True
    metadata_fields: Optional[Dict[str, Any]] = None


class UniversityStudentAssessmentActivityUpdate(BaseModel):
    student_id: int
    status: Optional[str] = None  # not_started | in_progress | completed
    progress_percent: Optional[int] = None
    metadata_fields: Optional[Dict[str, Any]] = None


class UniversityTeacherAssessmentReviewCreate(BaseModel):
    student_id: int
    reaction: str = "thumbs_up"  # thumbs_up | thumbs_down
    note: Optional[str] = None
