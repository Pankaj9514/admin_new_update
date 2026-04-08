"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, RefreshCw, ThumbsDown, ThumbsUp, University } from "lucide-react";
import {
  addUniversityCohortMembership,
  bulkEnrollUniversityCohortStudents,
  createUniversityAssessmentAssignment,
  createUniversityAssignment,
  fetchAssessmentRecords,
  createUniversityCohort,
  fetchCourseRecords,
  fetchUniversityAssessmentAssignmentActivity,
  fetchUniversityAssessmentAssignmentReviews,
  fetchUniversityAssessmentAssignments,
  fetchUniversityAssignmentActivity,
  fetchUniversityAssignmentReviews,
  fetchUniversityAssignments,
  fetchUniversityCohortMemberships,
  fetchUniversityCohorts,
  fetchUniversityOverview,
  fetchUniversityReminderConfig,
  fetchUsers,
  runUniversityPendingReminders,
  updateUniversityReminderConfig,
  upsertUniversityAssessmentAssignmentActivity,
  upsertUniversityAssessmentTeacherReview,
  upsertUniversityAssignmentActivity,
  upsertUniversityTeacherReview,
} from "@/lib/database";
import type {
  AssessmentContent,
  CourseContent,
  UniversityBulkEnrollmentResponse,
  UniversityAssessmentAssignment,
  UniversityCohort,
  UniversityCohortMembership,
  UniversityCourseAssignment,
  UniversityOverviewReport,
  UniversityReminderConfig,
  UniversityReminderRunSummary,
  UniversityStudentAssessmentActivity,
  UniversityStudentCourseActivity,
  UniversityTeacherAssessmentReview,
  UniversityTeacherReview,
  User,
} from "@/lib/types";
import { useToast } from "@/hooks/use-toast";

const EMPTY_OVERVIEW: UniversityOverviewReport = {
  summary: { cohorts: 0, assignments: 0, assessment_assignments: 0, total_assignments: 0, students: 0, teachers: 0 },
  progress: { not_started: 0, in_progress: 0, completed: 0 },
  reviews: { thumbs_up: 0, thumbs_down: 0 },
  recent_activity: [],
};

const DEFAULT_REMINDER_CONFIG: UniversityReminderConfig = {
  enabled: false,
  interval_minutes: 60,
  due_soon_window_hours: 24,
  last_run_at: null,
};

