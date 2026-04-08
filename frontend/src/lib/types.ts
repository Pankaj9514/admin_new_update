export type UserType = 'admin' | 'business' | 'teacher' | 'principal' | 'student';

export interface User {
    id: number;
    first_name: string;
    last_name?: string;
    email: string;
    phone?: string;
    gender?: string;
    date_of_birth?: string;
    address?: string;
    city?: string;
    state?: string;
    country?: string;
    zip_code?: string;
    user_type?: UserType;
    status?: string;
    profile_photo_url?: string;
    metadata?: Record<string, any>;
    student_academics?: {
        cohorts?: Array<{
            id: number;
            code: string;
            name: string;
            department?: string;
            program?: string;
            semester?: string | null;
            batch?: string | null;
            section?: string | null;
            role?: string;
            joined_at?: string | null;
        }>;
        courses?: {
            summary?: {
                total: number;
                completed: number;
                in_progress: number;
                not_started: number;
                average_progress_percent: number;
            };
            items?: Array<{
                activity_id: number;
                assignment_id: number;
                course_id: number;
                title: string;
                status: string;
                progress_percent: number;
                started_at?: string | null;
                completed_at?: string | null;
                last_activity_at?: string | null;
                due_at?: string | null;
                mandatory?: boolean;
                cohort?: {
                    id: number;
                    code: string;
                    name: string;
                    department?: string;
                    program?: string;
                };
            }>;
        };
        assessments?: {
            summary?: {
                total: number;
                completed: number;
                in_progress: number;
                not_started: number;
                average_progress_percent: number;
            };
            items?: Array<{
                activity_id: number;
                assignment_id: number;
                assessment_id: number;
                title: string;
                status: string;
                progress_percent: number;
                started_at?: string | null;
                completed_at?: string | null;
                last_activity_at?: string | null;
                due_at?: string | null;
                mandatory?: boolean;
                cohort?: {
                    id: number;
                    code: string;
                    name: string;
                    department?: string;
                    program?: string;
                };
            }>;
        };
    };
    onboarding?: {
        professional_identity?: string;
        background_category?: string;
        experience_level?: string;
        career_objective?: string;
        onboarding_step?: number;
        onboarding_completed?: boolean;
        onboarding_answers?: Record<string, any>;
    };
    resume?: {
        filename: string;
        upload_date: string;
        file_size: string;
        url: string;
    };
    created_at: string;
    updated_at?: string;
}

export interface Category {
    id: number;
    name: string;
    description?: string;
    status?: string;
    created_at: string;
}

export interface UseCase {
    id: number;
    name: string;
    description?: string;
    category_id?: number;
    status?: string;
    created_at: string;
}

export type ContentStatus = 'draft' | 'published' | 'unpublished';

export interface CourseContent {
    id: number;
    title: string;
    description?: string;
    category?: string;
    rating?: number;
    students_count?: number;
    price?: string;
    image_url?: string;
    status?: ContentStatus;
    version?: number;
    metadata_fields?: Record<string, any>;
    created_at: string;
    updated_at?: string;
    published_at?: string;
}

export interface AssessmentContent {
    id: number;
    title: string;
    description?: string;
    course_id?: number | null;
    status?: ContentStatus;
    version?: number;
    question_count?: number;
    pass_threshold?: number;
    mandatory?: boolean;
    certificate_on_pass?: boolean;
    completion_rate?: number;
    average_score?: number;
    questions?: Array<Record<string, any>>;
    metadata_fields?: Record<string, any>;
    created_at: string;
    updated_at?: string;
    published_at?: string;
}

export interface GeneratedCourseDraft {
    course_title: string;
    course_description: string;
    topic_tag: string;
    role_tag: string;
    micro_lessons: Array<{
        title: string;
        description: string;
        duration_minutes: number;
    }>;
    assessment_title: string;
    assessment_questions: Array<{
        question: string;
        options: string[];
        correct_option_index: number;
    }>;
    presenter?: {
        name?: string;
        voice?: string;
        avatar_url?: string;
        audio_generated_lessons?: number;
        total_lessons?: number;
    };
    narrated_lessons?: Array<{
        lesson_index: number;
        title: string;
        script: string;
        voice: string;
        duration_estimate_seconds: number;
        audio_url?: string | null;
        presenter_name?: string;
        presenter_avatar_url?: string;
    }>;
    used_ai: boolean;
    provider: string;
}

export interface GeneratedUseCaseScenario {
    scenario_title: string;
    situation_description: string;
    system_prompt: string;
    sample_question: string;
    used_ai: boolean;
    provider: string;
}

