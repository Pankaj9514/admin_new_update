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
  XAxis,
  YAxis,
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
  const [stats, setStats] = useState<DashboardStats>(defaultStats);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [activityTab, setActivityTab] = useState<'all' | 'enrollments' | 'submissions' | 'course-updates'>('all');
  const [activityPage, setActivityPage] = useState(1);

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

  useEffect(() => {
    setActivityPage(1);
  }, [activityTab, recentActivity.length]);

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
