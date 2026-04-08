export * from "./types";
import { apiFetch, apiUpload, clearAuthSession, getApiBase } from "./api";
import {
  User,
  Category,
  UseCase,
  DashboardStats,
  AuthUser,
  CourseContent,
  AssessmentContent,
  GeneratedCourseDraft,
  GeneratedUseCaseScenario,
  FinanceRecord,
  FinanceRecordStatus,
  FinanceRecordType,
  FinanceSummary,
  UniversityCohort,
  UniversityCohortMembership,
  UniversityBulkEnrollmentResponse,
  UniversityAssessmentAssignment,
  UniversityCourseAssignment,
  UniversityOverviewReport,
  UniversityReminderConfig,
  UniversityReminderRunSummary,
  UniversityStudentAssessmentActivity,
  UniversityStudentCourseActivity,
  UniversityTeacherAssessmentReview,
  UniversityTeacherReview,
} from "./types";

// User CRUD operations
export async function fetchUsers(params: { page: number; page_size: number; search?: string }): Promise<{ total: number; items: User[] }> {
  const queryParams = new URLSearchParams({
    page: params.page.toString(),
    page_size: params.page_size.toString(),
    ...(params.search && { search: params.search }),
  });
  const result = await apiFetch<any>(`/users?${queryParams}`);
  return {
    total: result.total || 0,
    items: (result.items || []) as User[]
  };
}

// Fetch candidates (all users from the database)
export async function fetchCandidates(params: {
  page: number;
  page_size: number;
  search?: string;
  status?: string;
  date_filter?: string;
}): Promise<{ total: number; items: User[] }> {
  const queryParams = new URLSearchParams({
    page: params.page.toString(),
    page_size: params.page_size.toString(),
    ...(params.search && { search: params.search }),
    ...(params.status && { status: params.status }),
    ...(params.date_filter && { date_filter: params.date_filter }),
    user_type: "student",
  });
  const result = await apiFetch<any>(`/users?${queryParams}`);
  return {
    total: result.total || 0,
    items: (result.items || []) as User[]
  };
}

export async function fetchCandidateById(id: number): Promise<User> {
  return apiFetch<User>(`/candidates/${id}`);
}

export async function regenerateCandidateQR(id: number): Promise<{ success: boolean; message?: string; token?: string }> {
  return apiFetch<{ success: boolean; message?: string; token?: string }>(`/candidates/${id}/regenerate-qr`, {
    method: 'POST'
  });
}

export async function resetCandidateLogin(id: number): Promise<{ success: boolean; message: string }> {
  return apiFetch<{ success: boolean; message: string }>(`/candidates/${id}/reset-login`, {
    method: 'POST'
  });
}