export type FinanceRecordType = 'payment' | 'revenue' | 'refund' | 'payout';
export type FinanceRecordStatus = 'pending' | 'completed' | 'failed' | 'cancelled';

export interface FinanceRecord {
    id: number;
    record_type: FinanceRecordType;
    reference_id?: string | null;
    user_id?: number | null;
    amount: number;
    currency?: string;
    status?: FinanceRecordStatus;
    description?: string | null;
    metadata_fields?: Record<string, any> | null;
    occurred_at?: string;
    created_at: string;
    updated_at?: string;
}

export interface FinanceSummary {
    currency: string;
    metrics: Record<FinanceRecordType, {
        count: number;
        total_amount: number;
    }>;
    net_revenue: number;
}

export type UniversityMembershipRole = 'student' | 'teacher' | 'principal';
export type UniversityStudentProgressStatus = 'not_started' | 'in_progress' | 'completed';
export type UniversityTeacherReaction = 'thumbs_up' | 'thumbs_down';

export interface UniversityCohort {
    id: number;
    tenant_id?: number | null;
    code: string;
    name: string;
    department: string;
    program: string;
    semester?: string | null;
    batch?: string | null;
    section?: string | null;
    academic_year?: string | null;
    status?: string;
    metadata_fields?: Record<string, any> | null;
    created_at: string;
    updated_at?: string;
}

export interface UniversityCohortMembership {
    id: number;
    cohort_id: number;
    user_id: number;
    role: UniversityMembershipRole;
    joined_at?: string;
    user?: Pick<User, 'id' | 'first_name' | 'last_name' | 'email' | 'user_type' | 'status'>;
}

export interface UniversityBulkEnrollmentResultRow {
    row: number;
    email?: string | null;
    user_id?: number | null;
    status: 'created' | 'duplicate' | 'failed';
    membership_id?: number;
    message: string;
    course_activities_created?: number;
    assessment_activities_created?: number;
}

export interface UniversityBulkEnrollmentResponse {
    success: boolean;
    summary: {
        total_rows: number;
        created: number;
        duplicates: number;
        failed: number;
        course_activities_created?: number;
        assessment_activities_created?: number;
    };
    results: UniversityBulkEnrollmentResultRow[];
}

export interface UniversityCourseAssignment {
    id: number;
    cohort_id: number;
    course_id: number;
    assigned_teacher_id?: number | null;
    due_at?: string | null;
    mandatory: boolean;
    status: string;
    assigned_at?: string;
    metadata_fields?: Record<string, any> | null;
    cohort?: {
        id: number;
        code: string;
        name: string;
        department?: string;
        program?: string;
        semester?: string | null;
        batch?: string | null;
        section?: string | null;
    };
    course?: {
        id: number;
        title: string;
        status?: string;
        version?: number;
    };
    teacher?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
}

export interface UniversityStudentCourseActivity {
    id: number;
    student_id: number;
    status: UniversityStudentProgressStatus;
    progress_percent: number;
    started_at?: string | null;
    completed_at?: string | null;
    last_activity_at?: string | null;
    metadata_fields?: Record<string, any> | null;
    student?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
}

export interface UniversityTeacherReview {
    id: number;
    assignment_id: number;
    student_id: number;
    teacher_id: number;
    reaction: UniversityTeacherReaction;
    note?: string | null;
    created_at: string;
    updated_at?: string;
    student?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
    teacher?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
}

export interface UniversityAssessmentAssignment {
    id: number;
    cohort_id: number;
    assessment_id: number;
    assigned_teacher_id?: number | null;
    due_at?: string | null;
    mandatory: boolean;
    status: string;
    assigned_at?: string;
    metadata_fields?: Record<string, any> | null;
    cohort?: {
        id: number;
        code: string;
        name: string;
        department?: string;
        program?: string;
        semester?: string | null;
        batch?: string | null;
        section?: string | null;
    };
    assessment?: {
        id: number;
        title: string;
        status?: string;
        version?: number;
    };
    teacher?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
}

export interface UniversityStudentAssessmentActivity {
    id: number;
    student_id: number;
    status: UniversityStudentProgressStatus;
    progress_percent: number;
    started_at?: string | null;
    completed_at?: string | null;
    last_activity_at?: string | null;
    metadata_fields?: Record<string, any> | null;
    student?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
}

export interface UniversityTeacherAssessmentReview {
    id: number;
    assignment_id: number;
    student_id: number;
    teacher_id: number;
    reaction: UniversityTeacherReaction;
    note?: string | null;
    created_at: string;
    updated_at?: string;
    student?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
    teacher?: {
        id: number;
        first_name?: string | null;
        last_name?: string | null;
        email: string;
    } | null;
}

