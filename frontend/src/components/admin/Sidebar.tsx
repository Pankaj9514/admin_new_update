"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/api';
import { useInstanceBranding } from '@/hooks/use-instance-branding';
import {
  Users,
  UserPlus,
  Settings,
  LayoutDashboard,
  LogOut,
  ChevronRight,
  FolderOpen,
  FileText,
  Briefcase,
  BookOpen,
  ClipboardCheck,
  Wallet,
  GraduationCap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import growqrLogo from '@/assets/growqr-logo.jpg';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

type FeatureKey =
  | 'platform_courses'
  | 'instance_courses'
  | 'platform_assessments'
  | 'instance_assessments'
  | 'platform_roleplay'
  | 'instance_roleplay'
  | 'finance_payments';

type FeatureFlags = Record<FeatureKey, boolean>;

const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  platform_courses: false,
  instance_courses: false,
  platform_assessments: false,
  instance_assessments: false,
  platform_roleplay: false,
  instance_roleplay: false,
  finance_payments: false,
};

type FeatureApi = {
  key?: string;
  enabled?: boolean;
  is_enabled?: boolean;
  active?: boolean;
};

const normalizeFeatureFlags = (payload: FeatureApi[] | Record<string, FeatureApi | boolean> | undefined): FeatureFlags => {
  const next = { ...DEFAULT_FEATURE_FLAGS };
  if (Array.isArray(payload)) {
    for (const feature of payload) {
      const key = String(feature.key || '').trim() as FeatureKey;
      if (!(key in next)) continue;
      next[key] = Boolean(feature.enabled ?? feature.is_enabled ?? feature.active);
    }
    return next;
  }
  if (!payload || typeof payload !== 'object') return next;
  for (const [rawKey, rawValue] of Object.entries(payload)) {
    const key = String(rawKey || '').trim() as FeatureKey;
    if (!(key in next)) continue;
    if (typeof rawValue === 'boolean') {
      next[key] = rawValue;
      continue;
    }
    next[key] = Boolean(rawValue.enabled ?? rawValue.is_enabled ?? rawValue.active);
  }
  return next;
};

