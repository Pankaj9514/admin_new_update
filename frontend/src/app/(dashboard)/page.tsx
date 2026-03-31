"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Users,
  MoreHorizontal,
  ArrowRight,
  UserCheck,
  UserX,
  Clock,
  Loader2,
  FileText,
  CheckCircle2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { fetchDashboardStats, DashboardStats } from '@/lib/database';
import { clearAuthSession } from '@/lib/api';
import { useRouter } from 'next/navigation';

// Default empty stats
const defaultStats: DashboardStats = {
  totalUsers: 0,
  activeUsers: 0,
  pendingUsers: 0,
  inactiveUsers: 0,
  totalCategories: 0,
  totalUseCases: 0,
  totalCourses: 0,
  totalAssessments: 0,
  newUsersThisMonth: 0,
  newUsersLastMonth: 0,
  newUsersThisWeek: 0,
  userGrowthPercent: 0,
  usersByDay: [],
  resumeUploadsToday: 0,
  resumeUploadsLast7Days: 0,
  resumeUploadsLast30Days: 0,
  resumeUploadsByDay: [],
  usersByStatus: [
    { name: 'Active', value: 0, color: 'hsl(var(--success))' },
    { name: 'Pending', value: 0, color: 'hsl(var(--warning))' },
    { name: 'Inactive', value: 0, color: 'hsl(var(--muted))' },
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
          newUsersThisWeek: Number(data?.newUsersThisWeek ?? 0),
          usersByDay: Array.isArray(data?.usersByDay) ? data.usersByDay : [],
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
          message.includes('401') ||
          message.toLowerCase().includes('could not validate credentials') ||
          message.toLowerCase().includes('not authenticated') ||
          message.toLowerCase().includes('unauthorized');

        if (looksUnauthorized) {
          clearAuthSession();
          setError('Session expired. Please log in again.');
          router.replace('/login');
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
    const interval = setInterval(() => loadStats(false), 30000);
    return () => clearInterval(interval);
  }, [router, refreshTick]);

  const growthIsPositive = stats.userGrowthPercent >= 0;
  const safeTotalUsers = Math.max(stats.totalUsers, 1);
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
  const totalAssessments = Math.max(stats.totalAssessments ?? 0, 1);
  const totalAssessmentTarget = Math.max((stats.totalAssessments ?? 0) + stats.pendingUsers, 1);
  const totalAssignmentsProgress = Math.round(((stats.totalAssessments ?? 0) / totalAssessmentTarget) * 100);
  const quizEngagementBase = Math.max(stats.totalUsers * 2, 1);
  const quizEngagementProgress = Math.min(100, Math.round((stats.resumeUploadsLast30Days / quizEngagementBase) * 100));
  const pendingGradingProgress = Math.min(100, Math.round((stats.pendingUsers / totalAssessments) * 100));
  const averageScore = Number(((stats.activeUsers / safeTotalUsers) * 100).toFixed(1));

  useEffect(() => {
    setActivityPage(1);
  }, [activityTab, recentActivity.length]);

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
          {/* Total Users */}
          <Card className="col-span-12 md:col-span-6 lg:col-span-3 shadow-soft border-border h-[230px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-primary flex items-center gap-2">
                <Users className="w-4 h-4" />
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

          {/* Active Users */}
          <Card className="col-span-12 md:col-span-6 lg:col-span-3 shadow-soft border-border h-[230px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-success flex items-center gap-2">
                <UserCheck className="w-4 h-4" />
                Active Users
              </CardTitle>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <div className="flex items-baseline gap-2 mb-4">
                <span className="text-3xl font-bold">{stats.activeUsers.toLocaleString()}</span>
                <span className="text-xs text-muted-foreground">
                  ({((stats.activeUsers / safeTotalUsers) * 100).toFixed(1)}%)
                </span>
              </div>
              <div className="h-16">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stats.usersByDay}>
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke="hsl(var(--success))"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center justify-center mt-auto pt-4 border-t border-border">
                <span className="text-xs text-muted-foreground">Real-time from database</span>
              </div>
            </CardContent>
          </Card>

          {/* User Stats - Gradient Card */}
          <Card className="col-span-12 md:col-span-6 lg:col-span-3 bg-gradient-to-br from-primary via-primary/90 to-primary/80 text-primary-foreground shadow-soft border-0 h-[230px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-primary-foreground/90">User Statistics</CardTitle>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-primary-foreground/70 hover:text-primary-foreground hover:bg-primary-foreground/10">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-between">
              <div className="text-center py-2">
                <span className="text-4xl font-bold">{stats.totalUsers.toLocaleString()}</span>
                <p className="text-sm text-primary-foreground/70 mt-1">Total Registered</p>
              </div>
              <div className="grid grid-cols-2 gap-4 mt-2">
                <div className="text-center">
                  <p className="text-lg font-bold">{stats.pendingUsers.toLocaleString()}</p>
                  <p className="text-xs text-primary-foreground/70">Pending</p>
                </div>
                <div className="text-center">
                  <p className="text-lg font-bold">{stats.inactiveUsers.toLocaleString()}</p>
                  <p className="text-xs text-primary-foreground/70">Inactive</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* User Status Overview */}
          <Card className="col-span-12 md:col-span-6 lg:col-span-3 shadow-soft border-border h-[230px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-sm font-medium">User Status</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Total <span className="font-semibold text-foreground">{stats.totalUsers.toLocaleString()}</span>
                </p>
              </div>
            </CardHeader>
            <CardContent className="flex-1 flex items-center">
              <div className="flex items-center gap-6">
                <div className="space-y-2 flex-1">
                  {stats.usersByStatus.map((item, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs">
                      <div className="w-2 h-2 rounded-sm" style={{ backgroundColor: item.color }} />
                      <span className="text-muted-foreground">{item.name}</span>
                      <span className="font-medium ml-auto">{item.value.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
                <div className="relative w-24 h-24">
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

          {/* Pending Users */}
          <Card className="col-span-12 md:col-span-6 lg:col-span-3 shadow-soft border-border h-[230px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-warning flex items-center gap-2">
                <Clock className="w-4 h-4" />
                Pending Users
              </CardTitle>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <div className="flex items-baseline gap-2 mb-4">
                <span className="text-3xl font-bold">{stats.pendingUsers.toLocaleString()}</span>
                <span className="text-xs text-muted-foreground">awaiting approval</span>
              </div>
              <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                <span className="text-xs text-muted-foreground">Requires action</span>
                <ArrowRight className="w-4 h-4 text-warning" />
              </div>
            </CardContent>
          </Card>

          {/* Inactive Users */}
          <Card className="col-span-12 md:col-span-6 lg:col-span-3 shadow-soft border-border h-[230px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                <UserX className="w-4 h-4" />
                Inactive Users
              </CardTitle>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col">
              <div className="flex items-baseline gap-2 mb-4">
                <span className="text-3xl font-bold">{stats.inactiveUsers.toLocaleString()}</span>
                <span className="text-xs text-muted-foreground">
                  ({((stats.inactiveUsers / safeTotalUsers) * 100).toFixed(1)}%)
                </span>
              </div>
              <div className="flex items-center justify-between mt-auto pt-4 border-t border-border">
                <span className="text-xs text-muted-foreground">Consider re-engagement</span>
                <ArrowRight className="w-4 h-4 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>

          {/* User Growth */}
          <Card className="col-span-12 md:col-span-6 lg:col-span-6 shadow-soft border-border h-[230px] flex flex-col">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">User Growth</CardTitle>
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-center">
              <div className="h-2 flex rounded-full overflow-hidden mb-4">
                <div className="bg-success" style={{ width: `${(stats.activeUsers / safeTotalUsers) * 100}%` }} />
                <div className="bg-warning" style={{ width: `${(stats.pendingUsers / safeTotalUsers) * 100}%` }} />
                <div className="bg-muted" style={{ width: `${(stats.inactiveUsers / safeTotalUsers) * 100}%` }} />
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-sm bg-success" />
                    <span className="text-muted-foreground">Active</span>
                  </div>
                  <span className="font-medium">{((stats.activeUsers / safeTotalUsers) * 100).toFixed(0)}%</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-sm bg-warning" />
                    <span className="text-muted-foreground">Pending</span>
                  </div>
                  <span className="font-medium">{((stats.pendingUsers / safeTotalUsers) * 100).toFixed(0)}%</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-sm bg-muted" />
                    <span className="text-muted-foreground">Inactive</span>
                  </div>
                  <span className="font-medium">{((stats.inactiveUsers / safeTotalUsers) * 100).toFixed(0)}%</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card className="col-span-12 lg:col-span-6 shadow-soft border-border overflow-hidden h-[460px] flex flex-col">
            <CardHeader className="pb-3">
              <CardTitle className="text-3xl font-bold tracking-tight">Recent Activity</CardTitle>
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
                  return (
                    <div
                      key={activity.id || `${activity.actor}-${index}`}
                      className="px-4 sm:px-6 py-4 border-b border-border/70 last:border-b-0"
                    >
                      <div className="flex items-start gap-4">
                        <div className="h-12 w-12 rounded-full border border-primary/20 bg-primary/5 flex items-center justify-center overflow-hidden shrink-0">
                          <img
                            src={`https://api.dicebear.com/7.x/${getAvatarStyle(activity.gender)}/svg?seed=${encodeURIComponent(activity.avatarSeed || activity.actor || String(index))}`}
                            alt={activity.actor}
                            className="h-11 w-11 rounded-full object-cover"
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
          <Card className="col-span-12 lg:col-span-6 shadow-soft border-border h-[460px] flex flex-col">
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
                  <span className="text-muted-foreground">Pending Grading</span>
                  <span className="font-semibold text-foreground">{stats.pendingUsers} / {totalAssessments}</span>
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
          <Card className="col-span-12 lg:col-span-6 shadow-soft border-border h-[420px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-lg font-semibold flex items-center gap-2">
                  <FileText className="w-5 h-5 text-primary" />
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

          {/* User Registration By Day */}
          <Card className="col-span-12 lg:col-span-6 shadow-soft border-border h-[420px] flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="text-lg font-semibold">User Registration By Day</CardTitle>
                <p className="text-xs text-muted-foreground mt-1">
                  Last 30 days • <span className="font-medium text-foreground">{stats.newUsersThisMonth}</span> new users this month
                </p>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="flex-1">
              {stats.usersByDay.length > 0 ? (
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={stats.usersByDay}>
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
                      <Line
                        type="monotone"
                        dataKey="value"
                        stroke="hsl(var(--primary))"
                        strokeWidth={2}
                        dot={{ fill: 'hsl(var(--primary))', strokeWidth: 2, r: 3 }}
                        activeDot={{ r: 5, fill: 'hsl(var(--primary))' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">
                  No registration data available for the last 30 days
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