export async function uploadUserProfilePhoto(userId: number, file: File): Promise<{ success: boolean; url: string }> {
  const formData = new FormData();
  formData.append('file', file);

  const token = localStorage.getItem('token');
  const headers: HeadersInit = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${getApiBase()}/users/${userId}/photo`, {
    method: 'POST',
    headers,
    body: formData
  });

  if (!response.ok) {
    throw new Error('Failed to upload photo');
  }

  return response.json();
}

// Bulk update candidates
export async function bulkUpdateCandidates(ids: number[], data: Partial<User>): Promise<void> {
  await apiFetch('/users/batch-update', {
    method: 'POST',
    body: JSON.stringify({ ids, data })
  });
}

// Bulk delete candidates
export async function bulkDeleteCandidates(ids: number[]): Promise<void> {
  await apiFetch('/users/batch-delete', {
    method: 'POST',
    body: JSON.stringify({ ids })
  });
}

export async function createUser(userData: Partial<User>): Promise<User> {
  return apiFetch<User>('/users', {
    method: 'POST',
    body: JSON.stringify(userData),
  });
}

export async function updateUser(id: number, userData: Partial<User>): Promise<User> {
  return apiFetch<User>(`/users/${id}`, {
    method: 'PUT',
    body: JSON.stringify(userData),
  });
}

export async function deleteUser(id: number): Promise<void> {
  await apiFetch<void>(`/users/${id}`, {
    method: 'DELETE',
  });
}

export async function updatePassword(data: { password?: string; reset_token?: string; new_password?: string }): Promise<void> {
  await apiFetch<void>(`/auth/reset-password`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function forgotPassword(email: string): Promise<{ success: boolean; message: string; reset_token?: string; email?: string; first_name?: string }> {
  return apiFetch<any>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

// Category CRUD operations
export async function fetchCategories(search?: string): Promise<Category[]> {
  const queryParams = search ? `?search=${encodeURIComponent(search)}` : '';
  return apiFetch<Category[]>(`/categories${queryParams}`);
}

export async function createCategory(categoryData: Partial<Category>): Promise<Category> {
  return apiFetch<Category>('/categories', {
    method: 'POST',
    body: JSON.stringify(categoryData),
  });
}

export async function updateCategory(id: number, categoryData: Partial<Category>): Promise<Category> {
  return apiFetch<Category>(`/categories/${id}`, {
    method: 'PUT',
    body: JSON.stringify(categoryData),
  });
}

export async function deleteCategory(id: number): Promise<void> {
  await apiFetch<void>(`/categories/${id}`, {
    method: 'DELETE',
  });
}

// UseCase CRUD operations
export async function fetchUseCases(search?: string): Promise<UseCase[]> {
  const queryParams = search ? `?search=${encodeURIComponent(search)}` : '';
  return apiFetch<UseCase[]>(`/use-cases${queryParams}`);
}

export async function createUseCase(useCaseData: Partial<UseCase>): Promise<UseCase> {
  return apiFetch<UseCase>('/use-cases', {
    method: 'POST',
    body: JSON.stringify(useCaseData),
  });
}

export async function updateUseCase(id: number, useCaseData: Partial<UseCase>): Promise<UseCase> {
  return apiFetch<UseCase>(`/use-cases/${id}`, {
    method: 'PUT',
    body: JSON.stringify(useCaseData),
  });
}

export async function deleteUseCase(id: number): Promise<void> {
  await apiFetch<void>(`/use-cases/${id}`, {
    method: 'DELETE',
  });
}

export async function generateUseCaseScenario(payload: {
  scenario_title: string;
  industry: string;
  role_practiced: string;
  difficulty?: string;
  situation_description: string;
  system_prompt_hint?: string;
  category_name?: string;
}): Promise<GeneratedUseCaseScenario> {
  return apiFetch<GeneratedUseCaseScenario>('/use-cases/generate-scenario', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// Content APIs (courses + assessments)
export async function fetchCourseRecords(params: {
  search?: string;
  category?: string;
  status?: string;
  sort?: string;
} = {}): Promise<CourseContent[]> {
  const queryParams = new URLSearchParams({
    ...(params.search ? { search: params.search } : {}),
    ...(params.category ? { category: params.category } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.sort ? { sort: params.sort } : {}),
  });
  const query = queryParams.toString();
  return apiFetch<CourseContent[]>(`/content/courses${query ? `?${query}` : ''}`);
}

export async function generateCourseDraft(payload: {
  source_type: "pdf" | "video" | "video_url";
  file?: File;
  source_url?: string;
  question_count?: number;
  generate_presenter?: boolean;
  presenter_name?: string;
  presenter_voice?: string;
}): Promise<GeneratedCourseDraft> {
  const formData = new FormData();
  formData.append("source_type", payload.source_type);
  formData.append("question_count", String(payload.question_count ?? 5));
  formData.append("generate_presenter", String(Boolean(payload.generate_presenter ?? true)));
  if (payload.presenter_name) {
    formData.append("presenter_name", payload.presenter_name);
  }
  if (payload.presenter_voice) {
    formData.append("presenter_voice", payload.presenter_voice);
  }
  if (payload.source_url) {
    formData.append("source_url", payload.source_url);
  }
  if (payload.file) {
    formData.append("file", payload.file);
  }

  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  const headers: HeadersInit = {};
  if (token) {
    (headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${getApiBase()}/content/courses/generate-draft`, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!response.ok) {
    if (response.status === 401) {
      clearAuthSession();
    }
    const errorText = await response.text();
    const error = new Error(errorText || `HTTP ${response.status}`) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }

  return response.json();
}

export async function createCourseRecord(courseData: Partial<CourseContent>): Promise<CourseContent> {
  return apiFetch<CourseContent>('/content/courses', {
    method: 'POST',
    body: JSON.stringify(courseData),
  });
}

export async function updateCourseRecord(id: number, courseData: Partial<CourseContent>): Promise<CourseContent> {
  return apiFetch<CourseContent>(`/content/courses/${id}`, {
    method: 'PUT',
    body: JSON.stringify(courseData),
  });
}

export async function publishCourseRecord(id: number): Promise<{ success: boolean; id: number; status: string; version: number }> {
  return apiFetch(`/content/courses/${id}/publish`, { method: 'POST' });
}