const PROGRESS_OPTIONS = [
  { value: "not_started", label: "Not Started" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
] as const;

const REVIEW_OPTIONS = [
  { value: "thumbs_up", label: "Thumbs Up" },
  { value: "thumbs_down", label: "Thumbs Down" },
] as const;

type ActivityDraft = {
  status: "not_started" | "in_progress" | "completed";
  progressPercent: number;
};

type WorkspaceSection = "overview" | "setup" | "course" | "assessment" | "automation";

const WORKSPACE_SECTIONS: Array<{ key: WorkspaceSection; label: string; description: string }> = [
  { key: "overview", label: "Overview", description: "Snapshot, pulse, and recent operations." },
  { key: "setup", label: "Setup", description: "Cohorts, memberships, and bulk enrollment." },
  { key: "course", label: "Course", description: "Course assignment, progress, and reviews." },
  { key: "assessment", label: "Assessment", description: "Assessment assignment, tracking, and reviews." },
  { key: "automation", label: "Automation", description: "Deadline reminders and notification controls." },
];

const BULK_ENROLL_CSV_TEMPLATE = [
  "email,first_name,last_name,phone",
  "student1.cse.s6a@testuniversity.edu,Aarav,Sharma,+919000000001",
  "student2.cse.s6a@testuniversity.edu,Diya,Verma,+919000000002",
].join("\n");

const fullName = (user: { first_name?: string | null; last_name?: string | null; email?: string }) => {
  const combined = `${user.first_name || ""} ${user.last_name || ""}`.trim();
  return combined || user.email || "Unknown User";
};

export default function AcademicOpsPage() {
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [workspaceSection, setWorkspaceSection] = useState<WorkspaceSection>("overview");
  const [opsView, setOpsView] = useState<"course" | "assessment">("course");
  const [saving, setSaving] = useState(false);
  const [savingActivityForStudent, setSavingActivityForStudent] = useState<number | null>(null);
  const [savingAssessmentActivityForStudent, setSavingAssessmentActivityForStudent] = useState<number | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [submittingAssessmentReview, setSubmittingAssessmentReview] = useState(false);

  const [overview, setOverview] = useState<UniversityOverviewReport>(EMPTY_OVERVIEW);
  const [reminderConfig, setReminderConfig] = useState<UniversityReminderConfig>(DEFAULT_REMINDER_CONFIG);
  const [savingReminderConfig, setSavingReminderConfig] = useState(false);
  const [runningReminders, setRunningReminders] = useState<"dry_run" | "live" | null>(null);
  const [lastReminderSummary, setLastReminderSummary] = useState<UniversityReminderRunSummary | null>(null);
  const [cohorts, setCohorts] = useState<UniversityCohort[]>([]);
  const [assignments, setAssignments] = useState<UniversityCourseAssignment[]>([]);
  const [assessmentAssignments, setAssessmentAssignments] = useState<UniversityAssessmentAssignment[]>([]);
  const [courses, setCourses] = useState<CourseContent[]>([]);
  const [assessments, setAssessments] = useState<AssessmentContent[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const [selectedCohortId, setSelectedCohortId] = useState<string>("");
  const [cohortMemberships, setCohortMemberships] = useState<UniversityCohortMembership[]>([]);
  const [bulkEnrollFile, setBulkEnrollFile] = useState<File | null>(null);
  const [bulkEnrollInputKey, setBulkEnrollInputKey] = useState(0);
  const [bulkEnrolling, setBulkEnrolling] = useState(false);
  const [bulkEnrollResult, setBulkEnrollResult] = useState<UniversityBulkEnrollmentResponse | null>(null);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>("");
  const [assignmentActivity, setAssignmentActivity] = useState<UniversityStudentCourseActivity[]>([]);
  const [assignmentReviews, setAssignmentReviews] = useState<UniversityTeacherReview[]>([]);
  const [activityDrafts, setActivityDrafts] = useState<Record<number, ActivityDraft>>({});
  const [selectedAssessmentAssignmentId, setSelectedAssessmentAssignmentId] = useState<string>("");
  const [assessmentAssignmentActivity, setAssessmentAssignmentActivity] = useState<UniversityStudentAssessmentActivity[]>([]);
  const [assessmentAssignmentReviews, setAssessmentAssignmentReviews] = useState<UniversityTeacherAssessmentReview[]>([]);
  const [assessmentActivityDrafts, setAssessmentActivityDrafts] = useState<Record<number, ActivityDraft>>({});

  const [cohortForm, setCohortForm] = useState({
    code: "",
    name: "",
    department: "",
    program: "",
    semester: "",
    batch: "",
    section: "",
    academic_year: "",
  });

  const [membershipForm, setMembershipForm] = useState({
    cohortId: "",
    userId: "",
    role: "student",
  });

  const [assignmentForm, setAssignmentForm] = useState({
    cohortId: "",
    courseId: "",
    teacherId: "",
    dueAt: "",
    mandatory: true,
  });
  const [assessmentAssignmentForm, setAssessmentAssignmentForm] = useState({
    cohortId: "",
    assessmentId: "",
    teacherId: "",
    dueAt: "",
    mandatory: true,
  });

  const [reviewForm, setReviewForm] = useState({
    studentId: "",
    reaction: "thumbs_up",
    note: "",
  });
  const [assessmentReviewForm, setAssessmentReviewForm] = useState({
    studentId: "",
    reaction: "thumbs_up",
    note: "",
  });

  const teacherUsers = useMemo(
    () =>
      users.filter((user) => {
        const role = String(user.user_type || "").toLowerCase();
        return role === "teacher" || role === "principal" || role === "admin";
      }),
    [users],
  );

  const handleDownloadBulkTemplate = () => {
    const blob = new Blob([BULK_ENROLL_CSV_TEMPLATE], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.setAttribute("download", "student_bulk_enrollment_template.csv");
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  const parseBulkEnrollError = (error: unknown): string => {
    const fallback = "Could not process CSV enrollment file.";
    if (!(error instanceof Error)) return fallback;

    const raw = String(error.message || "").trim();
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw) as { detail?: string };
      if (parsed && typeof parsed.detail === "string" && parsed.detail.trim()) {
        return parsed.detail.trim();
      }
    } catch {
      // Response might already be plain text.
    }
    return raw;
  };

  const studentUsers = useMemo(
    () =>
      users.filter((user) => {
        const role = String(user.user_type || "").toLowerCase();
        return role === "student" || role === "candidate" || role === "";
      }),
    [users],
  );

  const selectedAssignment = useMemo(
    () => assignments.find((assignment) => assignment.id === Number(selectedAssignmentId)) || null,
    [assignments, selectedAssignmentId],
  );
  const selectedAssessmentAssignment = useMemo(
    () => assessmentAssignments.find((assignment) => assignment.id === Number(selectedAssessmentAssignmentId)) || null,
    [assessmentAssignments, selectedAssessmentAssignmentId],
  );

  const loadMemberships = useCallback(
    async (cohortId: number) => {
      try {
        const rows = await fetchUniversityCohortMemberships(cohortId);
        setCohortMemberships(rows);
      } catch (error) {
        setCohortMemberships([]);
        toast({
          title: "Membership load failed",
          description: error instanceof Error ? error.message : "Could not load cohort memberships.",
          variant: "destructive",
        });
      }
    },
    [toast],
  );

  const loadAssignmentDetails = useCallback(
    async (assignmentId: number) => {
      try {
        const [activityRows, reviewRows] = await Promise.all([
          fetchUniversityAssignmentActivity(assignmentId),
          fetchUniversityAssignmentReviews(assignmentId),
        ]);
        setAssignmentActivity(activityRows);
        setAssignmentReviews(reviewRows);

        const nextDrafts: Record<number, ActivityDraft> = {};
        activityRows.forEach((row) => {
          nextDrafts[row.student_id] = {
            status: row.status,
            progressPercent: Number(row.progress_percent || 0),
          };
        });
        setActivityDrafts(nextDrafts);

        if (activityRows.length > 0 && !reviewForm.studentId) {
          setReviewForm((prev) => ({
            ...prev,
            studentId: String(activityRows[0].student_id),
          }));
        }
      } catch (error) {
        setAssignmentActivity([]);
        setAssignmentReviews([]);
        toast({
          title: "Assignment details unavailable",
          description: error instanceof Error ? error.message : "Could not load assignment details.",
          variant: "destructive",
        });
      }
    },
    [reviewForm.studentId, toast],
  );

  const loadAssessmentAssignmentDetails = useCallback(
    async (assignmentId: number) => {
      try {
        const [activityRows, reviewRows] = await Promise.all([
          fetchUniversityAssessmentAssignmentActivity(assignmentId),
          fetchUniversityAssessmentAssignmentReviews(assignmentId),
        ]);
        setAssessmentAssignmentActivity(activityRows);
        setAssessmentAssignmentReviews(reviewRows);

        const nextDrafts: Record<number, ActivityDraft> = {};
        activityRows.forEach((row) => {
          nextDrafts[row.student_id] = {
            status: row.status,
            progressPercent: Number(row.progress_percent || 0),
          };
        });
        setAssessmentActivityDrafts(nextDrafts);

        if (activityRows.length > 0 && !assessmentReviewForm.studentId) {
          setAssessmentReviewForm((prev) => ({
            ...prev,
            studentId: String(activityRows[0].student_id),
          }));
        }
      } catch (error) {
        setAssessmentAssignmentActivity([]);
        setAssessmentAssignmentReviews([]);
        toast({
          title: "Assessment assignment details unavailable",
          description: error instanceof Error ? error.message : "Could not load assessment assignment details.",
          variant: "destructive",
        });
      }
    },
    [assessmentReviewForm.studentId, toast],
  );

  const loadAll = useCallback(async () => {
    const [
      nextOverview,
      nextReminderConfig,
      nextCohorts,
      nextAssignments,
      nextAssessmentAssignments,
      nextCourses,
      nextAssessments,
      usersResponse,
    ] = await Promise.all([
      fetchUniversityOverview({ limit: 25 }),
      fetchUniversityReminderConfig(),
      fetchUniversityCohorts(),
      fetchUniversityAssignments(),
      fetchUniversityAssessmentAssignments(),
      fetchCourseRecords({}),
      fetchAssessmentRecords({}),
      fetchUsers({ page: 1, page_size: 500 }),
    ]);
    setOverview(nextOverview);
    setReminderConfig(nextReminderConfig);
    setCohorts(nextCohorts);
    setAssignments(nextAssignments);
    setAssessmentAssignments(nextAssessmentAssignments);
    setCourses(nextCourses);
    setAssessments(nextAssessments);
    setUsers(usersResponse.items || []);

    const defaultCohortId = selectedCohortId || (nextCohorts[0] ? String(nextCohorts[0].id) : "");
    setSelectedCohortId(defaultCohortId);
    if (defaultCohortId) {
      setMembershipForm((prev) => ({ ...prev, cohortId: prev.cohortId || defaultCohortId }));
      setAssignmentForm((prev) => ({ ...prev, cohortId: prev.cohortId || defaultCohortId }));
      setAssessmentAssignmentForm((prev) => ({ ...prev, cohortId: prev.cohortId || defaultCohortId }));
      await loadMemberships(Number(defaultCohortId));
    } else {
      setCohortMemberships([]);
    }

    const defaultAssignmentId = selectedAssignmentId || (nextAssignments[0] ? String(nextAssignments[0].id) : "");
    setSelectedAssignmentId(defaultAssignmentId);
    if (defaultAssignmentId) {
      await loadAssignmentDetails(Number(defaultAssignmentId));
    } else {
      setAssignmentActivity([]);
      setAssignmentReviews([]);
    }

    const defaultAssessmentAssignmentId =
      selectedAssessmentAssignmentId || (nextAssessmentAssignments[0] ? String(nextAssessmentAssignments[0].id) : "");
    setSelectedAssessmentAssignmentId(defaultAssessmentAssignmentId);
    if (defaultAssessmentAssignmentId) {
      await loadAssessmentAssignmentDetails(Number(defaultAssessmentAssignmentId));
    } else {
      setAssessmentAssignmentActivity([]);
      setAssessmentAssignmentReviews([]);
    }
  }, [
    loadAssessmentAssignmentDetails,
    loadAssignmentDetails,
    loadMemberships,
    selectedAssessmentAssignmentId,
    selectedAssignmentId,
    selectedCohortId,
  ]);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      setLoading(true);
      try {
        await loadAll();
      } catch (error) {
        if (!mounted) return;
        toast({
          title: "Academic Ops unavailable",
          description: error instanceof Error ? error.message : "Failed to load university workflow data.",
          variant: "destructive",
        });
      } finally {
        if (mounted) setLoading(false);
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [loadAll, toast]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadAll();
    } catch (error) {
      toast({
        title: "Refresh failed",
        description: error instanceof Error ? error.message : "Could not refresh university workflow data.",
        variant: "destructive",
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleWorkspaceSectionChange = (section: WorkspaceSection) => {
    setWorkspaceSection(section);
    if (section === "course") setOpsView("course");
    if (section === "assessment") setOpsView("assessment");
  };

  const handleReminderConfigSave = async () => {
    setSavingReminderConfig(true);
    try {
      const response = await updateUniversityReminderConfig({
        enabled: Boolean(reminderConfig.enabled),
        interval_minutes: Math.max(15, Number(reminderConfig.interval_minutes || 60)),
        due_soon_window_hours: Math.max(1, Number(reminderConfig.due_soon_window_hours || 24)),
      });
      setReminderConfig({
        enabled: Boolean(response.enabled),
        interval_minutes: Number(response.interval_minutes || 60),
        due_soon_window_hours: Number(response.due_soon_window_hours || 24),
        last_run_at: response.last_run_at ?? null,
      });
      toast({
        title: "Reminder settings saved",
        description: "Deadline reminder automation preferences are updated.",
      });
    } catch (error) {
      toast({
        title: "Reminder settings failed",
        description: error instanceof Error ? error.message : "Could not save reminder settings.",
        variant: "destructive",
      });
    } finally {
      setSavingReminderConfig(false);
    }
  };

  const handleRunReminders = async (dryRun: boolean) => {
    setRunningReminders(dryRun ? "dry_run" : "live");
    try {
      const summary = await runUniversityPendingReminders({
        dry_run: dryRun,
        due_soon_window_hours: Number(reminderConfig.due_soon_window_hours || 24),
      });
      setLastReminderSummary(summary);
      if (!dryRun) {
        const latestConfig = await fetchUniversityReminderConfig();
        setReminderConfig(latestConfig);
      }
      toast({
        title: dryRun ? "Dry run completed" : "Reminders sent",
        description: `${summary.total_sent} notifications processed (${summary.total_failed} failed).`,
      });
      const nextOverview = await fetchUniversityOverview({ limit: 25 });
      setOverview(nextOverview);
    } catch (error) {
      toast({
        title: "Reminder run failed",
        description: error instanceof Error ? error.message : "Could not run deadline reminders.",
        variant: "destructive",
      });
    } finally {
      setRunningReminders(null);
    }
  };

  const handleCreateCohort = async () => {
    if (!cohortForm.code.trim() || !cohortForm.name.trim() || !cohortForm.department.trim() || !cohortForm.program.trim()) {
      toast({
        title: "Missing fields",
        description: "Code, name, department, and program are required.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const created = await createUniversityCohort({
        ...cohortForm,
        status: "active",
      });
      setCohortForm({
        code: "",
        name: "",
        department: "",
        program: "",
        semester: "",
        batch: "",
        section: "",
        academic_year: "",
      });
      setSelectedCohortId(String(created.id));
      setMembershipForm((prev) => ({ ...prev, cohortId: String(created.id) }));
      setAssignmentForm((prev) => ({ ...prev, cohortId: String(created.id) }));
      setAssessmentAssignmentForm((prev) => ({ ...prev, cohortId: String(created.id) }));
      await handleRefresh();
      toast({
        title: "Cohort created",
        description: `${created.code} (${created.department} - ${created.program}) is now available.`,
      });
    } catch (error) {
      toast({
        title: "Create failed",
        description: error instanceof Error ? error.message : "Could not create cohort.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddMembership = async () => {
    const cohortId = Number(membershipForm.cohortId || selectedCohortId);
    const userId = Number(membershipForm.userId);
    if (!cohortId || !userId) {
      toast({
        title: "Missing fields",
        description: "Select both cohort and user before assigning membership.",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      await addUniversityCohortMembership(cohortId, {
        user_id: userId,
        role: "student",
      });
      await loadMemberships(cohortId);
      await handleRefresh();
      setMembershipForm((prev) => ({ ...prev, userId: "" }));
      toast({ title: "Membership assigned", description: "User has been added to the cohort." });
    } catch (error) {
      toast({
        title: "Assign failed",
        description: error instanceof Error ? error.message : "Could not assign cohort membership.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleBulkEnrollStudents = async () => {
    const cohortId = Number(membershipForm.cohortId || selectedCohortId);
    if (!cohortId) {
      toast({
        title: "Missing cohort",
        description: "Select a cohort before uploading CSV enrollments.",
        variant: "destructive",
      });
      return;
    }
    if (!bulkEnrollFile) {
      toast({
        title: "Missing file",
        description: "Choose a CSV file before starting bulk enrollment.",
        variant: "destructive",
      });
      return;
    }

    setBulkEnrolling(true);
    try {
      const response = await bulkEnrollUniversityCohortStudents(cohortId, bulkEnrollFile);
      setBulkEnrollResult(response);
      setBulkEnrollFile(null);
      setBulkEnrollInputKey((prev) => prev + 1);
      await loadMemberships(cohortId);
      const nextOverview = await fetchUniversityOverview({ limit: 25 });
      setOverview(nextOverview);
      toast({
        title: "Bulk enrollment completed",
        description: `Created ${response.summary.created}, duplicates ${response.summary.duplicates}, failed ${response.summary.failed}.`,
      });
    } catch (error) {
      toast({
        title: "Bulk enrollment failed",
        description: parseBulkEnrollError(error),
        variant: "destructive",
      });
    } finally {
      setBulkEnrolling(false);
    }
  };

  const handleCreateAssignment = async () => {
    const cohortId = Number(assignmentForm.cohortId);
    const courseId = Number(assignmentForm.courseId);
    const teacherId = assignmentForm.teacherId ? Number(assignmentForm.teacherId) : null;
    if (!cohortId || !courseId) {
      toast({
        title: "Missing fields",
        description: "Select both cohort and course to create assignment.",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);
    try {
      const created = await createUniversityAssignment({
        cohort_id: cohortId,
        course_id: courseId,
        assigned_teacher_id: teacherId,
        mandatory: assignmentForm.mandatory,
        due_at: assignmentForm.dueAt ? new Date(assignmentForm.dueAt).toISOString() : null,
      });
      setSelectedAssignmentId(String(created.id));
      await handleRefresh();
      toast({ title: "Course assigned", description: "Course assignment created for selected cohort." });
    } catch (error) {
      toast({
        title: "Assignment failed",
        description: error instanceof Error ? error.message : "Could not create assignment.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAssessmentAssignment = async () => {
    const cohortId = Number(assessmentAssignmentForm.cohortId);
    const assessmentId = Number(assessmentAssignmentForm.assessmentId);
    const teacherId = assessmentAssignmentForm.teacherId ? Number(assessmentAssignmentForm.teacherId) : null;
    if (!cohortId || !assessmentId) {
      toast({
        title: "Missing fields",
        description: "Select both cohort and assessment to create assignment.",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);
    try {
      const created = await createUniversityAssessmentAssignment({
        cohort_id: cohortId,
        assessment_id: assessmentId,
        assigned_teacher_id: teacherId,
        mandatory: assessmentAssignmentForm.mandatory,
        due_at: assessmentAssignmentForm.dueAt ? new Date(assessmentAssignmentForm.dueAt).toISOString() : null,
      });
      setSelectedAssessmentAssignmentId(String(created.id));
      await handleRefresh();
      toast({ title: "Assessment assigned", description: "Assessment assignment created for selected cohort." });
    } catch (error) {
      toast({
        title: "Assessment assignment failed",
        description: error instanceof Error ? error.message : "Could not create assessment assignment.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveActivity = async (studentId: number) => {
    const assignmentId = Number(selectedAssignmentId);
    const draft = activityDrafts[studentId];
    if (!assignmentId || !draft) return;

    setSavingActivityForStudent(studentId);
    try {
      await upsertUniversityAssignmentActivity(assignmentId, {
        student_id: studentId,
        status: draft.status,
        progress_percent: Math.max(0, Math.min(100, Number(draft.progressPercent || 0))),
      });
      await loadAssignmentDetails(assignmentId);
      const nextOverview = await fetchUniversityOverview({ limit: 25 });
      setOverview(nextOverview);
      toast({ title: "Progress updated", description: "Student progress saved." });
    } catch (error) {
      toast({
        title: "Progress update failed",
        description: error instanceof Error ? error.message : "Could not update student progress.",
        variant: "destructive",
      });
    } finally {
      setSavingActivityForStudent(null);
    }
  };

  const handleSaveAssessmentActivity = async (studentId: number) => {
    const assignmentId = Number(selectedAssessmentAssignmentId);
    const draft = assessmentActivityDrafts[studentId];
    if (!assignmentId || !draft) return;

    setSavingAssessmentActivityForStudent(studentId);
    try {
      await upsertUniversityAssessmentAssignmentActivity(assignmentId, {
        student_id: studentId,
        status: draft.status,
        progress_percent: Math.max(0, Math.min(100, Number(draft.progressPercent || 0))),
      });
      await loadAssessmentAssignmentDetails(assignmentId);
      const nextOverview = await fetchUniversityOverview({ limit: 25 });
      setOverview(nextOverview);
      toast({ title: "Assessment progress updated", description: "Student assessment progress saved." });
    } catch (error) {
      toast({
        title: "Assessment progress update failed",
        description: error instanceof Error ? error.message : "Could not update student assessment progress.",
        variant: "destructive",
      });
    } finally {
      setSavingAssessmentActivityForStudent(null);
    }
  };

  const handleSubmitReview = async () => {
    const assignmentId = Number(selectedAssignmentId);
    const studentId = Number(reviewForm.studentId);
    if (!assignmentId || !studentId) {
      toast({
        title: "Missing fields",
        description: "Choose assignment and student before posting review.",
        variant: "destructive",
      });
      return;
    }
    setSubmittingReview(true);
    try {
      await upsertUniversityTeacherReview(assignmentId, {
        student_id: studentId,
        reaction: reviewForm.reaction as "thumbs_up" | "thumbs_down",
        note: reviewForm.note.trim() || undefined,
      });
      await loadAssignmentDetails(assignmentId);
      const nextOverview = await fetchUniversityOverview({ limit: 25 });
      setOverview(nextOverview);
      setReviewForm((prev) => ({ ...prev, note: "" }));
      toast({ title: "Review saved", description: "Teacher reaction and note were saved." });
    } catch (error) {
      toast({
        title: "Review failed",
        description: error instanceof Error ? error.message : "Could not save teacher review.",
        variant: "destructive",
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSubmitAssessmentReview = async () => {
    const assignmentId = Number(selectedAssessmentAssignmentId);
    const studentId = Number(assessmentReviewForm.studentId);
    if (!assignmentId || !studentId) {
      toast({
        title: "Missing fields",
        description: "Choose assessment assignment and student before posting review.",
        variant: "destructive",
      });
      return;
    }
    setSubmittingAssessmentReview(true);
    try {
      await upsertUniversityAssessmentTeacherReview(assignmentId, {
        student_id: studentId,
        reaction: assessmentReviewForm.reaction as "thumbs_up" | "thumbs_down",
        note: assessmentReviewForm.note.trim() || undefined,
      });
      await loadAssessmentAssignmentDetails(assignmentId);
      const nextOverview = await fetchUniversityOverview({ limit: 25 });
      setOverview(nextOverview);
      setAssessmentReviewForm((prev) => ({ ...prev, note: "" }));
      toast({ title: "Assessment review saved", description: "Teacher reaction and note were saved for assessment." });
    } catch (error) {
      toast({
        title: "Assessment review failed",
        description: error instanceof Error ? error.message : "Could not save assessment review.",
        variant: "destructive",
      });
    } finally {
      setSubmittingAssessmentReview(false);
    }
  };

  const isCourseMode = opsView === "course";
  const modeDescription = isCourseMode
    ? "Assign courses, monitor progression, and capture faculty feedback."
    : "Assign assessments, monitor completion, and capture faculty evaluations.";
  const modeAssignmentsCount = isCourseMode
    ? overview.summary.assignments
    : overview.summary.assessment_assignments || 0;
  const activeSection =
    WORKSPACE_SECTIONS.find((section) => section.key === workspaceSection) || WORKSPACE_SECTIONS[0];
  const showLeftColumn = workspaceSection === "setup" || workspaceSection === "course" || workspaceSection === "assessment";
  const showFoundationSetup = workspaceSection === "setup";
  const showOperationsStudio = workspaceSection === "course" || workspaceSection === "assessment";
  const showLivePulse = workspaceSection === "overview" || workspaceSection === "course" || workspaceSection === "assessment";
  const showReminderControls = workspaceSection === "overview" || workspaceSection === "automation";
  const showRecentActivity = workspaceSection === "overview" || workspaceSection === "setup" || workspaceSection === "automation";
  const openPageHref = workspaceSection === "assessment" ? "/assessments" : "/courses";
  const openPageLabel = workspaceSection === "assessment" ? "Assessment" : "Course";
  const recentActivity = overview.recent_activity.slice(0, 12);

  if (loading) {
    return (
      <div className="p-6 lg:p-8 flex items-center gap-2 text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading university operations...
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-hidden p-6 lg:p-8 space-y-6 animate-fade-in">
      <div className="pointer-events-none absolute -top-20 -right-20 h-72 w-72 rounded-full bg-gradient-to-br from-orange-200/60 to-amber-100/20 blur-3xl" />
      <div className="pointer-events-none absolute top-60 -left-20 h-72 w-72 rounded-full bg-gradient-to-br from-slate-200/40 to-orange-100/20 blur-3xl" />

      <Card className="relative overflow-hidden border border-[#efcdbd] shadow-lg bg-[#F9E5DA] text-slate-900">
        <CardContent className="p-6 lg:p-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-2">
              <p className="inline-flex items-center rounded-full border border-[#e9c4b4] bg-[#fff5ef] px-3 py-1 text-xs font-semibold tracking-wide text-[#7a4b31]">
                <University className="mr-2 h-3.5 w-3.5" />
                University Control Center
              </p>
              <h1 className="text-2xl lg:text-3xl font-semibold tracking-tight">University Academic Ops</h1>
              <p className="max-w-2xl text-sm text-slate-700">
                Premium workspace for cohort orchestration, assignment delivery, learner progress tracking, and faculty
                feedback. All backend workflows stay exactly the same.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={handleRefresh} disabled={refreshing} className="border-0 bg-white text-slate-900 hover:bg-slate-100">
                {refreshing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
                Sync
              </Button>
              {(workspaceSection === "overview" || workspaceSection === "course" || workspaceSection === "assessment") && (
                <Link href={openPageHref}>
                  <Button variant="outline" className="border-slate-300 bg-transparent text-slate-800 hover:bg-white/80">
                    Open {openPageLabel} Page
                  </Button>
                </Link>
              )}
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#e7c1b0] bg-[#f5d9cb]/70 p-1.5 w-fit">
              {WORKSPACE_SECTIONS.map((section) => (
                <Button
                  key={section.key}
                  variant={workspaceSection === section.key ? "default" : "ghost"}
                  onClick={() => handleWorkspaceSectionChange(section.key)}
                  className={
                    workspaceSection === section.key
                      ? "bg-orange-500 hover:bg-orange-500 text-white"
                      : "text-slate-700 hover:bg-white/80"
                  }
                >
                  {section.label}
                </Button>
              ))}
            </div>
            <div className="inline-flex rounded-lg bg-white/70 px-3 py-1 text-xs text-slate-700">
              {activeSection.description}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-xl border border-[#ebc9ba] bg-white/70 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-600">Cohorts</p>
              <p className="mt-1 text-2xl font-semibold">{overview.summary.cohorts}</p>
            </div>
            <div className="rounded-xl border border-[#ebc9ba] bg-white/70 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-600">Course Assignments</p>
              <p className="mt-1 text-2xl font-semibold">{overview.summary.assignments}</p>
            </div>
            <div className="rounded-xl border border-[#ebc9ba] bg-white/70 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-600">Assessment Assignments</p>
              <p className="mt-1 text-2xl font-semibold">{overview.summary.assessment_assignments || 0}</p>
            </div>
            <div className="rounded-xl border border-[#ebc9ba] bg-white/70 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-600">Students</p>
              <p className="mt-1 text-2xl font-semibold">{overview.summary.students}</p>
            </div>
            <div className="rounded-xl border border-[#ebc9ba] bg-white/70 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-600">Teachers</p>
              <p className="mt-1 text-2xl font-semibold">{overview.summary.teachers}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-12">
        {showLeftColumn && (
        <div className="space-y-6 xl:col-span-8">
          {showFoundationSetup && (
          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle>Foundation Setup</CardTitle>
              <CardDescription>
                Configure cohorts and member mapping first. This block anchors all course and assessment operations.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2">
              <div className="space-y-3">
                <div className="rounded-lg bg-orange-50 px-3 py-2 text-xs font-medium text-orange-700">Create Cohort</div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Code</Label>
                    <Input value={cohortForm.code} onChange={(e) => setCohortForm((prev) => ({ ...prev, code: e.target.value }))} placeholder="CSE-BTECH-S6-A" />
                  </div>
                  <div className="space-y-1">
                    <Label>Name</Label>
                    <Input value={cohortForm.name} onChange={(e) => setCohortForm((prev) => ({ ...prev, name: e.target.value }))} placeholder="B.Tech CSE Sem 6 A" />
                  </div>
                  <div className="space-y-1">
                    <Label>Department</Label>
                    <Input value={cohortForm.department} onChange={(e) => setCohortForm((prev) => ({ ...prev, department: e.target.value }))} placeholder="Computer Science" />
                  </div>
                  <div className="space-y-1">
                    <Label>Program</Label>
                    <Input value={cohortForm.program} onChange={(e) => setCohortForm((prev) => ({ ...prev, program: e.target.value }))} placeholder="B.Tech" />
                  </div>
                  <div className="space-y-1">
                    <Label>Semester</Label>
                    <Input value={cohortForm.semester} onChange={(e) => setCohortForm((prev) => ({ ...prev, semester: e.target.value }))} placeholder="6" />
                  </div>
                  <div className="space-y-1">
                    <Label>Batch</Label>
                    <Input value={cohortForm.batch} onChange={(e) => setCohortForm((prev) => ({ ...prev, batch: e.target.value }))} placeholder="2023-2027" />
                  </div>
                  <div className="space-y-1">
                    <Label>Section</Label>
                    <Input value={cohortForm.section} onChange={(e) => setCohortForm((prev) => ({ ...prev, section: e.target.value }))} placeholder="A" />
                  </div>
                  <div className="space-y-1">
                    <Label>Academic Year</Label>
                    <Input value={cohortForm.academic_year} onChange={(e) => setCohortForm((prev) => ({ ...prev, academic_year: e.target.value }))} placeholder="2026-27" />
                  </div>
                </div>
                <Button onClick={handleCreateCohort} disabled={saving} className="w-full">
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Create Cohort
                </Button>
              </div>

              <div className="space-y-3">
                <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">Cohort Memberships</div>
                <div className="space-y-1">
                  <Label>Cohort</Label>
                  <Select
                    value={membershipForm.cohortId || selectedCohortId}
                    onValueChange={(value) => {
                      setMembershipForm((prev) => ({ ...prev, cohortId: value }));
                      setSelectedCohortId(value);
                      if (value) loadMemberships(Number(value));
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select cohort" />
                    </SelectTrigger>
                    <SelectContent>
                      {cohorts.map((cohort) => (
                        <SelectItem key={cohort.id} value={String(cohort.id)}>
                          {cohort.code} - {cohort.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label>Role</Label>
                    <Select value={membershipForm.role} onValueChange={(value) => setMembershipForm((prev) => ({ ...prev, role: value }))}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="student">Student</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>User</Label>
                    <Select value={membershipForm.userId} onValueChange={(value) => setMembershipForm((prev) => ({ ...prev, userId: value }))}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select user" />
                      </SelectTrigger>
                      <SelectContent>
                        {studentUsers.map((user) => (
                          <SelectItem key={user.id} value={String(user.id)}>
                            {fullName(user)} ({user.email})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <Button onClick={handleAddMembership} disabled={saving} className="w-full" variant="outline">
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Add Membership
                </Button>

                <div className="rounded-md border border-dashed border-border p-3 space-y-2">
                  <p className="text-xs font-semibold text-foreground">Bulk Enroll Students (CSV)</p>
                  <p className="text-[11px] text-muted-foreground">
                    Required column: <span className="font-medium">email</span> (or use <span className="font-medium">user_id</span>).
                  </p>
                  <Button type="button" variant="outline" className="w-full" onClick={handleDownloadBulkTemplate}>
                    Download CSV Template
                  </Button>
                  <Input
                    key={bulkEnrollInputKey}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(event) => setBulkEnrollFile(event.target.files?.[0] || null)}
                  />
                  <Button
                    type="button"
                    onClick={handleBulkEnrollStudents}
                    disabled={bulkEnrolling || !bulkEnrollFile}
                    className="w-full"
                  >
                    {bulkEnrolling ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Upload & Enroll
                  </Button>
                </div>

                {bulkEnrollResult && (
                  <div className="rounded-md border border-border overflow-hidden">
                    <div className="grid grid-cols-4 gap-2 border-b border-border bg-muted/40 px-3 py-2 text-[11px]">
                      <span>Total: {bulkEnrollResult.summary.total_rows}</span>
                      <span className="text-success">Created: {bulkEnrollResult.summary.created}</span>
                      <span className="text-warning">Duplicates: {bulkEnrollResult.summary.duplicates}</span>
                      <span className="text-destructive">Failed: {bulkEnrollResult.summary.failed}</span>
                    </div>
                    <div className="max-h-40 overflow-y-auto">
                      {bulkEnrollResult.results.length === 0 ? (
                        <p className="text-xs text-muted-foreground p-3">No rows were processed.</p>
                      ) : (
                        bulkEnrollResult.results.slice(0, 50).map((row) => (
                          <div key={`${row.row}-${row.email || row.user_id || "unknown"}`} className="px-3 py-2 border-b border-border last:border-b-0 text-xs flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate">
                                Row {row.row}: {row.email || `user_id ${row.user_id || "-"}`}
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate">{row.message}</p>
                            </div>
                            <Badge
                              variant="outline"
                              className={
                                row.status === "created"
                                  ? "bg-success/10 text-success border-success/20"
                                  : row.status === "duplicate"
                                    ? "bg-warning/10 text-warning border-warning/20"
                                    : "bg-destructive/10 text-destructive border-destructive/20"
                              }
                            >
                              {row.status}
                            </Badge>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-md border border-border max-h-44 overflow-y-auto">
                  {cohortMemberships.length === 0 ? (
                    <p className="text-xs text-muted-foreground p-3">No memberships yet for selected cohort.</p>
                  ) : (
                    cohortMemberships.map((membership) => (
                      <div key={membership.id} className="px-3 py-2 border-b border-border last:border-b-0 text-xs flex items-center justify-between gap-2">
                        <span className="truncate">{fullName(membership.user || {})}</span>
                        <Badge variant="outline" className="capitalize">
                          {membership.role}
                        </Badge>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
          )}

          {showOperationsStudio && (
          <div className="space-y-6">
          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle>{isCourseMode ? "Assignment Studio: Course" : "Assignment Studio: Assessment"}</CardTitle>
              <CardDescription>{modeDescription}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {isCourseMode ? (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Cohort</Label>
                      <Select value={assignmentForm.cohortId} onValueChange={(value) => setAssignmentForm((prev) => ({ ...prev, cohortId: value }))}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select cohort" />
                        </SelectTrigger>
                        <SelectContent>
                          {cohorts.map((cohort) => (
                            <SelectItem key={cohort.id} value={String(cohort.id)}>
                              {cohort.code} - {cohort.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Course</Label>
                      <Select value={assignmentForm.courseId} onValueChange={(value) => setAssignmentForm((prev) => ({ ...prev, courseId: value }))}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select course" />
                        </SelectTrigger>
                        <SelectContent>
                          {courses.map((course) => (
                            <SelectItem key={course.id} value={String(course.id)}>
                              {course.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Assigned Teacher (Optional)</Label>
                      <Select value={assignmentForm.teacherId || "none"} onValueChange={(value) => setAssignmentForm((prev) => ({ ...prev, teacherId: value === "none" ? "" : value }))}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {teacherUsers.map((teacher) => (
                            <SelectItem key={teacher.id} value={String(teacher.id)}>
                              {fullName(teacher)} ({teacher.email})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Due Date (Optional)</Label>
                      <Input type="datetime-local" value={assignmentForm.dueAt} onChange={(e) => setAssignmentForm((prev) => ({ ...prev, dueAt: e.target.value }))} />
                    </div>
                  </div>
                  <Button onClick={handleCreateAssignment} disabled={saving} className="w-full md:w-auto">
                    {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Assign Course
                  </Button>
                </>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Cohort</Label>
                      <Select value={assessmentAssignmentForm.cohortId} onValueChange={(value) => setAssessmentAssignmentForm((prev) => ({ ...prev, cohortId: value }))}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select cohort" />
                        </SelectTrigger>
                        <SelectContent>
                          {cohorts.map((cohort) => (
                            <SelectItem key={cohort.id} value={String(cohort.id)}>
                              {cohort.code} - {cohort.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Assessment</Label>
                      <Select value={assessmentAssignmentForm.assessmentId} onValueChange={(value) => setAssessmentAssignmentForm((prev) => ({ ...prev, assessmentId: value }))}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select assessment" />
                        </SelectTrigger>
                        <SelectContent>
                          {assessments.map((assessment) => (
                            <SelectItem key={assessment.id} value={String(assessment.id)}>
                              {assessment.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Assigned Teacher (Optional)</Label>
                      <Select value={assessmentAssignmentForm.teacherId || "none"} onValueChange={(value) => setAssessmentAssignmentForm((prev) => ({ ...prev, teacherId: value === "none" ? "" : value }))}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Unassigned</SelectItem>
                          {teacherUsers.map((teacher) => (
                            <SelectItem key={teacher.id} value={String(teacher.id)}>
                              {fullName(teacher)} ({teacher.email})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Due Date (Optional)</Label>
                      <Input type="datetime-local" value={assessmentAssignmentForm.dueAt} onChange={(e) => setAssessmentAssignmentForm((prev) => ({ ...prev, dueAt: e.target.value }))} />
                    </div>
                  </div>
                  <Button onClick={handleCreateAssessmentAssignment} disabled={saving} className="w-full md:w-auto">
                    {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Assign Assessment
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>{isCourseMode ? "Student Progress Tracking" : "Assessment Progress Tracking"}</CardTitle>
                <CardDescription>
                  {isCourseMode
                    ? "Track learner progression for assigned courses."
                    : "Track learner progression for assigned assessments."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {isCourseMode ? (
                  <>
                    <div className="space-y-1">
                      <Label>Assignment</Label>
                      <Select
                        value={selectedAssignmentId || "none"}
                        onValueChange={(value) => {
                          const next = value === "none" ? "" : value;
                          setSelectedAssignmentId(next);
                          if (next) loadAssignmentDetails(Number(next));
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Select assignment</SelectItem>
                          {assignments.map((assignment) => (
                            <SelectItem key={assignment.id} value={String(assignment.id)}>
                              {assignment.course?.title || `Course #${assignment.course_id}`} | {assignment.cohort?.code || `Cohort #${assignment.cohort_id}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="rounded-md border border-border overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/40">
                          <tr>
                            <th className="text-left px-3 py-2">Student</th>
                            <th className="text-left px-3 py-2">Status</th>
                            <th className="text-left px-3 py-2">Progress</th>
                            <th className="text-left px-3 py-2">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {assignmentActivity.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-3 py-4 text-center text-muted-foreground text-xs">No student activity available.</td>
                            </tr>
                          ) : (
                            assignmentActivity.map((activity) => {
                              const draft = activityDrafts[activity.student_id] || {
                                status: activity.status,
                                progressPercent: Number(activity.progress_percent || 0),
                              };
                              return (
                                <tr key={activity.id} className="border-t border-border">
                                  <td className="px-3 py-2 text-xs">{fullName(activity.student || {})}</td>
                                  <td className="px-3 py-2">
                                    <Select
                                      value={draft.status}
                                      onValueChange={(value) =>
                                        setActivityDrafts((prev) => ({
                                          ...prev,
                                          [activity.student_id]: { ...draft, status: value as "not_started" | "in_progress" | "completed" },
                                        }))
                                      }
                                    >
                                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                      <SelectContent>
                                        {PROGRESS_OPTIONS.map((option) => (
                                          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </td>
                                  <td className="px-3 py-2">
                                    <Input
                                      type="number"
                                      min={0}
                                      max={100}
                                      className="h-8 text-xs"
                                      value={draft.progressPercent}
                                      onChange={(event) =>
                                        setActivityDrafts((prev) => ({
                                          ...prev,
                                          [activity.student_id]: { ...draft, progressPercent: Number(event.target.value || 0) },
                                        }))
                                      }
                                    />
                                  </td>
                                  <td className="px-3 py-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleSaveActivity(activity.student_id)}
                                      disabled={savingActivityForStudent === activity.student_id}
                                    >
                                      {savingActivityForStudent === activity.student_id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Save"}
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <Label>Assessment Assignment</Label>
                      <Select
                        value={selectedAssessmentAssignmentId || "none"}
                        onValueChange={(value) => {
                          const next = value === "none" ? "" : value;
                          setSelectedAssessmentAssignmentId(next);
                          if (next) loadAssessmentAssignmentDetails(Number(next));
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Select assessment assignment</SelectItem>
                          {assessmentAssignments.map((assignment) => (
                            <SelectItem key={assignment.id} value={String(assignment.id)}>
                              {assignment.assessment?.title || `Assessment #${assignment.assessment_id}`} | {assignment.cohort?.code || `Cohort #${assignment.cohort_id}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="rounded-md border border-border overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/40">
                          <tr>
                            <th className="text-left px-3 py-2">Student</th>
                            <th className="text-left px-3 py-2">Status</th>
                            <th className="text-left px-3 py-2">Progress</th>
                            <th className="text-left px-3 py-2">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {assessmentAssignmentActivity.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-3 py-4 text-center text-muted-foreground text-xs">No student activity available.</td>
                            </tr>
                          ) : (
                            assessmentAssignmentActivity.map((activity) => {
                              const draft = assessmentActivityDrafts[activity.student_id] || {
                                status: activity.status,
                                progressPercent: Number(activity.progress_percent || 0),
                              };
                              return (
                                <tr key={activity.id} className="border-t border-border">
                                  <td className="px-3 py-2 text-xs">{fullName(activity.student || {})}</td>
                                  <td className="px-3 py-2">
                                    <Select
                                      value={draft.status}
                                      onValueChange={(value) =>
                                        setAssessmentActivityDrafts((prev) => ({
                                          ...prev,
                                          [activity.student_id]: { ...draft, status: value as "not_started" | "in_progress" | "completed" },
                                        }))
                                      }
                                    >
                                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                      <SelectContent>
                                        {PROGRESS_OPTIONS.map((option) => (
                                          <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </td>
                                  <td className="px-3 py-2">
                                    <Input
                                      type="number"
                                      min={0}
                                      max={100}
                                      className="h-8 text-xs"
                                      value={draft.progressPercent}
                                      onChange={(event) =>
                                        setAssessmentActivityDrafts((prev) => ({
                                          ...prev,
                                          [activity.student_id]: { ...draft, progressPercent: Number(event.target.value || 0) },
                                        }))
                                      }
                                    />
                                  </td>
                                  <td className="px-3 py-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleSaveAssessmentActivity(activity.student_id)}
                                      disabled={savingAssessmentActivityForStudent === activity.student_id}
                                    >
                                      {savingAssessmentActivityForStudent === activity.student_id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Save"}
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
            <Card className="border-border shadow-sm">
              <CardHeader>
                <CardTitle>{isCourseMode ? "Teacher Review Board" : "Assessment Review Board"}</CardTitle>
                <CardDescription>
                  {isCourseMode
                    ? "Capture thumbs-up/down with observation notes for course progression."
                    : "Capture thumbs-up/down with observation notes for assessment quality."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {isCourseMode ? (
                  <>
                    <div className="space-y-1">
                      <Label>Student</Label>
                      <Select value={reviewForm.studentId || "none"} onValueChange={(value) => setReviewForm((prev) => ({ ...prev, studentId: value === "none" ? "" : value }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Select student</SelectItem>
                          {(assignmentActivity.length > 0 ? assignmentActivity.map((row) => row.student).filter(Boolean) : studentUsers).map((user) => (
                            <SelectItem key={user!.id} value={String(user!.id)}>
                              {fullName(user!)} ({user!.email})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Reaction</Label>
                      <Select value={reviewForm.reaction} onValueChange={(value) => setReviewForm((prev) => ({ ...prev, reaction: value }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {REVIEW_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Teacher Note</Label>
                      <Textarea value={reviewForm.note} onChange={(e) => setReviewForm((prev) => ({ ...prev, note: e.target.value }))} placeholder="Add observation, recommendation, or intervention note." rows={3} />
                    </div>
                    <Button onClick={handleSubmitReview} disabled={submittingReview || !selectedAssignmentId} className="w-full">
                      {submittingReview ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                      Submit Review
                    </Button>
                    <div className="rounded-md border border-border max-h-44 overflow-y-auto">
                      {assignmentReviews.length === 0 ? (
                        <p className="p-3 text-xs text-muted-foreground">No reviews posted yet.</p>
                      ) : (
                        assignmentReviews.map((review) => (
                          <div key={review.id} className="p-3 border-b border-border last:border-b-0 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium">{fullName(review.student || {})}</span>
                              <Badge variant="outline" className="capitalize">{review.reaction.replace("_", " ")}</Badge>
                            </div>
                            <p className="text-muted-foreground mt-1">{review.note || "No note provided."}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="space-y-1">
                      <Label>Student</Label>
                      <Select value={assessmentReviewForm.studentId || "none"} onValueChange={(value) => setAssessmentReviewForm((prev) => ({ ...prev, studentId: value === "none" ? "" : value }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Select student</SelectItem>
                          {(assessmentAssignmentActivity.length > 0 ? assessmentAssignmentActivity.map((row) => row.student).filter(Boolean) : studentUsers).map((user) => (
                            <SelectItem key={user!.id} value={String(user!.id)}>
                              {fullName(user!)} ({user!.email})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Reaction</Label>
                      <Select value={assessmentReviewForm.reaction} onValueChange={(value) => setAssessmentReviewForm((prev) => ({ ...prev, reaction: value }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {REVIEW_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Teacher Note</Label>
                      <Textarea value={assessmentReviewForm.note} onChange={(e) => setAssessmentReviewForm((prev) => ({ ...prev, note: e.target.value }))} placeholder="Add assessment-focused teaching note." rows={3} />
                    </div>
                    <Button onClick={handleSubmitAssessmentReview} disabled={submittingAssessmentReview || !selectedAssessmentAssignmentId} className="w-full">
                      {submittingAssessmentReview ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                      Submit Assessment Review
                    </Button>
                    <div className="rounded-md border border-border max-h-44 overflow-y-auto">
                      {assessmentAssignmentReviews.length === 0 ? (
                        <p className="p-3 text-xs text-muted-foreground">No reviews posted yet.</p>
                      ) : (
                        assessmentAssignmentReviews.map((review) => (
                          <div key={review.id} className="p-3 border-b border-border last:border-b-0 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium">{fullName(review.student || {})}</span>
                              <Badge variant="outline" className="capitalize">{review.reaction.replace("_", " ")}</Badge>
                            </div>
                            <p className="text-muted-foreground mt-1">{review.note || "No note provided."}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
          </div>
          )}
          </div>
        )}

        <div className={`space-y-6 ${showLeftColumn ? "xl:col-span-4" : "xl:col-span-12"}`}>
          {showLivePulse && (
          <Card className="border-orange-100 bg-gradient-to-br from-orange-50 to-white shadow-sm">
            <CardHeader>
              <CardTitle>Live Pulse</CardTitle>
              <CardDescription>Mode-sensitive snapshot of current academic operations.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-lg border border-orange-100 bg-white p-3">
                <p className="text-xs text-muted-foreground">{isCourseMode ? "Course assignments" : "Assessment assignments"}</p>
                <p className="text-2xl font-semibold text-slate-900">{modeAssignmentsCount}</p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-slate-200 bg-white p-2">
                  <p className="text-[11px] text-muted-foreground">Not Started</p>
                  <p className="text-lg font-semibold">{overview.progress.not_started}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2">
                  <p className="text-[11px] text-muted-foreground">In Progress</p>
                  <p className="text-lg font-semibold">{overview.progress.in_progress}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2">
                  <p className="text-[11px] text-muted-foreground">Completed</p>
                  <p className="text-lg font-semibold">{overview.progress.completed}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                  <ThumbsUp className="w-3 h-3 mr-1" />
                  {overview.reviews.thumbs_up}
                </Badge>
                <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100">
                  <ThumbsDown className="w-3 h-3 mr-1" />
                  {overview.reviews.thumbs_down}
                </Badge>
              </div>
            </CardContent>
          </Card>
          )}

          {showReminderControls && (
          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle>Deadline Reminder Controls</CardTitle>
              <CardDescription>
                Teacher/Admin can enable reminders and run manual sends for pending course or assessment deadlines.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2">
                <div>
                  <p className="text-sm font-medium">Enable automatic reminders</p>
                  <p className="text-xs text-muted-foreground">Send due-soon and overdue notifications for pending work.</p>
                </div>
                <Switch
                  checked={Boolean(reminderConfig.enabled)}
                  onCheckedChange={(checked) => setReminderConfig((prev) => ({ ...prev, enabled: checked }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Interval (minutes)</Label>
                  <Input
                    type="number"
                    min={15}
                    max={1440}
                    value={reminderConfig.interval_minutes}
                    onChange={(event) =>
                      setReminderConfig((prev) => ({
                        ...prev,
                        interval_minutes: Math.max(15, Number(event.target.value || 15)),
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Due-soon window (hours)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={168}
                    value={reminderConfig.due_soon_window_hours}
                    onChange={(event) =>
                      setReminderConfig((prev) => ({
                        ...prev,
                        due_soon_window_hours: Math.max(1, Number(event.target.value || 1)),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                Last auto/manual run:{" "}
                <span className="font-medium text-foreground">
                  {reminderConfig.last_run_at ? new Date(reminderConfig.last_run_at).toLocaleString() : "Never"}
                </span>
              </div>

              {lastReminderSummary && (
                <div className="rounded-md border border-border p-3 text-xs space-y-1 bg-muted/30">
                  <p>
                    <span className="font-medium">Last result:</span> sent {lastReminderSummary.total_sent}, failed{" "}
                    {lastReminderSummary.total_failed}
                  </p>
                  <p className="text-muted-foreground">
                    Course checked {lastReminderSummary.course.checked}, Assessment checked {lastReminderSummary.assessment.checked}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2">
                <Button onClick={handleReminderConfigSave} disabled={savingReminderConfig} variant="outline">
                  {savingReminderConfig ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Save Reminder Settings
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => handleRunReminders(true)}
                    disabled={runningReminders !== null}
                  >
                    {runningReminders === "dry_run" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Dry Run
                  </Button>
                  <Button
                    onClick={() => handleRunReminders(false)}
                    disabled={runningReminders !== null}
                  >
                    {runningReminders === "live" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                    Send Now
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
          )}

          {showRecentActivity && (
          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle>Recent University Activity</CardTitle>
              <CardDescription>Latest actions across cohorts, assignments, progress, and reviews.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border border-border max-h-[520px] overflow-y-auto">
                {recentActivity.length === 0 ? (
                  <p className="p-3 text-sm text-muted-foreground">No recent activity yet.</p>
                ) : (
                  recentActivity.map((activity) => (
                    <div key={activity.id} className="relative border-b border-border px-4 py-3 last:border-b-0">
                      <div className="absolute left-1 top-0 bottom-0 w-px bg-slate-200" />
                      <div className="absolute left-0.5 top-5 h-2 w-2 rounded-full bg-orange-400" />
                      <p className="pl-3 text-sm font-medium text-slate-900">{activity.description}</p>
                      <p className="pl-3 text-xs text-muted-foreground mt-1">
                        {activity.event_type} • {new Date(activity.created_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
          )}
        </div>
      </div>
    </div>
  );
}
