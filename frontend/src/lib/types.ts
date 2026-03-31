export type UserType = 'admin' | 'business' | 'candidate';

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

export interface DashboardStats {
    totalUsers: number;
    activeUsers: number;
    pendingUsers: number;
    inactiveUsers: number;
    totalCategories?: number;
    totalUseCases?: number;
    totalCourses?: number;
    totalAssessments?: number;
    newUsersThisMonth: number;
    newUsersLastMonth: number;
    newUsersThisWeek?: number;
    userGrowthPercent: number;
    usersByDay: { name: string; value: number }[];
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
