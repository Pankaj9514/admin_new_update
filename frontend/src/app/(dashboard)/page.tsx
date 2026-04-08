"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Users,
  MoreHorizontal,
  ArrowRight,
  Clock,
  Loader2,
  FileText,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  FolderOpen,
  Layers3,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { fetchDashboardStats, DashboardStats } from '@/lib/database';
import { clearAuthSession, getApiBase } from '@/lib/api';
import { useRouter } from 'next/navigation';

// Default empty stats
const defaultStats: DashboardStats = {
  totalUsers: 0,
  activeUsers: 0,
  invitedUsers: 0,
  inProgressUsers: 0,
  expiredUsers: 0,
  pendingUsers: 0,
  inactiveUsers: 0,
  totalCategories: 0,
  totalUseCases: 0,
  totalCourses: 0,
  totalAssessments: 0,
  totalUniversityCohorts: 0,
  totalUniversityCourseAssignments: 0,
  totalUniversityAssessmentAssignments: 0,
  totalUniversityAssignments: 0,
  newUsersThisMonth: 0,
  newUsersLastMonth: 0,
  newUsersThisWeek: 0,
  userGrowthPercent: 0,
  usersByDay: [],
  platformActivityByDay: [],
  resumeUploadsToday: 0,
  resumeUploadsLast7Days: 0,
  resumeUploadsLast30Days: 0,
  resumeUploadsByDay: [],
  usersByStatus: [
    { name: 'Invited', value: 0, color: 'hsl(24, 95%, 53%)' },
    { name: 'In Progress', value: 0, color: 'hsl(var(--warning))' },
    { name: 'Active', value: 0, color: 'hsl(var(--success))' },
    { name: 'Expired', value: 0, color: 'hsl(var(--muted))' },
  ],
  activitySummary: {
    enrollments: 0,
    submissions: 0,
    courseUpdates: 0,
  },
  studentCohortBubbleData: [],
  studentCourseBubbleData: [],
  studentComparisonData: [],
  classPerformanceData: [],
  coursePerformanceData: [],
  comparisonInsights: {
    bestStudent: null,
    bestClass: null,
    bestCourse: null,
    atRiskCount: 0,
  },
  recentActivity: [],
};

