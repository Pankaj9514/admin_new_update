"use client";

import React, { useState, useEffect } from 'react';
import Sidebar from '@/components/admin/Sidebar';
import { cn } from '@/lib/utils';
import { Bell, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { useInstanceBranding } from '@/hooks/use-instance-branding';
import { clearAuthSession } from '@/lib/api';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [now, setNow] = useState(new Date());
    const { user, isAuthenticated, loading } = useAuth();
    const router = useRouter();
    const { branding } = useInstanceBranding();

    useEffect(() => {
        if (!loading && !isAuthenticated) {
            router.push('/login');
        }
    }, [isAuthenticated, loading, router]);

    useEffect(() => {
        if (loading || !isAuthenticated || !user) return;
        const role = 'role' in user ? String(user.role || '').trim().toLowerCase() : '';
        if (role && role !== 'admin') {
            clearAuthSession();
            router.replace('/login?reason=admin');
        }
    }, [isAuthenticated, loading, router, user]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    if (loading || !isAuthenticated) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-background">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
        );
    }

    const today = now.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
    const currentTime = now.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
    });

    return (
        <div className="min-h-screen bg-background">
            <Sidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(!sidebarCollapsed)} />

            {/* Top Header */}
            <header
                className={cn(
                    'fixed top-0 right-0 h-16 bg-card border-b border-border flex items-center justify-between px-6 z-40 transition-all duration-300',
                    sidebarCollapsed ? 'left-16' : 'left-60'
                )}
            >
                <div>
                    <h2 className="font-semibold text-foreground">{branding.name}</h2>
                    <p className="text-sm text-muted-foreground">{today} • {currentTime}</p>
                </div>

                <div className="flex items-center gap-4">
                    {/* User dropdown */}
                    <div className="flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity">
                        <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-semibold text-sm">
                            {user && 'first_name' in user && user.first_name ? user.first_name.charAt(0).toUpperCase() : user && 'username' in user && user.username ? user.username.charAt(0).toUpperCase() : 'U'}
                        </div>
                        <div className="hidden sm:block">
                            <p className="text-sm font-medium text-foreground">
                                {user && 'first_name' in user && user.first_name ? user.first_name : user && 'username' in user && user.username ? user.username : 'User'}
                            </p>
                            <p className="text-xs text-muted-foreground">{user && 'email' in user ? user.email : ''}</p>
                        </div>
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                    </div>
                </div>
            </header>

            <main
                className={cn(
                    'min-h-screen pt-16 transition-all duration-300',
                    sidebarCollapsed ? 'ml-16' : 'ml-60'
                )}
            >
                {children}
            </main>


        </div>
    );
}
