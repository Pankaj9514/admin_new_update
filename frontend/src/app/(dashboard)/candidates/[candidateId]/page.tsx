"use client";

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
    ChevronLeft,
    User,
    Mail,
    Phone,
    MapPin,
    Clock,
    FileText,
    Download,
    Eye,
    QrCode,
    RotateCw,
    Pencil,
    Trash2,
    UserCheck,
    Loader2,
    Copy,
    GraduationCap,
    Camera
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
    fetchCandidateById,
    updateUser,
    deleteUser,
    regenerateCandidateQR,
    resetCandidateLogin,
    uploadUserProfilePhoto,
    User as UserType
} from '@/lib/database';
import { getApiBase } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

export default function CandidateProfilePage() {
    const params = useParams();
    const router = useRouter();
    const { toast } = useToast();
    const candidateId = parseInt(params.candidateId as string);

    const [candidate, setCandidate] = useState<UserType | null>(null);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);
    const [resumeActionLoading, setResumeActionLoading] = useState(false);
    const [profileImageFailed, setProfileImageFailed] = useState(false);
    const [deleteConfirm, setDeleteConfirm] = useState(false);
    const [editDialogOpen, setEditDialogOpen] = useState(false);
    const [editForm, setEditForm] = useState({
        first_name: '',
        last_name: '',
        email: '',
        phone: '',
        city: '',
        country: '',
    });

    const normalizeStatus = (value?: string) => {
        if (value === 'pending') return 'in_progress';
        if (value === 'inactive') return 'expired';
        if (value === 'activated') return 'active';
        if (value === 'invited' || value === 'in_progress' || value === 'active' || value === 'expired') {
            return value;
        }
        return 'invited';
    };

    const statusLabel = (value?: string) => {
        const normalized = normalizeStatus(value);
        return normalized === 'in_progress'
            ? 'In Progress'
            : normalized.charAt(0).toUpperCase() + normalized.slice(1);
    };

    const formatDateTime = (value?: string | null) => {
        if (!value) return 'N/A';
        const parsed = new Date(value);
        if (Number.isNaN(parsed.getTime())) return value;
        return parsed.toLocaleString();
    };

    const learningStatusLabel = (value?: string | null) => {
        const normalized = String(value || '').trim().toLowerCase();
        if (normalized === 'in_progress') return 'In Progress';
        if (normalized === 'not_started') return 'Not Started';
        if (normalized === 'completed') return 'Completed';
        return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : 'Unknown';
    };

    const learningStatusClass = (value?: string | null) => {
        const normalized = String(value || '').trim().toLowerCase();
        if (normalized === 'completed') return 'bg-success/10 text-success border-success/20';
        if (normalized === 'in_progress') return 'bg-warning/10 text-warning border-warning/20';
        if (normalized === 'not_started') return 'bg-muted text-muted-foreground border-border';
        return 'bg-muted text-muted-foreground border-border';
    };

    useEffect(() => {
        async function loadCandidate() {
            try {
                const data = await fetchCandidateById(candidateId);
                setCandidate(data);
            } catch (error) {
                // Quietly redirect if candidate not found, toast will show the error
                toast({
                    title: 'Profile Unavailable',
                    description: 'The requested student profile could not be found.',
                    variant: 'destructive',
                });
                router.push('/candidates');
            } finally {
                setLoading(false);
            }
        }
        loadCandidate();
    }, [candidateId, router, toast]);

    useEffect(() => {
        setProfileImageFailed(false);
    }, [candidate?.profile_photo_url]);

    const handleStatusToggle = async () => {
        if (!candidate) return;
        setActionLoading(true);
        const current = normalizeStatus(candidate.status);
        const newStatus = current === 'active' ? 'in_progress' : 'active';
        try {
            await updateUser(candidate.id, { status: newStatus });
            setCandidate({ ...candidate, status: newStatus });
            toast({
                title: 'Status Updated',
                description: `Student status set to ${statusLabel(newStatus)}.`,
            });
        } catch (error) {
            toast({
                title: 'Error',
                description: 'Failed to update student status.',
                variant: 'destructive',
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !candidate) return;

        setActionLoading(true);
        try {
            const response = await uploadUserProfilePhoto(candidate.id, file);
            if (response.success) {
                setCandidate({ ...candidate, profile_photo_url: response.url });
                toast({
                    title: 'Success',
                    description: 'Profile photo updated successfully.',
                });
            }
        } catch (error) {
            toast({
                title: 'Error',
                description: 'Failed to upload profile photo.',
                variant: 'destructive',
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handleRegenerateQR = async () => {
        if (!candidate) return;
        setActionLoading(true);
        try {
            const response = await regenerateCandidateQR(candidate.id);
            if (response.success) {
                if (response.token) {
                    setCandidate({
                        ...candidate,
                        metadata: { ...candidate.metadata, magic_token: response.token }
                    });
                }
                toast({
                    title: 'Success',
                    description: response.message || 'Login link and QR code regenerated.',
                });
            }
        } catch (error) {
            toast({
                title: 'Error',
                description: 'Failed to regenerate QR code.',
                variant: 'destructive',
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handleResetLogin = async () => {
        if (!candidate) return;
        setActionLoading(true);
        try {
            await resetCandidateLogin(candidate.id);
            setCandidate({
                ...candidate,
                metadata: { ...candidate.metadata, magic_token: undefined }
            });
            toast({
                title: 'Login Reset',
                description: 'Student login access has been cleared.',
            });
        } catch (error) {
            toast({
                title: 'Error',
                description: 'Failed to reset login access.',
                variant: 'destructive',
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handleDelete = async () => {
        if (!candidate) return;
        setActionLoading(true);
        try {
            await deleteUser(candidate.id);
            toast({
                title: 'Success',
                description: 'Student deleted successfully.',
            });
            router.push('/candidates');
        } catch (error) {
            toast({
                title: 'Error',
                description: 'Failed to delete student.',
                variant: 'destructive',
            });
            setActionLoading(false);
            setDeleteConfirm(false);
        }
    };

    const openEditDialog = () => {
        if (!candidate) return;
        setEditForm({
            first_name: candidate.first_name || '',
            last_name: candidate.last_name || '',
            email: candidate.email || '',
            phone: candidate.phone || '',
            city: candidate.city || '',
            country: candidate.country || '',
        });
        setEditDialogOpen(true);
    };

    const handleSaveDetails = async () => {
        if (!candidate) return;

        const payload = {
            first_name: editForm.first_name.trim(),
            last_name: editForm.last_name.trim(),
            email: editForm.email.trim().toLowerCase(),
            phone: editForm.phone.trim(),
            city: editForm.city.trim(),
            country: editForm.country.trim(),
        };

        if (!payload.first_name || !payload.email) {
            toast({
                title: 'Missing Required Fields',
                description: 'First name and email are required.',
                variant: 'destructive',
            });
            return;
        }

        setActionLoading(true);
        try {
            await updateUser(candidate.id, payload);
            setCandidate({
                ...candidate,
                ...payload,
            });
            setEditDialogOpen(false);
            toast({
                title: 'Details Updated',
                description: 'Student details were updated successfully.',
            });
        } catch (error) {
            toast({
                title: 'Error',
                description: 'Failed to update student details.',
                variant: 'destructive',
            });
        } finally {
            setActionLoading(false);
        }
    };

    const handleCopyLink = () => {
        if (!candidate?.metadata?.magic_token) return;
        const link = `${window.location.origin}/magic-login?token=${candidate.metadata.magic_token}`;
        navigator.clipboard.writeText(link);
        toast({
            title: 'Copied!',
            description: 'Login link copied to clipboard.',
        });
    };

    if (loading) {
        return (
            <div className="flex h-[80vh] items-center justify-center">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
            </div>
        );
    }

    if (!candidate) return null;

    const loginLink = candidate.metadata?.magic_token
        ? `${window.location.origin}/magic-login?token=${candidate.metadata.magic_token}`
        : null;

    const backendOrigin = getApiBase().replace(/\/api\/?$/, '');
    const resolveBackendAssetUrl = (value?: string | null) => {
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

    const profilePhotoUrl = profileImageFailed ? null : resolveBackendAssetUrl(candidate.profile_photo_url);
    const resumeInfo = candidate.resume || null;
    const resumeUrl = resumeInfo?.url
        ? (String(resumeInfo.url).startsWith('http')
            ? String(resumeInfo.url)
            : `${backendOrigin}${String(resumeInfo.url).startsWith('/') ? '' : '/'}${String(resumeInfo.url)}`)
        : null;
    const resumeFilename = resumeInfo?.filename || 'No resume uploaded';
    const resumeUploadedAt = formatDateTime(resumeInfo?.upload_date);
    const resumeFileSize = resumeInfo?.file_size || 'N/A';

    const academicData = candidate.student_academics || {};
    const cohorts = academicData.cohorts || [];
    const courseSummary = academicData.courses?.summary || {
        total: 0,
        completed: 0,
        in_progress: 0,
        not_started: 0,
        average_progress_percent: 0,
    };
    const assessmentSummary = academicData.assessments?.summary || {
        total: 0,
        completed: 0,
        in_progress: 0,
        not_started: 0,
        average_progress_percent: 0,
    };
    const courseItems = academicData.courses?.items || [];
    const assessmentItems = academicData.assessments?.items || [];
    const hasLearningData = courseItems.length > 0 || assessmentItems.length > 0;
    const totalAssignments = (courseSummary.total || 0) + (assessmentSummary.total || 0);
    const totalCompletedAssignments = (courseSummary.completed || 0) + (assessmentSummary.completed || 0);
    const learningCompletionPercent = totalAssignments > 0
        ? Math.round((totalCompletedAssignments / totalAssignments) * 100)
        : 0;

    const handleViewResume = () => {
        if (!resumeUrl) {
            toast({
                title: 'Resume Unavailable',
                description: 'No resume file URL is available for this student.',
                variant: 'destructive',
            });
            return;
        }
        window.open(resumeUrl, '_blank', 'noopener,noreferrer');
    };

    const handleDownloadResume = async () => {
        if (!resumeUrl) {
            toast({
                title: 'Resume Unavailable',
                description: 'No resume file URL is available for this student.',
                variant: 'destructive',
            });
            return;
        }

        setResumeActionLoading(true);
        try {
            const response = await fetch(resumeUrl, { credentials: 'include' });
            if (!response.ok) {
                throw new Error(`Download failed with status ${response.status}`);
            }

            const blob = await response.blob();
            const objectUrl = window.URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = objectUrl;
            anchor.download = resumeFilename || 'resume.pdf';
            document.body.appendChild(anchor);
            anchor.click();
            document.body.removeChild(anchor);
            window.URL.revokeObjectURL(objectUrl);

            toast({
                title: 'Download Started',
                description: 'Resume is being downloaded.',
            });
        } catch (error) {
            // Fallback: open in a new tab if direct blob download is blocked.
            window.open(resumeUrl, '_blank', 'noopener,noreferrer');
            toast({
                title: 'Opened Resume',
                description: 'Direct download was blocked, opened the resume in a new tab instead.',
            });
        } finally {
            setResumeActionLoading(false);
        }
    };

    return (
        <div className="p-6 lg:p-8 animate-fade-in space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-4">
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => router.push('/candidates')}
                        className="hover:bg-primary/10 text-[#ea580b]"
                    >
                        <ChevronLeft className="h-6 w-6" />
                    </Button>
                    <div>
                        <h1 className="text-2xl lg:text-3xl font-bold text-foreground">
                            Student Profile
                        </h1>
                        <p className="text-muted-foreground mt-1">
                            Profile ID: #{candidate.id}
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    {(() => {
                        const normalized = normalizeStatus(candidate.status);
                        const badgeClass =
                            normalized === 'active'
                                ? 'bg-success/10 text-success border-success/20'
                                : normalized === 'in_progress'
                                    ? 'bg-warning/10 text-warning border-warning/20'
                                    : normalized === 'invited'
                                            ? 'bg-primary/10 text-primary border-primary/20'
                                            : 'bg-destructive/10 text-destructive border-destructive/20';
                        return (
                            <Badge className={badgeClass}>
                                {statusLabel(candidate.status).toUpperCase()}
                            </Badge>
                        );
                    })()}
                    <span className="text-xs text-muted-foreground">
                        Created: {new Date(candidate.created_at).toLocaleDateString()}
                    </span>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* LEFT COLUMN: Profile Info & Actions */}
                <div className="space-y-6">
                    {/* Profile Basic Info */}
                    <Card className="border-border shadow-soft overflow-hidden">
                        <CardHeader className="bg-muted/30 pb-4">
                            <div className="flex flex-col items-center text-center">
                                <div className="relative group">
                                    <div className="h-24 w-24 rounded-full bg-primary/10 flex items-center justify-center mb-4 border-2 border-primary/20 overflow-hidden">
                                        {profilePhotoUrl ? (
                                            <img
                                                src={profilePhotoUrl}
                                                alt={`${candidate.first_name} ${candidate.last_name}`}
                                                className="h-full w-full object-cover"
                                                onError={() => setProfileImageFailed(true)}
                                            />
                                        ) : (
                                            <User className="h-12 w-12 text-primary" />
                                        )}
                                    </div>
                                    <label
                                        className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 text-white rounded-full opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity mb-4"
                                    >
                                        <Camera className="h-6 w-6 mb-1" />
                                        <span className="text-[10px] font-medium">Update</span>
                                        <input
                                            type="file"
                                            className="hidden"
                                            accept="image/*"
                                            onChange={handlePhotoUpload}
                                            disabled={actionLoading}
                                        />
                                    </label>
                                    {actionLoading && (
                                        <div className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-full mb-4">
                                            <Loader2 className="h-6 w-6 animate-spin text-white" />
                                        </div>
                                    )}
                                </div>
                                <CardTitle className="text-xl">
                                    {candidate.first_name} {candidate.last_name || ''}
                                </CardTitle>
                                <CardDescription className="flex items-center gap-1 mt-1">
                                    <MapPin className="h-3.5 w-3.5" />
                                    {candidate.city || 'City not specified'}, {candidate.country || '-'}
                                </CardDescription>
                            </div>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-4">
                            <div className="space-y-3">
                                <div className="flex items-center gap-3 text-sm">
                                    <div className="p-1.5 rounded-md bg-muted">
                                        <Mail className="h-4 w-4 text-muted-foreground" />
                                    </div>
                                    <span className="text-foreground break-all">{candidate.email}</span>
                                </div>
                                <div className="flex items-center gap-3 text-sm">
                                    <div className="p-1.5 rounded-md bg-muted">
                                        <Phone className="h-4 w-4 text-muted-foreground" />
                                    </div>
                                    <span className="text-foreground">{candidate.phone || 'No phone number'}</span>
                                </div>
                                <div className="flex items-center gap-3 text-sm">
                                    <div className="p-1.5 rounded-md bg-muted">
                                        <Clock className="h-4 w-4 text-muted-foreground" />
                                    </div>
                                    <span className="text-foreground">
                                        Joined: {new Date(candidate.created_at).toLocaleDateString()}
                                    </span>
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Admin Actions */}
                    <Card className="border-border shadow-soft">
                        <CardHeader className="pb-3">
                            <CardTitle className="text-lg flex items-center gap-2">
                                Admin Actions
                            </CardTitle>
                            <CardDescription>Manage student status and account</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    variant="outline"
                                    className="w-full gap-2 justify-start"
                                    onClick={handleStatusToggle}
                                    disabled={actionLoading}
                                >
                                    {normalizeStatus(candidate.status) === 'active' ? (
                                        <><Clock className="h-4 w-4 text-warning" /> Mark In Progress</>
                                    ) : (
                                        <><UserCheck className="h-4 w-4 text-success" /> Mark Active</>
                                    )}
                                </Button>
                                <Button
                                    variant="outline"
                                    className="w-full gap-2 justify-start"
                                    onClick={openEditDialog}
                                    disabled={actionLoading}
                                >
                                    <Pencil className="h-4 w-4" /> Edit Details
                                </Button>
                            </div>
                            <Button
                                variant="outline"
                                className="w-full gap-2 justify-start text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={() => setDeleteConfirm(true)}
                            >
                                <Trash2 className="h-4 w-4" /> Delete Student
                            </Button>
                        </CardContent>
                    </Card>
                </div>

                {/* MIDDLE COLUMN: Academic Progress, Resume & Login */}
                <div className="lg:col-span-2 space-y-6">
                    <Card className="border-border shadow-soft">
                        <CardHeader className="pb-3 border-b mb-4">
                            <CardTitle className="text-lg flex items-center gap-2">
                                <GraduationCap className="h-5 w-5 text-primary" />
                                Academic Progress
                            </CardTitle>
                            <CardDescription>
                                Real-time progress from assigned courses and assessments.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-5">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="rounded-lg border p-3 bg-muted/20">
                                    <p className="text-xs text-muted-foreground">Overall Completion</p>
                                    <p className="text-2xl font-bold text-foreground">{learningCompletionPercent}%</p>
                                    <Progress value={learningCompletionPercent} className="h-2 mt-2" />
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        {totalCompletedAssignments} of {totalAssignments} completed
                                    </p>
                                </div>
                                <div className="rounded-lg border p-3 bg-muted/20">
                                    <p className="text-xs text-muted-foreground">Course Assignments</p>
                                    <p className="text-2xl font-bold text-foreground">{courseSummary.completed}/{courseSummary.total}</p>
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        In Progress: {courseSummary.in_progress} • Not Started: {courseSummary.not_started}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Avg Progress: {courseSummary.average_progress_percent}%
                                    </p>
                                </div>
                                <div className="rounded-lg border p-3 bg-muted/20">
                                    <p className="text-xs text-muted-foreground">Assessment Assignments</p>
                                    <p className="text-2xl font-bold text-foreground">{assessmentSummary.completed}/{assessmentSummary.total}</p>
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        In Progress: {assessmentSummary.in_progress} • Not Started: {assessmentSummary.not_started}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Avg Progress: {assessmentSummary.average_progress_percent}%
                                    </p>
                                </div>
                            </div>

                            {cohorts.length > 0 && (
                                <div className="space-y-2">
                                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Cohorts</p>
                                    <div className="flex flex-wrap gap-2">
                                        {cohorts.map((cohort) => (
                                            <Badge key={`${cohort.id}-${cohort.role}`} variant="outline" className="text-xs">
                                                {cohort.code} • {cohort.name}
                                            </Badge>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {hasLearningData ? (
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <p className="text-sm font-semibold text-foreground">Courses</p>
                                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                            {courseItems.map((item) => (
                                                <div key={item.activity_id} className="rounded-lg border p-3 bg-card">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="text-sm font-medium text-foreground truncate">{item.title}</p>
                                                        <Badge className={learningStatusClass(item.status)}>
                                                            {learningStatusLabel(item.status)}
                                                        </Badge>
                                                    </div>
                                                    <p className="text-xs text-muted-foreground mt-1">
                                                        Cohort: {item.cohort?.code || '-'} • Progress: {item.progress_percent}%
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        Last activity: {formatDateTime(item.last_activity_at)}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <p className="text-sm font-semibold text-foreground">Assessments</p>
                                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                                            {assessmentItems.map((item) => (
                                                <div key={item.activity_id} className="rounded-lg border p-3 bg-card">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="text-sm font-medium text-foreground truncate">{item.title}</p>
                                                        <Badge className={learningStatusClass(item.status)}>
                                                            {learningStatusLabel(item.status)}
                                                        </Badge>
                                                    </div>
                                                    <p className="text-xs text-muted-foreground mt-1">
                                                        Cohort: {item.cohort?.code || '-'} • Progress: {item.progress_percent}%
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        Last activity: {formatDateTime(item.last_activity_at)}
                                                    </p>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground text-center">
                                    No course or assessment assignments are mapped for this student yet.
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Resume Section */}
                        <Card className="border-border shadow-soft">
                            <CardHeader className="pb-3 border-b mb-4">
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <FileText className="h-5 w-5 text-primary" />
                                    Resume Section
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                {resumeInfo ? (
                                    <div className="flex items-center gap-3 p-3 rounded-lg border bg-muted/20">
                                        <div className="h-10 w-10 shrink-0 rounded bg-destructive/10 flex items-center justify-center">
                                            <FileText className="h-6 w-6 text-destructive" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium truncate">{resumeFilename}</p>
                                            <p className="text-xs text-muted-foreground">Uploaded: {resumeUploadedAt}</p>
                                            <p className="text-xs text-muted-foreground">Size: {resumeFileSize}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="p-3 rounded-lg border bg-muted/20 text-sm text-muted-foreground">
                                        No resume data is available for this student yet.
                                    </div>
                                )}
                                <div className="flex gap-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="flex-1 gap-2"
                                        onClick={handleViewResume}
                                        disabled={!resumeUrl || resumeActionLoading}
                                    >
                                        <Eye className="h-4 w-4" /> View
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="flex-1 gap-2"
                                        onClick={handleDownloadResume}
                                        disabled={!resumeUrl || resumeActionLoading}
                                    >
                                        {resumeActionLoading ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <Download className="h-4 w-4" />
                                        )}{' '}
                                        Download
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>

                        {/* QR + Login Section */}
                        <Card className="border-border shadow-soft">
                            <CardHeader className="pb-3 border-b mb-4">
                                <CardTitle className="text-lg flex items-center gap-2">
                                    <QrCode className="h-5 w-5 text-primary" />
                                    QR + Login
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="flex flex-col items-center gap-4">
                                {loginLink ? (
                                    <>
                                        <div className="bg-white p-2 rounded-lg border border-border shadow-sm">
                                            <QRCodeSVG value={loginLink} size={120} />
                                        </div>
                                        <div className="w-full space-y-2">
                                            <div className="flex items-center justify-between text-xs px-1">
                                                <span className="text-muted-foreground">Login Link</span>
                                                <button onClick={handleCopyLink} className="text-primary hover:underline flex items-center gap-1">
                                                    <Copy className="h-3 w-3" /> Copy
                                                </button>
                                            </div>
                                            <div className="p-2 bg-muted rounded border text-[10px] break-all text-muted-foreground font-mono">
                                                {loginLink}
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <div className="py-8 text-center space-y-3">
                                        <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground/50">
                                            <QrCode className="h-6 w-6" />
                                        </div>
                                        <p className="text-sm text-muted-foreground">No active login link</p>
                                        <Button size="sm" onClick={handleRegenerateQR}>Generate Access</Button>
                                    </div>
                                )}

                                <div className="flex gap-2 w-full pt-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="flex-1 gap-2"
                                        onClick={handleResetLogin}
                                        disabled={actionLoading}
                                    >
                                        <RotateCw className={`h-4 w-4 ${actionLoading ? 'animate-spin' : ''}`} /> Reset Login
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                </div>
            </div>

            {/* Delete Confirmation */}
            <AlertDialog open={deleteConfirm} onOpenChange={setDeleteConfirm}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete Student Profile?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will permanently delete <strong>{candidate.first_name} {candidate.last_name || ''}'s</strong> profile and all associated data.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={actionLoading}>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleDelete}
                            disabled={actionLoading}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Delete Permanently'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Edit Student Details</DialogTitle>
                        <DialogDescription>
                            Update profile fields for this student account.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
                        <div className="space-y-2">
                            <Label htmlFor="first_name">First Name</Label>
                            <Input
                                id="first_name"
                                value={editForm.first_name}
                                onChange={(e) => setEditForm((prev) => ({ ...prev, first_name: e.target.value }))}
                                placeholder="First name"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="last_name">Last Name</Label>
                            <Input
                                id="last_name"
                                value={editForm.last_name}
                                onChange={(e) => setEditForm((prev) => ({ ...prev, last_name: e.target.value }))}
                                placeholder="Last name"
                            />
                        </div>
                        <div className="space-y-2 md:col-span-2">
                            <Label htmlFor="email">Email</Label>
                            <Input
                                id="email"
                                type="email"
                                value={editForm.email}
                                onChange={(e) => setEditForm((prev) => ({ ...prev, email: e.target.value }))}
                                placeholder="name@example.com"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="phone">Phone</Label>
                            <Input
                                id="phone"
                                value={editForm.phone}
                                onChange={(e) => setEditForm((prev) => ({ ...prev, phone: e.target.value }))}
                                placeholder="+91..."
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="city">City</Label>
                            <Input
                                id="city"
                                value={editForm.city}
                                onChange={(e) => setEditForm((prev) => ({ ...prev, city: e.target.value }))}
                                placeholder="City"
                            />
                        </div>
                        <div className="space-y-2 md:col-span-2">
                            <Label htmlFor="country">Country</Label>
                            <Input
                                id="country"
                                value={editForm.country}
                                onChange={(e) => setEditForm((prev) => ({ ...prev, country: e.target.value }))}
                                placeholder="Country"
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setEditDialogOpen(false)}
                            disabled={actionLoading}
                        >
                            Cancel
                        </Button>
                        <Button onClick={handleSaveDetails} disabled={actionLoading}>
                            {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Changes'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