export interface UniversityOverviewReport {
    summary: {
        cohorts: number;
        assignments: number;
        assessment_assignments?: number;
        total_assignments?: number;
        students: number;
        teachers: number;
    };
    progress: {
        not_started: number;
        in_progress: number;
        completed: number;
    };
    reviews: {
        thumbs_up: number;
        thumbs_down: number;
    };
    recent_activity: Array<{
        id: number;
        event_type: string;
        entity_type?: string | null;
        entity_id?: number | null;
        description: string;
        created_at: string;
        metadata_fields?: Record<string, any> | null;
    }>;
}

export interface UniversityReminderConfig {
    enabled: boolean;
    interval_minutes: number;
    due_soon_window_hours: number;
    last_run_at?: string | null;
}

export interface UniversityReminderRunSummary {
    success: boolean;
    dry_run: boolean;
    generated_at: string;
    due_soon_window_hours: number;
    total_sent: number;
    total_failed: number;
    course: {
        checked: number;
        sent: number;
        failed: number;
        skipped: number;
    };
    assessment: {
        checked: number;
        sent: number;
        failed: number;
        skipped: number;
    };
}

export interface DashboardStats {
    totalUsers: number;
    activeUsers: number;
    invitedUsers?: number;
    inProgressUsers?: number;
    expiredUsers?: number;
    pendingUsers: number;
    inactiveUsers: number;
    totalCategories?: number;
    totalUseCases?: number;
    totalCourses?: number;
    totalAssessments?: number;
    totalUniversityCohorts?: number;
    totalUniversityCourseAssignments?: number;
    totalUniversityAssessmentAssignments?: number;
    totalUniversityAssignments?: number;
    newUsersThisMonth: number;
    newUsersLastMonth: number;
    newUsersThisWeek?: number;
    userGrowthPercent: number;
    usersByDay: { name: string; value: number }[];
    platformActivityByDay?: Array<{
        date: string;
        name: string;
        users: number;
        courses: number;
        assessments: number;
        categories: number;
        useCases: number;
        total: number;
    }>;
    resumeUploadsToday: number;
    resumeUploadsLast7Days: number;
    resumeUploadsLast30Days: number;
    resumeUploadsByDay: { name: string; value: number }[];
    usersByStatus: { name: string; value: number; color: string }[];
    activitySummary?: {
        enrollments: number;
        submissions: number;
        courseUpdates: number;
    };
    studentCohortBubbleData?: Array<{
        id: number;
        label: string;
        code?: string;
        name?: string;
        program?: string;
        department?: string;
        students: number;
        courseAssignments: number;
        assessmentAssignments: number;
        assignmentLoad: number;
        x: number;
        y: number;
        z: number;
    }>;
    studentCourseBubbleData?: Array<{
        id: number;
        label: string;
        title?: string;
        category?: string;
        students: number;
        cohorts: number;
        assignments: number;
        completed: number;
        completionRate: number;
        x: number;
        y: number;
        z: number;
    }>;
    studentComparisonData?: Array<{
        id: number;
        name: string;
        email: string;
        cohortLabel: string;
        overallScore: number;
        courseCompletion: number;
        assessmentCompletion: number;
        avgProgress: number;
        reviewScore: number;
        totalAssignments: number;
        completedAssignments: number;
    }>;
    classPerformanceData?: Array<{
        id: number;
        label: string;
        avgScore: number;
        students: number;
        completionRate: number;
    }>;
    coursePerformanceData?: Array<{
        id: number;
        label: string;
        avgScore: number;
        students: number;
        completionRate: number;
        avgProgress: number;
    }>;
    comparisonInsights?: {
        bestStudent?: {
            id: number;
            name: string;
            cohortLabel: string;
            score: number;
        } | null;
        bestClass?: {
            id: number;
            label: string;
            avgScore: number;
            students: number;
        } | null;
        bestCourse?: {
            id: number;
            label: string;
            avgScore: number;
            students: number;
        } | null;
        atRiskCount: number;
    };
    recentActivity?: Array<{
        id: string;
        type: "users";
        actor: string;
        email: string;
        gender?: string;
        activityTitle?: string;
        activityDetail?: string;
        createdAt?: string;
        avatarSeed?: string;
        profilePhotoUrl?: string | null;
    }>;
}

export interface AuthUser {
    id: number;
    email: string;
    username?: string;
    first_name?: string;
    last_name?: string;
    role?: string;
}