export async function unpublishCourseRecord(id: number): Promise<{ success: boolean; id: number; status: string; version: number }> {
  return apiFetch(`/content/courses/${id}/unpublish`, { method: 'POST' });
}

export async function deleteCourseRecord(id: number): Promise<void> {
  await apiFetch(`/content/courses/${id}`, { method: 'DELETE' });
}

export async function fetchAssessmentRecords(params: {
  search?: string;
  status?: string;
  course_id?: number;
  sort?: string;
} = {}): Promise<AssessmentContent[]> {
  const queryParams = new URLSearchParams({
    ...(params.search ? { search: params.search } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.course_id ? { course_id: String(params.course_id) } : {}),
    ...(params.sort ? { sort: params.sort } : {}),
  });
  const query = queryParams.toString();
  return apiFetch<AssessmentContent[]>(`/content/assessments${query ? `?${query}` : ''}`);
}

export async function createAssessmentRecord(assessmentData: Partial<AssessmentContent>): Promise<AssessmentContent> {
  return apiFetch<AssessmentContent>('/content/assessments', {
    method: 'POST',
    body: JSON.stringify(assessmentData),
  });
}

export async function updateAssessmentRecord(id: number, assessmentData: Partial<AssessmentContent>): Promise<AssessmentContent> {
  return apiFetch<AssessmentContent>(`/content/assessments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(assessmentData),
  });
}

export async function publishAssessmentRecord(id: number): Promise<{ success: boolean; id: number; status: string; version: number }> {
  return apiFetch(`/content/assessments/${id}/publish`, { method: 'POST' });
}

export async function unpublishAssessmentRecord(id: number): Promise<{ success: boolean; id: number; status: string; version: number }> {
  return apiFetch(`/content/assessments/${id}/unpublish`, { method: 'POST' });
}

export async function deleteAssessmentRecord(id: number): Promise<void> {
  await apiFetch(`/content/assessments/${id}`, { method: 'DELETE' });
}

// Finance APIs
export async function fetchFinanceSummary(): Promise<FinanceSummary> {
  return apiFetch<FinanceSummary>('/finance/summary');
}

export async function fetchFinanceRecords(params: {
  status?: FinanceRecordStatus;
  search?: string;
  limit?: number;
} = {}): Promise<FinanceRecord[]> {
  const queryParams = new URLSearchParams({
    ...(params.status ? { status: params.status } : {}),
    ...(params.search ? { search: params.search } : {}),
    ...(params.limit ? { limit: String(params.limit) } : {}),
  });
  const query = queryParams.toString();
  return apiFetch<FinanceRecord[]>(`/finance/records${query ? `?${query}` : ''}`);
}

export async function createFinanceRecord(
  recordType: FinanceRecordType,
  payload: Partial<FinanceRecord>,
): Promise<FinanceRecord> {
  const endpoint = `/finance/${recordType === 'revenue' ? 'revenue' : `${recordType}s`}`;
  return apiFetch<FinanceRecord>(endpoint, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// University Academic Ops APIs
export async function fetchUniversityCohorts(params: {
  search?: string;
  status?: string;
  department?: string;
  program?: string;
} = {}): Promise<UniversityCohort[]> {
  const queryParams = new URLSearchParams({
    ...(params.search ? { search: params.search } : {}),
    ...(params.status ? { status: params.status } : {}),
    ...(params.department ? { department: params.department } : {}),
    ...(params.program ? { program: params.program } : {}),
  });
  const query = queryParams.toString();
  return apiFetch<UniversityCohort[]>(`/university/cohorts${query ? `?${query}` : ''}`);
}

export async function createUniversityCohort(payload: Partial<UniversityCohort>): Promise<UniversityCohort> {
  return apiFetch<UniversityCohort>('/university/cohorts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateUniversityCohort(id: number, payload: Partial<UniversityCohort>): Promise<UniversityCohort> {
  return apiFetch<UniversityCohort>(`/university/cohorts/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function fetchUniversityCohortMemberships(
  cohortId: number,
  role?: 'student' | 'teacher' | 'principal',
): Promise<UniversityCohortMembership[]> {
  const query = role ? `?role=${encodeURIComponent(role)}` : '';
  return apiFetch<UniversityCohortMembership[]>(`/university/cohorts/${cohortId}/memberships${query}`);
}

export async function addUniversityCohortMembership(
  cohortId: number,
  payload: { user_id: number; role: 'student' | 'teacher' | 'principal' },
): Promise<UniversityCohortMembership | { success: boolean; id: number; message?: string }> {
  return apiFetch(`/university/cohorts/${cohortId}/memberships`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function bulkEnrollUniversityCohortStudents(
  cohortId: number,
  file: File,
): Promise<UniversityBulkEnrollmentResponse> {
  return apiUpload<UniversityBulkEnrollmentResponse>(`/university/cohorts/${cohortId}/memberships/bulk-enroll`, file);
}

export async function fetchUniversityAssignments(params: {
  cohort_id?: number;
  course_id?: number;
  teacher_id?: number;
} = {}): Promise<UniversityCourseAssignment[]> {
  const queryParams = new URLSearchParams({
    ...(params.cohort_id ? { cohort_id: String(params.cohort_id) } : {}),
    ...(params.course_id ? { course_id: String(params.course_id) } : {}),
    ...(params.teacher_id ? { teacher_id: String(params.teacher_id) } : {}),
  });
  const query = queryParams.toString();
  return apiFetch<UniversityCourseAssignment[]>(`/university/assignments${query ? `?${query}` : ''}`);
}

export async function createUniversityAssignment(payload: {
  cohort_id: number;
  course_id: number;
  assigned_teacher_id?: number | null;
  due_at?: string | null;
  mandatory?: boolean;
  metadata_fields?: Record<string, any>;
}): Promise<UniversityCourseAssignment> {
  return apiFetch<UniversityCourseAssignment>('/university/assignments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUniversityAssignmentActivity(
  assignmentId: number,
): Promise<UniversityStudentCourseActivity[]> {
  return apiFetch<UniversityStudentCourseActivity[]>(`/university/assignments/${assignmentId}/activity`);
}

export async function upsertUniversityAssignmentActivity(
  assignmentId: number,
  payload: {
    student_id: number;
    status?: 'not_started' | 'in_progress' | 'completed';
    progress_percent?: number;
    metadata_fields?: Record<string, any>;
  },
): Promise<UniversityStudentCourseActivity> {
  return apiFetch<UniversityStudentCourseActivity>(`/university/assignments/${assignmentId}/activity`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUniversityAssignmentReviews(
  assignmentId: number,
  studentId?: number,
): Promise<UniversityTeacherReview[]> {
  const query = studentId ? `?student_id=${encodeURIComponent(String(studentId))}` : '';
  return apiFetch<UniversityTeacherReview[]>(`/university/assignments/${assignmentId}/reviews${query}`);
}

export async function upsertUniversityTeacherReview(
  assignmentId: number,
  payload: { student_id: number; reaction: 'thumbs_up' | 'thumbs_down'; note?: string },
): Promise<UniversityTeacherReview> {
  return apiFetch<UniversityTeacherReview>(`/university/assignments/${assignmentId}/reviews`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUniversityAssessmentAssignments(params: {
  cohort_id?: number;
  assessment_id?: number;
  teacher_id?: number;
} = {}): Promise<UniversityAssessmentAssignment[]> {
  const queryParams = new URLSearchParams({
    ...(params.cohort_id ? { cohort_id: String(params.cohort_id) } : {}),
    ...(params.assessment_id ? { assessment_id: String(params.assessment_id) } : {}),
    ...(params.teacher_id ? { teacher_id: String(params.teacher_id) } : {}),
  });
  const query = queryParams.toString();
  return apiFetch<UniversityAssessmentAssignment[]>(`/university/assessment-assignments${query ? `?${query}` : ''}`);
}

export async function createUniversityAssessmentAssignment(payload: {
  cohort_id: number;
  assessment_id: number;
  assigned_teacher_id?: number | null;
  due_at?: string | null;
  mandatory?: boolean;
  metadata_fields?: Record<string, any>;
}): Promise<UniversityAssessmentAssignment> {
  return apiFetch<UniversityAssessmentAssignment>('/university/assessment-assignments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUniversityAssessmentAssignmentActivity(
  assignmentId: number,
): Promise<UniversityStudentAssessmentActivity[]> {
  return apiFetch<UniversityStudentAssessmentActivity[]>(`/university/assessment-assignments/${assignmentId}/activity`);
}

export async function upsertUniversityAssessmentAssignmentActivity(
  assignmentId: number,
  payload: {
    student_id: number;
    status?: 'not_started' | 'in_progress' | 'completed';
    progress_percent?: number;
    metadata_fields?: Record<string, any>;
  },
): Promise<UniversityStudentAssessmentActivity> {
  return apiFetch<UniversityStudentAssessmentActivity>(`/university/assessment-assignments/${assignmentId}/activity`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUniversityAssessmentAssignmentReviews(
  assignmentId: number,
  studentId?: number,
): Promise<UniversityTeacherAssessmentReview[]> {
  const query = studentId ? `?student_id=${encodeURIComponent(String(studentId))}` : '';
  return apiFetch<UniversityTeacherAssessmentReview[]>(`/university/assessment-assignments/${assignmentId}/reviews${query}`);
}

export async function upsertUniversityAssessmentTeacherReview(
  assignmentId: number,
  payload: { student_id: number; reaction: 'thumbs_up' | 'thumbs_down'; note?: string },
): Promise<UniversityTeacherAssessmentReview> {
  return apiFetch<UniversityTeacherAssessmentReview>(`/university/assessment-assignments/${assignmentId}/reviews`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchUniversityOverview(params: {
  cohort_id?: number;
  limit?: number;
} = {}): Promise<UniversityOverviewReport> {
  const queryParams = new URLSearchParams({
    ...(params.cohort_id ? { cohort_id: String(params.cohort_id) } : {}),
    ...(params.limit ? { limit: String(params.limit) } : {}),
  });
  const query = queryParams.toString();
  return apiFetch<UniversityOverviewReport>(`/university/reports/overview${query ? `?${query}` : ''}`);
}

export async function fetchUniversityReminderConfig(): Promise<UniversityReminderConfig> {
  return apiFetch<UniversityReminderConfig>('/university/reminders/config');
}

export async function updateUniversityReminderConfig(payload: {
  enabled?: boolean;
  interval_minutes?: number;
  due_soon_window_hours?: number;
}): Promise<UniversityReminderConfig & { success?: boolean }> {
  return apiFetch<UniversityReminderConfig & { success?: boolean }>('/university/reminders/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function runUniversityPendingReminders(params: {
  dry_run?: boolean;
  due_soon_window_hours?: number;
} = {}): Promise<UniversityReminderRunSummary> {
  const query = new URLSearchParams({
    dry_run: String(Boolean(params.dry_run)),
    ...(params.due_soon_window_hours ? { due_soon_window_hours: String(params.due_soon_window_hours) } : {}),
  });
  return apiFetch<UniversityReminderRunSummary>(`/university/reminders/pending?${query.toString()}`, {
    method: 'POST',
  });
}

// Dashboard stats
export async function fetchDashboardStats(): Promise<DashboardStats> {
  return apiFetch<DashboardStats>('/dashboard/stats');
}

// Admin login
export async function adminLogin(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  return apiFetch<any>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  });
}

export async function userSignup(data: { email: string; password: string; first_name?: string; last_name?: string }): Promise<{ user: AuthUser; token: string; requires_verification: boolean }> {
  const result = await apiFetch<any>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(data)
  });
  return {
    user: result.user as AuthUser,
    token: result.token,
    requires_verification: false
  };
}

export async function userLogin(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const result = await adminLogin(email, password);
  return {
    token: result.token,
    user: result.user as unknown as AuthUser
  };
}

export async function verifyEmail(token: string): Promise<{ success: boolean; token: string; user: AuthUser }> {
  return apiFetch<any>(`/auth/verify-email?token=${token}`);
}

export async function resendVerification(email: string): Promise<{ success: boolean; message?: string; verification_token?: string; first_name?: string }> {
  return apiFetch<any>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export async function sendVerificationEmail(email: string, firstName: string, verificationToken: string, appUrl: string): Promise<void> {
  // Logic exists in backend
}

export async function sendWelcomeEmail(email: string, firstName: string, appUrl: string): Promise<void> {
  // Logic exists in backend
}

export async function sendPasswordResetEmail(email: string, firstName: string, resetToken: string, appUrl: string): Promise<void> {
  // Logic exists in backend
}

export async function generateMagicToken(
  userId: number,
): Promise<{ success: boolean; message?: string; provider?: string; token?: string; login_url?: string }> {
  return apiFetch<any>(`/auth/generate-token/${userId}`, { method: 'POST' });
}

export async function generateMagicLink(
  email: string,
): Promise<{ success: boolean; token?: string; login_url?: string; provider?: string; message?: string }> {
  return apiFetch('/auth/generate-magic-link', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export async function verifyMagicLink(token: string): Promise<{ success: boolean; token: string; user: AuthUser; message?: string }> {
  return apiFetch<any>(`/auth/verify-magic-link?token=${token}`);
}

export async function sendMagicLinkEmail(email: string, firstName: string, loginToken: string, appUrl: string): Promise<void> {
  // Logic exists in backend
}
