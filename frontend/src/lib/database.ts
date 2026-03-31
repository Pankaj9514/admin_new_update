export * from "./types";
import { apiFetch } from "./api";
import { User, Category, UseCase, DashboardStats, AuthUser } from "./types";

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
    user_type: "candidate",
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

export async function regenerateCandidateQR(id: number): Promise<{ success: boolean; token: string }> {
  return apiFetch<{ success: boolean; token: string }>(`/candidates/${id}/regenerate-qr`, {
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

  const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api'}/users/${userId}/photo`, {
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

export async function resendVerification(email: string): Promise<{ success: boolean; verification_token: string; first_name: string }> {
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

export async function generateMagicToken(userId: number): Promise<string> {
  const result = await apiFetch<any>(`/auth/generate-token/${userId}`, { method: 'POST' });
  return result.token;
}

export async function generateMagicLink(email: string): Promise<{ success: boolean; token: string }> {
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