const toRelativeTime = (value?: string) => {
  if (!value) return 'just now';
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return 'just now';

  const diffMins = Math.floor((Date.now() - time) / 60000);
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins} min ago`;
  const hours = Math.floor(diffMins / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
};

const LIVE_REFRESH_INTERVAL_MS = 10000;

export default function DashboardPage() {
  const router = useRouter();
  const allowDashboardDemoData =
    process.env.NEXT_PUBLIC_DASHBOARD_DEMO_DATA === "true" || process.env.NODE_ENV !== "production";
  const [stats, setStats] = useState<DashboardStats>(defaultStats);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [activityTab, setActivityTab] = useState<'all' | 'enrollments' | 'submissions' | 'course-updates'>('all');
  const [activityPage, setActivityPage] = useState(1);
  const [studentBubbleView, setStudentBubbleView] = useState<'cohort' | 'course'>('cohort');
  const [comparisonHoverLabel, setComparisonHoverLabel] = useState<string | null>(null);

  useEffect(() => {
    const loadStats = async (showSpinner = true) => {
      try {
        if (showSpinner) setRefreshing(true);
        setError(null);
        const data = await fetchDashboardStats();
        setStats({
          ...defaultStats,
          ...data,
          totalCategories: Number(data?.totalCategories ?? 0),
          totalUseCases: Number(data?.totalUseCases ?? 0),
          totalCourses: Number(data?.totalCourses ?? 0),
          totalAssessments: Number(data?.totalAssessments ?? 0),
          totalUniversityCohorts: Number(data?.totalUniversityCohorts ?? 0),
          totalUniversityCourseAssignments: Number(data?.totalUniversityCourseAssignments ?? 0),
          totalUniversityAssessmentAssignments: Number(data?.totalUniversityAssessmentAssignments ?? 0),
          totalUniversityAssignments: Number(data?.totalUniversityAssignments ?? 0),
          invitedUsers: Number(data?.invitedUsers ?? 0),
          inProgressUsers: Number(data?.inProgressUsers ?? 0),
          expiredUsers: Number(data?.expiredUsers ?? 0),
          newUsersThisWeek: Number(data?.newUsersThisWeek ?? 0),
          usersByDay: Array.isArray(data?.usersByDay) ? data.usersByDay : [],
          platformActivityByDay: Array.isArray(data?.platformActivityByDay) ? data.platformActivityByDay : [],
          usersByStatus: Array.isArray(data?.usersByStatus) ? data.usersByStatus : defaultStats.usersByStatus,
          resumeUploadsByDay: Array.isArray(data?.resumeUploadsByDay) ? data.resumeUploadsByDay : [],
          resumeUploadsToday: Number(data?.resumeUploadsToday ?? 0),
          resumeUploadsLast7Days: Number(data?.resumeUploadsLast7Days ?? 0),
          resumeUploadsLast30Days: Number(data?.resumeUploadsLast30Days ?? 0),
          activitySummary: data?.activitySummary ?? defaultStats.activitySummary,
          studentCohortBubbleData: Array.isArray(data?.studentCohortBubbleData) ? data.studentCohortBubbleData : [],
          studentCourseBubbleData: Array.isArray(data?.studentCourseBubbleData) ? data.studentCourseBubbleData : [],
          studentComparisonData: Array.isArray(data?.studentComparisonData) ? data.studentComparisonData : [],
          classPerformanceData: Array.isArray(data?.classPerformanceData) ? data.classPerformanceData : [],
          coursePerformanceData: Array.isArray(data?.coursePerformanceData) ? data.coursePerformanceData : [],
          comparisonInsights: data?.comparisonInsights ?? defaultStats.comparisonInsights,
          recentActivity: Array.isArray(data?.recentActivity) ? data.recentActivity : [],
        });
      } catch (err: any) {
        const message = typeof err?.message === 'string' ? err.message : '';
        const status = err?.status;
        const looksUnauthorized =
          status === 401 ||
          status === 403 ||
          message.includes('401') ||
          message.includes('403') ||
          message.toLowerCase().includes('could not validate credentials') ||
          message.toLowerCase().includes('not authenticated') ||
          message.toLowerCase().includes('unauthorized') ||
          message.toLowerCase().includes('admin access is required') ||
          message.toLowerCase().includes('forbidden');

        if (looksUnauthorized) {
          clearAuthSession();
          const deniedByRole =
            status === 403 ||
            message.toLowerCase().includes('admin access is required') ||
            message.toLowerCase().includes('forbidden');
          setError(deniedByRole ? 'Admin access required. Please log in with an admin account.' : 'Session expired. Please log in again.');
          router.replace(deniedByRole ? '/login?reason=admin' : '/login');
        } else {
          console.error('Failed to load dashboard stats:', err);
          setError('Failed to load dashboard data');
        }
        setStats(defaultStats);
      } finally {
        setLoading(false);
        if (showSpinner) setRefreshing(false);
      }
    };

    loadStats(true);
    const interval = setInterval(() => loadStats(false), LIVE_REFRESH_INTERVAL_MS);
    const handleFocus = () => loadStats(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadStats(false);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [router, refreshTick]);

  const growthIsPositive = stats.userGrowthPercent >= 0;
  const safeTotalUsers = Math.max(stats.totalUsers, 1);
  const inProgressUsers = Number(stats.inProgressUsers ?? 0);
  const activitySummary = stats.activitySummary ?? defaultStats.activitySummary!;
  const recentActivity = stats.recentActivity ?? [];
  const getActivityType = (activity: NonNullable<DashboardStats["recentActivity"]>[number]) => {
    const title = (activity.activityTitle || "").toLowerCase();
    if (title.includes("submitted")) return "submissions";
    if (title.includes("enrolled") || title.includes("account created")) return "enrollments";
    return "course-updates";
  };
  const filteredActivities = activityTab === 'all'
    ? recentActivity
    : recentActivity.filter((activity) => getActivityType(activity) === activityTab);
  const activityItemsPerPage = 3;
  const totalActivityPages = Math.max(1, Math.ceil(filteredActivities.length / activityItemsPerPage));
  const currentActivityPage = Math.min(activityPage, totalActivityPages);
  const visibleActivities = filteredActivities.slice(
    (currentActivityPage - 1) * activityItemsPerPage,
    currentActivityPage * activityItemsPerPage
  );
  const getAvatarStyle = (gender?: string) => {
    const normalized = (gender || "").toLowerCase();
    return normalized.startsWith("f") || normalized === "girl" ? "lorelei" : "adventurer";
  };
  const backendOrigin = getApiBase().replace(/\/api\/?$/, '');
  const resolveProfilePhotoUrl = (value?: string | null) => {
    const normalized = String(value || '').trim();
    if (!normalized) return null;
    if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
      try {
        const parsed = new URL(normalized);
        const path = parsed.pathname || '';
        if (path.startsWith('/uploads/')) return `${backendOrigin}/static${path}`;
        if (path.startsWith('/static/')) return `${backendOrigin}${path}${parsed.search || ''}`;
        return normalized;
      } catch {
        return normalized;
      }
    }
    const normalizedPath = normalized.startsWith('/') ? normalized : `/${normalized}`;
    const finalPath = normalizedPath.startsWith('/uploads/') ? `/static${normalizedPath}` : normalizedPath;
    return `${backendOrigin}${finalPath}`;
  };
  const buildInitialsAvatarDataUrl = (name?: string | null) => {
    const safeName = String(name || "User").trim();
    const initials = safeName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "U";
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'><rect width='96' height='96' rx='48' fill='#FCE7DB'/><text x='50%' y='54%' dominant-baseline='middle' text-anchor='middle' font-family='Arial,sans-serif' font-size='34' font-weight='700' fill='#1F2937'>${initials}</text></svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  };
  const totalAssessments = Math.max(stats.totalAssessments ?? 0, 1);
  const totalAssessmentTarget = Math.max((stats.totalAssessments ?? 0) + inProgressUsers, 1);
  const totalAssignmentsProgress = Math.round(((stats.totalAssessments ?? 0) / totalAssessmentTarget) * 100);
  const quizEngagementBase = Math.max(stats.totalUsers * 2, 1);
  const quizEngagementProgress = Math.min(100, Math.round((stats.resumeUploadsLast30Days / quizEngagementBase) * 100));
  const pendingGradingProgress = Math.min(100, Math.round((inProgressUsers / totalAssessments) * 100));
  const averageScore = Number(((stats.activeUsers / safeTotalUsers) * 100).toFixed(1));
  const totalUniversityCohorts = Number(stats.totalUniversityCohorts ?? 0);
  const totalUniversityCourseAssignments = Number(stats.totalUniversityCourseAssignments ?? 0);
  const totalUniversityAssessmentAssignments = Number(stats.totalUniversityAssessmentAssignments ?? 0);
  const totalUniversityAssignments = Number(stats.totalUniversityAssignments ?? 0);
  const platformActivityByDay = Array.isArray(stats.platformActivityByDay) ? stats.platformActivityByDay : [];
  const platformTotals = platformActivityByDay.reduce(
    (acc, point) => {
      acc.users += Number(point.users ?? 0);
      acc.courses += Number(point.courses ?? 0);
      acc.assessments += Number(point.assessments ?? 0);
      acc.categories += Number(point.categories ?? 0);
      acc.useCases += Number(point.useCases ?? 0);
      acc.total += Number(point.total ?? 0);
      return acc;
    },
    { users: 0, courses: 0, assessments: 0, categories: 0, useCases: 0, total: 0 }
  );
  const peakPlatformDay = platformActivityByDay.reduce(
    (peak, point) => {
      if (!peak) return point;
      return Number(point.total ?? 0) > Number(peak.total ?? 0) ? point : peak;
    },
    platformActivityByDay[0]
  );
  const bubblePalette = ['#0EA5E9', '#10B981', '#6366F1', '#F59E0B', '#14B8A6', '#A855F7', '#22C55E', '#F97316'];
  const cohortBubbleData = (Array.isArray(stats.studentCohortBubbleData) ? stats.studentCohortBubbleData : []).map((point, index) => ({
    ...point,
    color: bubblePalette[index % bubblePalette.length],
  }));
  const courseBubbleData = (Array.isArray(stats.studentCourseBubbleData) ? stats.studentCourseBubbleData : []).map((point, index) => ({
    ...point,
    color: bubblePalette[index % bubblePalette.length],
  }));
  const demoCohortBubbleData = [
    { id: -1, label: 'CSE-BTECH-S6-A', code: 'CSE-BTECH-S6-A', name: 'B.Tech CSE Sem 6 A', program: 'B.Tech', department: 'Computer Science', students: 42, courseAssignments: 8, assessmentAssignments: 4, assignmentLoad: 12, x: 12, y: 42, z: 68, color: '#0EA5E9' },
    { id: -2, label: 'ECE-BTECH-S4-B', code: 'ECE-BTECH-S4-B', name: 'B.Tech ECE Sem 4 B', program: 'B.Tech', department: 'Electronics', students: 35, courseAssignments: 6, assessmentAssignments: 3, assignmentLoad: 9, x: 9, y: 35, z: 55, color: '#10B981' },
    { id: -3, label: 'MBA-SEM2-A', code: 'MBA-SEM2-A', name: 'MBA Semester 2 A', program: 'MBA', department: 'Management', students: 28, courseAssignments: 5, assessmentAssignments: 2, assignmentLoad: 7, x: 7, y: 28, z: 46, color: '#6366F1' },
    { id: -4, label: 'BBA-SEM1-C', code: 'BBA-SEM1-C', name: 'BBA Semester 1 C', program: 'BBA', department: 'Business', students: 31, courseAssignments: 4, assessmentAssignments: 2, assignmentLoad: 6, x: 6, y: 31, z: 49, color: '#F59E0B' },
    { id: -5, label: 'MCA-SEM3-A', code: 'MCA-SEM3-A', name: 'MCA Semester 3 A', program: 'MCA', department: 'Computer Applications', students: 24, courseAssignments: 7, assessmentAssignments: 3, assignmentLoad: 10, x: 10, y: 24, z: 44, color: '#14B8A6' },
  ];
  const demoCourseBubbleData = [
    { id: -11, label: 'SQL Learning Guide Course', title: 'SQL Learning Guide Course', category: 'Data', students: 64, cohorts: 5, assignments: 9, completed: 41, completionRate: 64.1, x: 5, y: 64, z: 105, color: '#0EA5E9' },
    { id: -12, label: 'Python Fundamentals', title: 'Python Fundamentals', category: 'Programming', students: 72, cohorts: 6, assignments: 10, completed: 48, completionRate: 66.7, x: 6, y: 72, z: 120, color: '#10B981' },
    { id: -13, label: 'Business Communication', title: 'Business Communication', category: 'Soft Skills', students: 39, cohorts: 4, assignments: 6, completed: 25, completionRate: 64.1, x: 4, y: 39, z: 72, color: '#6366F1' },
    { id: -14, label: 'Machine Learning Basics', title: 'Machine Learning Basics', category: 'AI', students: 33, cohorts: 3, assignments: 5, completed: 18, completionRate: 54.5, x: 3, y: 33, z: 59, color: '#F59E0B' },
    { id: -15, label: 'Presentation Mastery', title: 'Presentation Mastery', category: 'Communication', students: 26, cohorts: 3, assignments: 4, completed: 16, completionRate: 61.5, x: 3, y: 26, z: 50, color: '#14B8A6' },
  ];
  const minimumBubblePoints = 6;
  const meaningfulCohortBubbleData = cohortBubbleData.filter((point) => Number(point.students ?? point.y ?? 0) > 0);
  const meaningfulCourseBubbleData = courseBubbleData.filter((point) => Number(point.students ?? point.y ?? 0) > 0);
  const effectiveCohortBubbleData = [
    ...meaningfulCohortBubbleData,
    ...(allowDashboardDemoData
      ? demoCohortBubbleData.slice(0, Math.max(0, minimumBubblePoints - meaningfulCohortBubbleData.length))
      : []),
  ];
  const effectiveCourseBubbleData = [
    ...meaningfulCourseBubbleData,
    ...(allowDashboardDemoData
      ? demoCourseBubbleData.slice(0, Math.max(0, minimumBubblePoints - meaningfulCourseBubbleData.length))
      : []),
  ];
  const usingDemoBubbleData =
    allowDashboardDemoData && (studentBubbleView === 'cohort'
      ? meaningfulCohortBubbleData.length < minimumBubblePoints
      : meaningfulCourseBubbleData.length < minimumBubblePoints);
  const activeStudentBubbleData = studentBubbleView === 'cohort' ? effectiveCohortBubbleData : effectiveCourseBubbleData;
  const topCohortBubble = effectiveCohortBubbleData.reduce<(typeof effectiveCohortBubbleData)[number] | null>(
    (best, point) => (!best || point.students > best.students ? point : best),
    null
  );
  const topCourseBubble = effectiveCourseBubbleData.reduce<(typeof effectiveCourseBubbleData)[number] | null>(
    (best, point) => (!best || point.students > best.students ? point : best),
    null
  );
  const bubbleXAxisLabel =
    studentBubbleView === 'cohort' ? 'Assigned load (courses + assessments)' : 'Cohorts using this course';
  const bubbleYAxisLabel = 'Students';
  const liveStudentComparisonData = Array.isArray(stats.studentComparisonData) ? stats.studentComparisonData : [];
  const liveClassPerformanceData = Array.isArray(stats.classPerformanceData) ? stats.classPerformanceData : [];
  const liveCoursePerformanceData = Array.isArray(stats.coursePerformanceData) ? stats.coursePerformanceData : [];
  const demoStudentComparisonData = [
    { id: -101, name: "Aarav Sharma", email: "aarav.sharma@demo.edu", cohortLabel: "CSE-BTECH-S6-A • B.Tech CSE Sem 6 A", overallScore: 92.4, courseCompletion: 95, assessmentCompletion: 88, avgProgress: 93, reviewScore: 100, totalAssignments: 18, completedAssignments: 16 },
    { id: -102, name: "Diya Verma", email: "diya.verma@demo.edu", cohortLabel: "CSE-BTECH-S6-A • B.Tech CSE Sem 6 A", overallScore: 88.1, courseCompletion: 90, assessmentCompletion: 84, avgProgress: 89, reviewScore: 100, totalAssignments: 17, completedAssignments: 14 },
    { id: -103, name: "Rohan Deshmukh", email: "rohan.deshmukh@demo.edu", cohortLabel: "ECE-BTECH-S4-B • B.Tech ECE Sem 4 B", overallScore: 80.7, courseCompletion: 82, assessmentCompletion: 74, avgProgress: 81, reviewScore: 88, totalAssignments: 16, completedAssignments: 12 },
    { id: -104, name: "Meera Kapoor", email: "meera.kapoor@demo.edu", cohortLabel: "MBA-SEM2-A • MBA Semester 2 A", overallScore: 76.5, courseCompletion: 78, assessmentCompletion: 69, avgProgress: 80, reviewScore: 85, totalAssignments: 14, completedAssignments: 10 },
    { id: -105, name: "Kavya Nair", email: "kavya.nair@demo.edu", cohortLabel: "BBA-SEM1-C • BBA Semester 1 C", overallScore: 72.3, courseCompletion: 74, assessmentCompletion: 66, avgProgress: 75, reviewScore: 80, totalAssignments: 13, completedAssignments: 9 },
    { id: -106, name: "Lakshya Agarwal", email: "lakshya.agarwal@demo.edu", cohortLabel: "MCA-SEM3-A • MCA Semester 3 A", overallScore: 66.4, courseCompletion: 68, assessmentCompletion: 59, avgProgress: 67, reviewScore: 78, totalAssignments: 12, completedAssignments: 7 },
    { id: -107, name: "Priya Saxena", email: "priya.saxena@demo.edu", cohortLabel: "ECE-BTECH-S4-B • B.Tech ECE Sem 4 B", overallScore: 58.8, courseCompletion: 57, assessmentCompletion: 52, avgProgress: 61, reviewScore: 70, totalAssignments: 11, completedAssignments: 5 },
    { id: -108, name: "Manav Goyal", email: "manav.goyal@demo.edu", cohortLabel: "CSE-BTECH-S6-A • B.Tech CSE Sem 6 A", overallScore: 43.1, courseCompletion: 45, assessmentCompletion: 33, avgProgress: 49, reviewScore: 42, totalAssignments: 10, completedAssignments: 3 },
  ];
  const demoClassPerformanceData = [
    { id: -201, label: "CSE-BTECH-S6-A • B.Tech CSE Sem 6 A", avgScore: 84.6, students: 42, completionRate: 81.2 },
    { id: -202, label: "ECE-BTECH-S4-B • B.Tech ECE Sem 4 B", avgScore: 73.4, students: 35, completionRate: 69.1 },
    { id: -203, label: "MBA-SEM2-A • MBA Semester 2 A", avgScore: 70.2, students: 28, completionRate: 67.8 },
  ];
  const demoCoursePerformanceData = [
    { id: -301, label: "Python Fundamentals", avgScore: 86.1, students: 72, completionRate: 79.4, avgProgress: 89.8 },
    { id: -302, label: "SQL Learning Guide Course", avgScore: 82.7, students: 64, completionRate: 74.3, avgProgress: 87.4 },
    { id: -303, label: "Business Communication", avgScore: 76.8, students: 39, completionRate: 68.7, avgProgress: 82.3 },
  ];
  const minimumComparisonPoints = 8;
  const meaningfulStudentComparisonData = liveStudentComparisonData.filter(
    (row) => Number(row.totalAssignments ?? 0) > 0 || Number(row.overallScore ?? 0) > 0
  );
  const effectiveStudentComparisonData = [
    ...meaningfulStudentComparisonData,
    ...(allowDashboardDemoData
      ? demoStudentComparisonData.slice(0, Math.max(0, minimumComparisonPoints - meaningfulStudentComparisonData.length))
      : []),
  ];
  const usingDemoComparisonData = allowDashboardDemoData && meaningfulStudentComparisonData.length < minimumComparisonPoints;
  const effectiveClassPerformanceData = liveClassPerformanceData.length > 0
    ? liveClassPerformanceData
    : (allowDashboardDemoData ? demoClassPerformanceData : []);
  const effectiveCoursePerformanceData = liveCoursePerformanceData.length > 0
    ? liveCoursePerformanceData
    : (allowDashboardDemoData ? demoCoursePerformanceData : []);
  const rankedStudentComparison = [...effectiveStudentComparisonData]
    .sort((a, b) => Number(b.overallScore || 0) - Number(a.overallScore || 0))
    .slice(0, 8);
  const comparisonLeaderboardData = rankedStudentComparison.map((row) => {
    return {
      id: row.id,
      name: row.name,
      shortName: row.name.length > 18 ? `${row.name.slice(0, 18)}...` : row.name,
      cohortLabel: row.cohortLabel,
      overallScore: Number(row.overallScore || 0),
    };
  });
  const comparisonInsights = stats.comparisonInsights ?? defaultStats.comparisonInsights!;
  const comparisonBestStudent = comparisonInsights.bestStudent && Number(comparisonInsights.bestStudent.score || 0) > 0
    ? comparisonInsights.bestStudent
    : (rankedStudentComparison[0]
      ? {
          id: rankedStudentComparison[0].id,
          name: rankedStudentComparison[0].name,
          cohortLabel: rankedStudentComparison[0].cohortLabel,
          score: Number(rankedStudentComparison[0].overallScore || 0),
        }
      : null);
  const comparisonBestClass = comparisonInsights.bestClass && Number(comparisonInsights.bestClass.avgScore || 0) > 0
    ? comparisonInsights.bestClass
    : (effectiveClassPerformanceData[0] || null);
  const comparisonBestCourse = comparisonInsights.bestCourse && Number(comparisonInsights.bestCourse.avgScore || 0) > 0
    ? comparisonInsights.bestCourse
    : (effectiveCoursePerformanceData[0] || null);
  const atRiskStudentsCount = Number(
    comparisonInsights.atRiskCount ??
    effectiveStudentComparisonData.filter((row) => Number(row.totalAssignments || 0) > 0 && Number(row.overallScore || 0) < 45).length
  );

  useEffect(() => {
    setActivityPage(1);
  }, [activityTab, recentActivity.length]);

  useEffect(() => {
    if (studentBubbleView === 'cohort' && meaningfulCohortBubbleData.length === 0 && meaningfulCourseBubbleData.length > 0) {
      setStudentBubbleView('course');
    }
  }, [studentBubbleView, meaningfulCohortBubbleData.length, meaningfulCourseBubbleData.length]);

  const largePanelCardClass =
    "col-span-12 lg:col-span-6 border-border shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg";
  const headerIconClass = "inline-flex h-6 w-6 items-center justify-center rounded-md bg-muted";
  const moduleCards = [
    {
      key: "categories",
      title: "Categories",
      value: Number(stats.totalCategories ?? 0),
      description: "Role-play category library",
      href: "/categories",
      icon: FolderOpen,
      iconClass: "text-sky-600 bg-sky-500/10",
    },
    {
      key: "use-cases",
      title: "Use Cases",
      value: Number(stats.totalUseCases ?? 0),
      description: "Published scenario templates",
      href: "/use-cases",
      icon: Layers3,
      iconClass: "text-indigo-600 bg-indigo-500/10",
    },
    {
      key: "courses",
      title: "Courses",
      value: Number(stats.totalCourses ?? 0),
      description: "Live upskilling courses",
      href: "/courses",
      icon: BookOpen,
      iconClass: "text-emerald-600 bg-emerald-500/10",
    },
    {
      key: "assessments",
      title: "Assessments",
      value: Number(stats.totalAssessments ?? 0),
      description: "Active assessment records",
      href: "/assessments",
      icon: ClipboardCheck,
      iconClass: "text-amber-600 bg-amber-500/10",
    },
    {
      key: "university-ops",
      title: "University Ops",
      value: totalUniversityAssignments,
      description: `${totalUniversityCohorts} cohorts • ${totalUniversityCourseAssignments} course + ${totalUniversityAssessmentAssignments} assessment assignments`,
      href: "/academic-ops",
      icon: GraduationCap,
      iconClass: "text-fuchsia-600 bg-fuchsia-500/10",
    },
  ];

  const renderStudentBubbleTooltip = ({ active, payload }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const point = payload[0]?.payload as any;
    if (!point) return null;

    return (
      <div className="rounded-lg border border-border bg-background px-3 py-2 shadow-md min-w-[220px]">
        <p className="text-sm font-semibold text-foreground">{point.label || 'Unknown'}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {studentBubbleView === 'cohort'
            ? `${point.program || 'Program not set'} • ${point.department || 'Department not set'}`
            : `${point.category || 'Uncategorized course'}`}
        </p>
        {studentBubbleView === 'cohort' ? (
          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
            <p>Students: <span className="font-semibold text-foreground">{Number(point.students || 0)}</span></p>
            <p>Course assignments: <span className="font-semibold text-foreground">{Number(point.courseAssignments || 0)}</span></p>
            <p>Assessment assignments: <span className="font-semibold text-foreground">{Number(point.assessmentAssignments || 0)}</span></p>
          </div>
        ) : (
          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
            <p>Students: <span className="font-semibold text-foreground">{Number(point.students || 0)}</span></p>
            <p>Cohorts: <span className="font-semibold text-foreground">{Number(point.cohorts || 0)}</span></p>
            <p>Completion rate: <span className="font-semibold text-foreground">{Number(point.completionRate || 0)}%</span></p>
          </div>
        )}
      </div>
    );
  };

  const renderComparisonLeaderboardTooltip = ({ active, payload }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const point = payload[0]?.payload as any;
    if (!point) return null;
    return (
      <div className="rounded-lg border border-border bg-background px-3 py-2 shadow-md min-w-[220px]">
        <p className="text-sm font-semibold text-foreground">{point.name}</p>
        <p className="text-xs text-muted-foreground mt-1">{point.cohortLabel || "Unassigned cohort"}</p>
        <div className="mt-2 space-y-1 text-xs text-muted-foreground">
          <p>Overall score: <span className="font-semibold text-foreground">{Number(point.overallScore || 0).toFixed(1)}%</span></p>
        </div>
      </div>
    );
  };

  return (
    <div className="p-6 lg:p-8 animate-fade-in">
      {/* Breadcrumb */}
      <div className="mb-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Home</span>
          <span>›</span>
          <span className="text-foreground">Dashboard</span>
          {error && <span className="text-destructive ml-2">({error})</span>}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setRefreshTick((prev) => prev + 1)}
          disabled={refreshing}
          className="gap-2"
        >
          {refreshing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Refresh
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-4 lg:gap-6">
          <div className="col-span-12 grid grid-cols-12 gap-4 lg:gap-6">
            {/* Total Users */}
            <Card className="col-span-12 xl:col-span-6 h-[230px] flex flex-col border-border shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-primary flex items-center gap-2">
                  <span className={cn(headerIconClass, "text-primary bg-primary/10")}>
                    <Users className="w-3.5 h-3.5" />
                  </span>
                  Total Users
                </CardTitle>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col">
                <div className="flex items-baseline gap-2 mb-4">
                  <span className="text-3xl font-bold">{stats.totalUsers.toLocaleString()}</span>
                  <span className={cn(
                    "text-xs font-medium",
                    growthIsPositive ? "text-success" : "text-destructive"
                  )}>
                    {growthIsPositive ? '+' : ''}{stats.userGrowthPercent.toFixed(1)}%
                  </span>
                </div>
                <div className="h-16">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.usersByDay}>
                      <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                  <span className="text-xs text-muted-foreground">
                    New this month: {stats.newUsersThisMonth}
                  </span>
                  <ArrowRight className="w-4 h-4 text-primary" />
                </div>
              </CardContent>
            </Card>

            {/* User Status Overview */}
            <Card className="col-span-12 xl:col-span-6 h-[230px] flex flex-col border-border shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div>
                  <CardTitle className="text-sm font-medium">User Lifecycle</CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">
                    Total <span className="font-semibold text-foreground">{stats.totalUsers.toLocaleString()}</span>
                  </p>
                </div>
              </CardHeader>
              <CardContent className="flex-1 flex items-center">
                <div className="flex items-center gap-6 w-full">
                  <div className="space-y-2 flex-1">
                    {stats.usersByStatus.map((item, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: item.color }} />
                        <span className="text-muted-foreground">{item.name}</span>
                        <span className="font-medium ml-auto">{item.value.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                  <div className="relative w-24 h-24 shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={stats.usersByStatus}
                          innerRadius={30}
                          outerRadius={45}
                          paddingAngle={2}
                          dataKey="value"
                        >
                          {stats.usersByStatus.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <Users className="w-5 h-5 text-muted-foreground" />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="col-span-12">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
              {moduleCards.map((card) => {
                const Icon = card.icon;
                return (
                  <Link key={card.key} href={card.href} className="block">
                    <Card className="h-[186px] flex flex-col border-border shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium text-foreground flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2">
                            <span className={cn(headerIconClass, card.iconClass)}>
                              <Icon className="w-3.5 h-3.5" />
                            </span>
                            {card.title}
                          </span>
                          <ArrowRight className="w-4 h-4 text-muted-foreground" />
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="flex-1 flex flex-col">
                        <span className="text-3xl font-bold">{card.value.toLocaleString()}</span>
                        <p className="mt-2 text-xs text-muted-foreground line-clamp-2">{card.description}</p>
                        <p className="mt-auto pt-4 text-xs text-primary font-medium">Open module</p>
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Student Source Bubble Map */}
          <Card className="col-span-12 border-border shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-2">
              <div>
                <CardTitle className="text-lg font-semibold">Student Source Bubble Map</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Bubble graph for student distribution by class/cohort and most adopted courses.
                </p>
                {usingDemoBubbleData && (
                  <p className="text-[11px] text-amber-600 mt-1">
                    Showing demo bubble data (live class/course mapping not available yet).
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={studentBubbleView === 'cohort' ? 'default' : 'outline'}
                  onClick={() => setStudentBubbleView('cohort')}
                >
                  By Class
                </Button>
                <Button
                  size="sm"
                  variant={studentBubbleView === 'course' ? 'default' : 'outline'}
                  onClick={() => setStudentBubbleView('course')}
                >
                  By Course
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Top Class/Cohort</p>
                  <p className="text-sm font-semibold text-foreground mt-1 truncate">
                    {topCohortBubble?.label || 'No cohort data'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {topCohortBubble ? `${topCohortBubble.students} students` : 'Create cohort memberships to populate'}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Top Course</p>
                  <p className="text-sm font-semibold text-foreground mt-1 truncate">
                    {topCourseBubble?.label || 'No course data'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {topCourseBubble ? `${topCourseBubble.students} students` : 'Assign courses to cohorts to populate'}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Points Plotted</p>
                  <p className="text-sm font-semibold text-foreground mt-1">
                    {activeStudentBubbleData.length.toLocaleString()} points
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    X: {bubbleXAxisLabel} • Y: {bubbleYAxisLabel}
                  </p>
                </div>
              </div>

              {activeStudentBubbleData.length > 0 ? (
                <div className="h-[320px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 16, right: 24, left: 8, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis
                        type="number"
                        dataKey="x"
                        name={bubbleXAxisLabel}
                        allowDecimals={false}
                        tick={{ fontSize: 12 }}
                      />
                      <YAxis
                        type="number"
                        dataKey="y"
                        name={bubbleYAxisLabel}
                        allowDecimals={false}
                        tick={{ fontSize: 12 }}
                      />
                      <ZAxis type="number" dataKey="z" range={[80, 420]} />
                      <Tooltip content={renderStudentBubbleTooltip} cursor={{ strokeDasharray: '3 3' }} />
                      <Scatter data={activeStudentBubbleData}>
                        {activeStudentBubbleData.map((point, index) => (
                          <Cell
                            key={`student-bubble-${point.id}-${index}`}
                            fill={point.color}
                            fillOpacity={0.75}
                            stroke="hsl(var(--background))"
                            strokeWidth={1.5}
                          />
                        ))}
                      </Scatter>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[320px] rounded-lg border border-dashed border-border flex items-center justify-center text-sm text-muted-foreground">
                  No class/course student distribution data yet.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Student Comparison Intelligence */}
          <Card className="col-span-12 border-border shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg">
            <CardHeader className="pb-2">
              <CardTitle className="text-lg font-semibold">Student Comparison Intelligence</CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Bar comparison of student overall score with class/course-level winners.
              </p>
              {usingDemoComparisonData && (
                <p className="text-[11px] text-amber-600 mt-1">
                  Showing demo comparison data (live student activity is still sparse).
                </p>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Best Student</p>
                  <p className="text-sm font-semibold text-foreground mt-1 truncate">
                    {comparisonBestStudent?.name || "No student data"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {comparisonBestStudent ? `${Number(comparisonBestStudent.score || 0).toFixed(1)}%` : "Awaiting data"}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Best Class/Cohort</p>
                  <p className="text-sm font-semibold text-foreground mt-1 truncate">
                    {comparisonBestClass?.label || "No class data"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {comparisonBestClass ? `${Number(comparisonBestClass.avgScore || 0).toFixed(1)}% avg score` : "Awaiting data"}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Best Course</p>
                  <p className="text-sm font-semibold text-foreground mt-1 truncate">
                    {comparisonBestCourse?.label || "No course data"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {comparisonBestCourse ? `${Number(comparisonBestCourse.avgScore || 0).toFixed(1)}% avg score` : "Awaiting data"}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">At Risk Students</p>
                  <p className="text-sm font-semibold text-foreground mt-1">
                    {atRiskStudentsCount.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Score below 45% with active assignments
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <div className="xl:col-span-8 rounded-xl border border-border p-2">
                  <div className="px-2 pt-1 pb-2">
                    <p className="text-[11px] text-muted-foreground">
                      {comparisonHoverLabel
                        ? `Hovering: ${comparisonHoverLabel}`
                        : "Hover on bars to highlight a student comparison"}
                    </p>
                  </div>
                  <div className="h-[340px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={comparisonLeaderboardData}
                        margin={{ top: 8, right: 20, left: 8, bottom: 52 }}
                        barCategoryGap={10}
                        onMouseMove={(state: any) => {
                          const label = state?.activePayload?.[0]?.payload?.shortName;
                          setComparisonHoverLabel(typeof label === "string" ? label : null);
                        }}
                        onMouseLeave={() => setComparisonHoverLabel(null)}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                        <XAxis
                          dataKey="shortName"
                          interval={0}
                          tick={{ fontSize: 10 }}
                          angle={-20}
                          textAnchor="end"
                          height={56}
                        />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                        <Tooltip content={renderComparisonLeaderboardTooltip} />
                        <Bar
                          dataKey="overallScore"
                          name="Overall Score"
                          fill="#fb923c"
                          radius={[6, 6, 0, 0]}
                          activeBar={{ fill: "#fdba74" }}
                          onMouseOver={(data: any) =>
                            setComparisonHoverLabel(typeof data?.shortName === "string" ? data.shortName : null)
                          }
                          onMouseOut={() => setComparisonHoverLabel(null)}
                        >
                          {comparisonLeaderboardData.map((entry, index) => {
                            const isActive = !comparisonHoverLabel || comparisonHoverLabel === entry.shortName;
                            return (
                              <Cell
                                key={`overall-cell-${entry.id}-${index}`}
                                fill="#fb923c"
                                fillOpacity={isActive ? 0.95 : 0.4}
                                stroke={isActive ? "#fed7aa" : "none"}
                                strokeWidth={isActive ? 1 : 0}
                                cursor="pointer"
                              />
                            );
                          })}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="xl:col-span-4 rounded-xl border border-border p-3">
                  <p className="text-sm font-semibold text-foreground">Top Student Rankboard</p>
                  <div className="mt-3 space-y-3">
                    {rankedStudentComparison.slice(0, 6).map((student, index) => (
                      <div key={`ranked-student-${student.id}-${index}`} className="rounded-lg border border-border px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium text-foreground truncate">
                            #{index + 1} {student.name}
                          </p>
                          <span className="text-xs font-semibold text-primary">{Number(student.overallScore || 0).toFixed(1)}%</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1 truncate">{student.cohortLabel}</p>
                        <div className="mt-2 h-1.5 rounded-full bg-muted">
                          <div
                            className="h-1.5 rounded-full bg-primary"
                            style={{ width: `${Math.max(0, Math.min(Number(student.overallScore || 0), 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-sm font-semibold text-foreground">Best Classes</p>
                  <div className="mt-3 space-y-3">
                    {effectiveClassPerformanceData.slice(0, 3).map((item) => (
                      <div key={`class-performance-${item.id}`}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <p className="text-muted-foreground truncate">{item.label}</p>
                          <span className="font-semibold text-foreground">{Number(item.avgScore || 0).toFixed(1)}%</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-muted">
                          <div
                            className="h-1.5 rounded-full bg-emerald-500"
                            style={{ width: `${Math.max(0, Math.min(Number(item.avgScore || 0), 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-sm font-semibold text-foreground">Best Courses</p>
                  <div className="mt-3 space-y-3">
                    {effectiveCoursePerformanceData.slice(0, 3).map((item) => (
                      <div key={`course-performance-${item.id}`}>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <p className="text-muted-foreground truncate">{item.label}</p>
                          <span className="font-semibold text-foreground">{Number(item.avgScore || 0).toFixed(1)}%</span>
                        </div>
                        <div className="mt-1 h-1.5 rounded-full bg-muted">
                          <div
                            className="h-1.5 rounded-full bg-violet-500"
                            style={{ width: `${Math.max(0, Math.min(Number(item.avgScore || 0), 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card className={cn(largePanelCardClass, "overflow-hidden h-[460px] flex flex-col")}>
            <CardHeader className="pb-3">
              <CardTitle className="text-xl font-semibold tracking-tight">Recent Activity</CardTitle>
              <p className="mt-2 text-sm text-muted-foreground flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>
                  <span className="text-primary font-semibold">AI Summary:</span>{" "}
                  {activitySummary.submissions} submissions, {activitySummary.enrollments} new students, {activitySummary.courseUpdates} course updates
                </span>
              </p>
            </CardHeader>
            <CardContent className="px-0 pb-0 flex-1 flex flex-col min-h-0">
              <div className="border-y border-border">
                <div className="flex items-center gap-1 px-4 sm:px-6 overflow-x-auto">
                  {[
                    { key: 'all', label: 'All' },
                    { key: 'enrollments', label: 'Enrollments' },
                    { key: 'submissions', label: 'Submissions' },
                    { key: 'course-updates', label: 'Course Updates' },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActivityTab(tab.key as 'all' | 'enrollments' | 'submissions' | 'course-updates')}
                      className={cn(
                        "px-3 py-3 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors",
                        activityTab === tab.key
                          ? "border-primary text-primary"
                          : "border-transparent text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {visibleActivities.map((activity, index) => {
                  const detailParts = (activity.activityDetail || "").split(" • ");
                  const target = detailParts[0] || activity.email;
                  const meta = detailParts.slice(1).join(" • ");
                  const activityPhotoUrl = resolveProfilePhotoUrl(activity.profilePhotoUrl);
                  const fallbackAvatarUrl = buildInitialsAvatarDataUrl(activity.actor);
                  return (
                    <div
                      key={activity.id || `${activity.actor}-${index}`}
                      className="px-4 sm:px-6 py-4 border-b border-border/70 last:border-b-0"
                    >
                      <div className="flex items-start gap-4">
                        <div className="h-12 w-12 rounded-full border border-primary/20 bg-primary/5 flex items-center justify-center overflow-hidden shrink-0">
                          <img
                            src={activityPhotoUrl || fallbackAvatarUrl}
                            alt={activity.actor}
                            className="h-11 w-11 rounded-full object-cover"
                            onError={(event) => {
                              const img = event.currentTarget;
                              if (img.src !== fallbackAvatarUrl) {
                                img.src = fallbackAvatarUrl;
                              }
                            }}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-lg font-semibold text-foreground truncate">
                            {activity.activityTitle || "Recent Activity"}
                          </p>
                          <p className="text-base text-muted-foreground truncate">
                            <span className="font-medium text-foreground">{activity.actor}</span>{" "}
                            <span>→</span>{" "}
                            <span className="font-semibold text-primary">{target}</span>
                          </p>
                          {meta ? (
                            <p className="mt-1 text-sm text-muted-foreground truncate">{meta}</p>
                          ) : (
                            <p className="mt-1 text-sm text-muted-foreground truncate">{activity.email}</p>
                          )}
                          <p className="mt-1 text-sm text-muted-foreground flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            {toRelativeTime(activity.createdAt)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {visibleActivities.length === 0 && (
                  <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                    No activity found for this tab.
                  </div>
                )}
              </div>
              {filteredActivities.length > 0 && (
                <div className="px-4 sm:px-6 py-3 border-t border-border/70 flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    Page {currentActivityPage} of {totalActivityPages}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={currentActivityPage === 1}
                      onClick={() => setActivityPage((prev) => Math.max(1, prev - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={currentActivityPage >= totalActivityPages}
                      onClick={() => setActivityPage((prev) => Math.min(totalActivityPages, prev + 1))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Assignment & Quiz Overview */}
          <Card className={cn(largePanelCardClass, "h-[460px] flex flex-col")}>
            <CardHeader className="pb-3">
              <CardTitle className="text-lg font-semibold">Assignment & Quiz Overview</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 flex-1 min-h-0">
              <div>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Total Assignments</span>
                  <span className="font-semibold text-foreground">{stats.totalAssessments ?? 0} / {totalAssessmentTarget}</span>
                </div>
                <div className="h-2.5 rounded-full bg-gray-100">
                  <div className="h-2.5 rounded-full bg-emerald-500" style={{ width: `${Math.max(0, Math.min(totalAssignmentsProgress, 100))}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Quiz Engagement</span>
                  <span className="font-semibold text-foreground">{stats.resumeUploadsLast30Days} / {quizEngagementBase}</span>
                </div>
                <div className="h-2.5 rounded-full bg-gray-100">
                  <div className="h-2.5 rounded-full bg-sky-500" style={{ width: `${Math.max(0, Math.min(quizEngagementProgress, 100))}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">In Progress</span>
                  <span className="font-semibold text-foreground">{inProgressUsers} / {totalAssessments}</span>
                </div>
                <div className="h-2.5 rounded-full bg-gray-100">
                  <div className="h-2.5 rounded-full bg-orange-500" style={{ width: `${Math.max(0, Math.min(pendingGradingProgress, 100))}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Average Score</span>
                  <span className="font-semibold text-foreground">{averageScore}%</span>
                </div>
                <div className="h-2.5 rounded-full bg-gray-100">
                  <div className="h-2.5 rounded-full bg-red-400" style={{ width: `${Math.max(0, Math.min(Math.round(averageScore), 100))}%` }} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                Performance metrics are refreshed throughout the day.
              </p>
            </CardContent>
          </Card>

          {/* Daily Resume Uploads */}
          <Card className={cn(largePanelCardClass, "h-[420px] flex flex-col")}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-lg font-semibold flex items-center gap-2">
                  <span className={cn(headerIconClass, "text-primary bg-primary/10")}>
                    <FileText className="w-4 h-4" />
                  </span>
                  Daily Resume Uploads
                </CardTitle>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1">
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Today</p>
                  <p className="text-2xl font-bold">{(stats.resumeUploadsToday ?? 0).toLocaleString()}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Last 7 Days</p>
                  <p className="text-2xl font-bold">{(stats.resumeUploadsLast7Days ?? 0).toLocaleString()}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Last 30 Days</p>
                  <p className="text-2xl font-bold">{(stats.resumeUploadsLast30Days ?? 0).toLocaleString()}</p>
                </div>
              </div>
              {stats.resumeUploadsByDay.length > 0 ? (
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={stats.resumeUploadsByDay}>
                      <XAxis
                        dataKey="name"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10 }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 12 }}
                        allowDecimals={false}
                      />
                      <Bar
                        dataKey="value"
                        fill="hsl(var(--primary))"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-48 flex items-center justify-center text-muted-foreground text-sm border border-dashed rounded-lg">
                  No resume uploads yet. Upload resumes to see daily trend.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Platform Activity Trends */}
          <Card className={cn(largePanelCardClass, "h-[420px] flex flex-col")}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-lg font-semibold">Platform Activity Trends</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Last 30 days • <span className="font-medium text-foreground">{platformTotals.total}</span> total activities • Peak day:{" "}
                  <span className="font-medium text-foreground">{peakPlatformDay?.name ?? "N/A"}</span>
                </p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-4">
                <div className="rounded-lg border border-border p-2">
                  <p className="text-[11px] text-muted-foreground">Users</p>
                  <p className="text-base font-semibold">{platformTotals.users}</p>
                </div>
                <div className="rounded-lg border border-border p-2">
                  <p className="text-[11px] text-muted-foreground">Courses</p>
                  <p className="text-base font-semibold">{platformTotals.courses}</p>
                </div>
                <div className="rounded-lg border border-border p-2">
                  <p className="text-[11px] text-muted-foreground">Assessments</p>
                  <p className="text-base font-semibold">{platformTotals.assessments}</p>
                </div>
                <div className="rounded-lg border border-border p-2">
                  <p className="text-[11px] text-muted-foreground">Categories</p>
                  <p className="text-base font-semibold">{platformTotals.categories}</p>
                </div>
                <div className="rounded-lg border border-border p-2">
                  <p className="text-[11px] text-muted-foreground">Use Cases</p>
                  <p className="text-base font-semibold">{platformTotals.useCases}</p>
                </div>
              </div>
              {platformActivityByDay.length > 0 ? (
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={platformActivityByDay}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis
                        dataKey="name"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10 }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 12 }}
                        allowDecimals={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "0.5rem",
                          borderColor: "hsl(var(--border))",
                          backgroundColor: "hsl(var(--background))",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="users"
                        name="Users"
                        stroke="hsl(var(--primary))"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="courses"
                        name="Courses"
                        stroke="#16a34a"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="assessments"
                        name="Assessments"
                        stroke="#0284c7"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="categories"
                        name="Categories"
                        stroke="#d97706"
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="useCases"
                        name="Use Cases"
                        stroke="#7c3aed"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">
                  No platform activity data available for the last 30 days.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
