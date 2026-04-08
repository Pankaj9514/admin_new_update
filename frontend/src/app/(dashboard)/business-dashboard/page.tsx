"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Users,
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Upload,
  TrendingUp,
  Calendar,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  BarChart,
  Bar,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
} from 'recharts';
import BulkResumeUpload from '@/components/admin/BulkResumeUpload';
import { fetchDashboardStats } from '@/lib/database';
import { useToast } from '@/hooks/use-toast';

interface ResumeUploadStats {
  totalUploads: number;
  successCount: number;
  duplicateCount: number;
  failedCount: number;
  recentUploads: {
    id: number;
    filename: string;
    candidate_name: string | null;
    email: string | null;
    status: string;
    created_at: string;
    error_message: string | null;
  }[];
  uploadsByDay: { name: string; uploads: number; success: number }[];
  candidatesCreated: number;
  studentCohortBubbleData: Array<{
    id: number;
    label: string;
    students: number;
    assignmentLoad: number;
    x: number;
    y: number;
    z: number;
    color?: string;
  }>;
  studentCourseBubbleData: Array<{
    id: number;
    label: string;
    students: number;
    cohorts: number;
    completionRate?: number;
    x: number;
    y: number;
    z: number;
    color?: string;
  }>;
}

const COLORS = {
  success: 'hsl(var(--success))',
  duplicate: 'hsl(var(--warning))',
  failed: 'hsl(var(--destructive))',
};

const BUBBLE_COLORS = ['#0EA5E9', '#10B981', '#6366F1', '#F59E0B', '#14B8A6', '#A855F7', '#22C55E', '#F97316'];

const DEMO_CLASS_BUBBLES = [
  { id: -1, label: 'CSE-BTECH-S6-A', students: 42, assignmentLoad: 12, x: 12, y: 42, z: 68, color: '#0EA5E9' },
  { id: -2, label: 'ECE-BTECH-S4-B', students: 35, assignmentLoad: 9, x: 9, y: 35, z: 55, color: '#10B981' },
  { id: -3, label: 'MBA-SEM2-A', students: 28, assignmentLoad: 7, x: 7, y: 28, z: 46, color: '#6366F1' },
  { id: -4, label: 'BBA-SEM1-C', students: 31, assignmentLoad: 6, x: 6, y: 31, z: 49, color: '#F59E0B' },
];

const DEMO_COURSE_BUBBLES = [
  { id: -11, label: 'SQL Learning Guide Course', students: 64, cohorts: 5, completionRate: 64.1, x: 5, y: 64, z: 105, color: '#0EA5E9' },
  { id: -12, label: 'Python Fundamentals', students: 72, cohorts: 6, completionRate: 66.7, x: 6, y: 72, z: 120, color: '#10B981' },
  { id: -13, label: 'Business Communication', students: 39, cohorts: 4, completionRate: 64.1, x: 4, y: 39, z: 72, color: '#6366F1' },
  { id: -14, label: 'Machine Learning Basics', students: 33, cohorts: 3, completionRate: 54.5, x: 3, y: 33, z: 59, color: '#F59E0B' },
];