const getNavSections = (isBusinessUser: boolean, featureFlags: FeatureFlags) => {
  const roleplayEnabled = featureFlags.platform_roleplay || featureFlags.instance_roleplay;
  const coursesEnabled = featureFlags.platform_courses || featureFlags.instance_courses;
  const assessmentsEnabled = featureFlags.platform_assessments || featureFlags.instance_assessments;
  const financeEnabled = featureFlags.finance_payments;

  const sections = [
    {
      title: 'ADMIN PANEL',
      items: [
        { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
        ...(isBusinessUser ? [{ to: '/business-dashboard', icon: Briefcase, label: 'Business Dashboard' }] : []),
      ],
    },
    {
      title: 'USER MANAGEMENT',
      items: [
        { to: '/users', icon: Users, label: 'All Users' },
        { to: '/candidates', icon: UserPlus, label: 'Students' },
      ],
    },
    {
      title: 'ROLE PLAY',
      items: roleplayEnabled
        ? [
            { to: '/categories', icon: FolderOpen, label: 'Categories' },
            { to: '/use-cases', icon: FileText, label: 'Use Cases' },
          ]
        : [],
    },
    {
      title: 'UPSKILLING',
      items: [
        ...(coursesEnabled ? [{ to: '/courses', icon: BookOpen, label: 'Course' }] : []),
        ...(assessmentsEnabled ? [{ to: '/assessments', icon: ClipboardCheck, label: 'Assessment' }] : []),
      ],
    },
    {
      title: 'ACADEMICS',
      items: [{ to: '/academic-ops', icon: GraduationCap, label: 'University Ops' }],
    },
    {
      title: 'FINANCE',
      items: financeEnabled ? [{ to: '/finance', icon: Wallet, label: 'Finance' }] : [],
    },
  ];

  return sections.filter((section) => section.items.length > 0);
};

export default function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { logout, user } = useAuth();
  const pathname = usePathname();
  const { branding } = useInstanceBranding();
  const [logoSrc, setLogoSrc] = useState(growqrLogo.src);
  const [featureFlags, setFeatureFlags] = useState<FeatureFlags>(DEFAULT_FEATURE_FLAGS);

  useEffect(() => {
    const nextLogoSrc = String(branding.logoUrl || '').trim();
    setLogoSrc(nextLogoSrc || growqrLogo.src);
  }, [branding.logoUrl]);

  useEffect(() => {
    let mounted = true;
    const loadFeatures = async () => {
      try {
        const response = await apiFetch<{
          context?: { features?: FeatureApi[] | Record<string, FeatureApi | boolean> };
          features?: FeatureApi[] | Record<string, FeatureApi | boolean>;
        }>('/instance');
        const payload = response.context?.features ?? response.features;
        if (!mounted) return;
        setFeatureFlags(normalizeFeatureFlags(payload));
      } catch {
        // Keep conservative defaults (all feature-driven nav hidden) when fetch fails.
      }
    };

    loadFeatures();
    const onInstanceUpdated = () => {
      loadFeatures();
    };
    window.addEventListener('instance:updated', onInstanceUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('instance:updated', onInstanceUpdated);
    };
  }, []);

  const handleLogout = () => {
    logout();
  };

  // Check if current user is a Business user
  const isBusinessUser = !!(user && (('role' in user && user.role === 'business') || ('user_type' in user && user.user_type === 'business')));
  const navSections = getNavSections(isBusinessUser, featureFlags);

  return (
    <aside
      className={cn(
        'fixed left-0 top-0 h-screen bg-card text-card-foreground flex flex-col transition-all duration-300 z-50 border-r border-border',
        collapsed ? 'w-16' : 'w-60'
      )}
    >
      {/* Logo */}
      <div className="h-16 flex items-center px-4 border-b border-border">
        <div className="flex h-12 w-[176px] items-center overflow-hidden">
          <img
            src={logoSrc}
            alt={branding.name}
            className={cn(
              'h-12 w-full object-contain',
              logoSrc !== growqrLogo.src && 'origin-left scale-[1.2]'
            )}
            referrerPolicy="no-referrer"
            onError={() => {
              if (logoSrc !== growqrLogo.src) {
                setLogoSrc(growqrLogo.src);
              }
            }}
          />
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggle}
          className="ml-auto w-6 h-6 hover:bg-muted"
        >
          <ChevronRight className={cn('w-4 h-4 transition-transform', !collapsed && 'rotate-180')} />
        </Button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-3 overflow-y-auto scrollbar-thin">
        {navSections.map((section) => (
          <div key={section.title} className="mb-4">
            {!collapsed && (
              <p className="px-3 mb-2 text-[10px] font-semibold text-muted-foreground tracking-wider">
                {section.title}
              </p>
            )}
            <div className="space-y-1">
              {section.items.map((item) => {
                const isActive = pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    href={item.to}
                    className={
                      cn(
                        'flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                      )
                    }
                  >
                    <item.icon className="w-5 h-5 flex-shrink-0" />
                    {!collapsed && <span className="text-sm font-medium">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        <div className="mt-2 pt-2 border-t border-border/70">
          <Link
            href="/settings"
            className={
              cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors',
                pathname === '/settings'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted'
              )
            }
          >
            <Settings className="w-5 h-5 flex-shrink-0" />
            {!collapsed && <span className="text-sm font-medium">Settings</span>}
          </Link>
        </div>
      </nav>

      {/* User section */}
      <div className="p-3 border-t border-border">
        {!collapsed && user && (
          <div className="flex items-center gap-3 px-3 py-3 mb-2 rounded-xl bg-gradient-to-r from-primary to-primary/80 text-primary-foreground">
            <div className="w-10 h-10 rounded-full bg-primary-foreground/20 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div className="overflow-hidden">
              <p className="text-sm font-semibold truncate">
                {user && 'first_name' in user && user.first_name ? user.first_name : user && 'username' in user && user.username ? user.username : 'User'}
              </p>
              <p className="text-xs opacity-80 truncate">
                {user && 'email' in user ? user.email : ''}
              </p>
            </div>
          </div>
        )}
        <Button
          variant="ghost"
          onClick={handleLogout}
          className={cn(
            'w-full text-muted-foreground hover:text-foreground hover:bg-muted',
            collapsed ? 'justify-center px-0' : 'justify-start'
          )}
        >
          <LogOut className="w-5 h-5" />
          {!collapsed && <span className="ml-3 text-sm">Logout</span>}
        </Button>
      </div>
    </aside>
  );
}