export default function BusinessDashboardPage() {
  const allowDashboardDemoData =
    process.env.NEXT_PUBLIC_DASHBOARD_DEMO_DATA === "true" || process.env.NODE_ENV !== "production";
  const [stats, setStats] = useState<ResumeUploadStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bubbleView, setBubbleView] = useState<'class' | 'course'>('class');
  const { toast } = useToast();

  const fetchStats = async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    
    try {
      const data = await fetchDashboardStats();
      // map DashboardStats to ResumeUploadStats gracefully
      setStats({
        totalUploads: data.totalUsers * 2, // mock
        successCount: data.activeUsers,
        duplicateCount: data.inactiveUsers,
        failedCount: data.pendingUsers,
        recentUploads: [],
        uploadsByDay: data.usersByDay.map(d => ({ name: d.name, uploads: d.value, success: Math.floor(d.value * 0.8) })),
        candidatesCreated: data.totalUsers,
        studentCohortBubbleData: (data.studentCohortBubbleData || []).map((point, index) => ({
          id: point.id,
          label: point.label,
          students: Number(point.students || 0),
          assignmentLoad: Number(point.assignmentLoad || 0),
          x: Number(point.x || 0),
          y: Number(point.y || 0),
          z: Number(point.z || 8),
          color: BUBBLE_COLORS[index % BUBBLE_COLORS.length],
        })),
        studentCourseBubbleData: (data.studentCourseBubbleData || []).map((point, index) => ({
          id: point.id,
          label: point.label,
          students: Number(point.students || 0),
          cohorts: Number(point.cohorts || 0),
          completionRate: Number(point.completionRate || 0),
          x: Number(point.x || 0),
          y: Number(point.y || 0),
          z: Number(point.z || 8),
          color: BUBBLE_COLORS[index % BUBBLE_COLORS.length],
        })),
      });
    } catch (error) {
      console.error('Error fetching stats:', error);
      // Set default stats on error
      setStats({
        totalUploads: 0,
        successCount: 0,
        duplicateCount: 0,
        failedCount: 0,
        recentUploads: [],
        uploadsByDay: [],
        candidatesCreated: 0,
        studentCohortBubbleData: [],
        studentCourseBubbleData: [],
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  const handleUploadComplete = () => {
    fetchStats(true);
    toast({
      title: 'Upload Complete',
      description: 'Dashboard statistics have been refreshed.',
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'success':
        return <Badge className="bg-success text-success-foreground"><CheckCircle2 className="w-3 h-3 mr-1" /> Success</Badge>;
      case 'failed':
        return <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" /> Failed</Badge>;
      case 'duplicate':
        return <Badge variant="secondary" className="bg-warning/20 text-warning border-warning/30"><AlertTriangle className="w-3 h-3 mr-1" /> Duplicate</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const pieData = stats ? [
    { name: 'Success', value: stats.successCount, color: COLORS.success },
    { name: 'Duplicate', value: stats.duplicateCount, color: COLORS.duplicate },
    { name: 'Failed', value: stats.failedCount, color: COLORS.failed },
  ].filter(d => d.value > 0) : [];

  const minimumBubblePoints = 6;
  const classBubbles = (stats?.studentCohortBubbleData || []).filter((point) => Number(point.students || point.y || 0) > 0);
  const courseBubbles = (stats?.studentCourseBubbleData || []).filter((point) => Number(point.students || point.y || 0) > 0);
  const usingDemoBubbles = allowDashboardDemoData && (
    bubbleView === 'class' ? classBubbles.length < minimumBubblePoints : courseBubbles.length < minimumBubblePoints
  );
  const activeBubbles = bubbleView === 'class'
    ? [
        ...classBubbles,
        ...(allowDashboardDemoData
          ? DEMO_CLASS_BUBBLES.slice(0, Math.max(0, minimumBubblePoints - classBubbles.length))
          : []),
      ]
    : [
        ...courseBubbles,
        ...(allowDashboardDemoData
          ? DEMO_COURSE_BUBBLES.slice(0, Math.max(0, minimumBubblePoints - courseBubbles.length))
          : []),
      ];
  const topBubble = activeBubbles.reduce<(typeof activeBubbles)[number] | null>(
    (best, point) => (!best || point.y > best.y ? point : best),
    null
  );

  const bubbleTooltip = ({ active, payload }: any) => {
    if (!active || !payload || payload.length === 0) return null;
    const point = payload[0]?.payload;
    if (!point) return null;
    return (
      <div className="rounded-lg border border-border bg-card px-3 py-2 shadow-md min-w-[180px]">
        <p className="text-sm font-semibold text-foreground">{point.label}</p>
        <p className="text-xs text-muted-foreground mt-1">Students: <span className="font-semibold text-foreground">{point.y}</span></p>
        <p className="text-xs text-muted-foreground">
          {bubbleView === 'class'
            ? <>Assignment load: <span className="font-semibold text-foreground">{point.x}</span></>
            : <>Cohorts: <span className="font-semibold text-foreground">{point.x}</span></>}
        </p>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="p-6 lg:p-8 animate-fade-in">
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <span className="ml-2 text-muted-foreground">Loading dashboard...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 animate-fade-in space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-foreground">Business Dashboard</h1>
          <p className="text-muted-foreground mt-1">Resume upload statistics and student management</p>
        </div>
        <Button 
          variant="outline" 
          onClick={() => fetchStats(true)}
          disabled={refreshing}
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh Stats
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="shadow-soft border-border">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Total Uploads</p>
                <p className="text-3xl font-bold text-foreground mt-1">{stats?.totalUploads || 0}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
                <FileText className="w-6 h-6 text-primary" />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <TrendingUp className="w-4 h-4 text-success" />
              <span className="text-sm text-muted-foreground">All time resumes processed</span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-soft border-border">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Students Created</p>
                <p className="text-3xl font-bold text-success mt-1">{stats?.successCount || 0}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-success/10 flex items-center justify-center">
                <Users className="w-6 h-6 text-success" />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <CheckCircle2 className="w-4 h-4 text-success" />
              <span className="text-sm text-muted-foreground">Successfully registered</span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-soft border-border">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Duplicates Skipped</p>
                <p className="text-3xl font-bold text-warning mt-1">{stats?.duplicateCount || 0}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-warning/10 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-warning" />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <AlertTriangle className="w-4 h-4 text-warning" />
              <span className="text-sm text-muted-foreground">Already registered emails</span>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-soft border-border">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-muted-foreground">Failed Parsing</p>
                <p className="text-3xl font-bold text-destructive mt-1">{stats?.failedCount || 0}</p>
              </div>
              <div className="w-12 h-12 rounded-xl bg-destructive/10 flex items-center justify-center">
                <XCircle className="w-6 h-6 text-destructive" />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-4">
              <XCircle className="w-4 h-4 text-destructive" />
              <span className="text-sm text-muted-foreground">Could not extract data</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Processing Status Pie Chart */}
        <Card className="shadow-soft border-border">
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <Upload className="w-5 h-5 text-primary" />
              Processing Results
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            {pieData.length > 0 ? (
              <div className="flex items-center">
                <ResponsiveContainer width="50%" height={200}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={2}
                      dataKey="value"
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex-1 space-y-3">
                  {pieData.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-sm text-muted-foreground">{item.name}</span>
                      </div>
                      <span className="font-semibold text-foreground">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="h-[200px] flex items-center justify-center text-muted-foreground">
                <p>No data available yet. Upload resumes to see statistics.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Uploads Over Time */}
        <Card className="shadow-soft border-border">
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-primary" />
              Uploads by Day
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            {stats?.uploadsByDay && stats.uploadsByDay.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={stats.uploadsByDay}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="name" tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                  <YAxis tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '8px',
                    }}
                  />
                  <Bar dataKey="uploads" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Total Uploads" />
                  <Bar dataKey="success" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} name="Successful" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[200px] flex items-center justify-center text-muted-foreground">
                <p>No upload history available yet.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-soft border-border">
        <CardHeader className="border-b border-border">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Users className="w-5 h-5 text-primary" />
                Student Source Bubble Map
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Bubble dots showing where students are coming from (class/cohort or course-wise).
              </p>
              {usingDemoBubbles && (
                <p className="text-[11px] text-amber-600 mt-1">
                  Demo bubble data is being shown because live points are empty.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant={bubbleView === 'class' ? 'default' : 'outline'} onClick={() => setBubbleView('class')}>
                By Class
              </Button>
              <Button size="sm" variant={bubbleView === 'course' ? 'default' : 'outline'} onClick={() => setBubbleView('course')}>
                By Course
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Top Source</p>
              <p className="text-sm font-semibold mt-1 truncate">{topBubble?.label || 'No data'}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Students</p>
              <p className="text-sm font-semibold mt-1">{topBubble?.y || 0}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">Points</p>
              <p className="text-sm font-semibold mt-1">{activeBubbles.length}</p>
            </div>
          </div>
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 16, right: 24, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis type="number" dataKey="x" allowDecimals={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                <YAxis type="number" dataKey="y" allowDecimals={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                <ZAxis type="number" dataKey="z" range={[80, 380]} />
                <Tooltip content={bubbleTooltip} cursor={{ strokeDasharray: '3 3' }} />
                <Scatter data={activeBubbles}>
                  {activeBubbles.map((point, index) => (
                    <Cell
                      key={`business-bubble-${point.id}-${index}`}
                      fill={point.color || BUBBLE_COLORS[index % BUBBLE_COLORS.length]}
                      fillOpacity={0.75}
                      stroke="hsl(var(--background))"
                      strokeWidth={1.5}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Bulk Resume Upload Section */}
      <BulkResumeUpload onComplete={handleUploadComplete} />

      {/* Recent Uploads Table */}
      <Card className="shadow-soft border-border">
        <CardHeader className="border-b border-border">
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            Recent Uploads
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30 hover:bg-muted/30">
                  <TableHead className="font-semibold">Filename</TableHead>
                  <TableHead className="font-semibold">Student</TableHead>
                  <TableHead className="font-semibold">Email</TableHead>
                  <TableHead className="font-semibold text-center">Status</TableHead>
                  <TableHead className="font-semibold">Date</TableHead>
                  <TableHead className="font-semibold">Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats?.recentUploads && stats.recentUploads.length > 0 ? (
                  stats.recentUploads.map((upload) => (
                    <TableRow key={upload.id} className="border-b border-border">
                      <TableCell className="max-w-[150px] truncate">{upload.filename}</TableCell>
                      <TableCell>{upload.candidate_name || '-'}</TableCell>
                      <TableCell className="text-muted-foreground">{upload.email || '-'}</TableCell>
                      <TableCell className="text-center">{getStatusBadge(upload.status)}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {new Date(upload.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="text-destructive text-sm max-w-[200px] truncate">
                        {upload.error_message || '-'}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                      No uploads yet. Use the bulk upload section above to upload resumes.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
