"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { Loader2, Lock, Palette, Settings2, ShieldCheck, Sparkles } from "lucide-react";

type SettingsForm = {
  name: string;
  logo_url: string;
  favicon_url: string;
  primary_color: string;
  secondary_color: string;
  support_email: string;
  support_contact_name: string;
  support_phone: string;
  email_sender_name: string;
  default_language: string;
  timezone: string;
  legal_terms_url: string;
  legal_privacy_url: string;
  notifications_enabled: boolean;
  auto_refresh_enabled: boolean;
  session_timeout_minutes: number;
};

type FeatureKey =
  | "platform_courses"
  | "instance_courses"
  | "platform_assessments"
  | "instance_assessments"
  | "platform_roleplay"
  | "instance_roleplay"
  | "job_matchmaking"
  | "ai_auto_apply"
  | "marketplace_access"
  | "social_branding"
  | "community"
  | "finance_payments";

type FeatureCategory = "Learning" | "Practice" | "Growth" | "Community" | "Monetization";

type FeatureState = {
  key: FeatureKey;
  name: string;
  description: string;
  category: FeatureCategory;
  enabled: boolean;
  locked: boolean;
  source?: string;
};

type ApiFeature = {
  key?: string;
  feature_key?: string;
  featureKey?: string;
  name?: string;
  description?: string;
  enabled?: boolean;
  is_enabled?: boolean;
  active?: boolean;
  locked?: boolean;
  is_locked?: boolean;
  source?: string;
  category?: string;
};

type InstancePayload = {
  name?: string;
  branding?: Partial<SettingsForm>;
  settings?: Partial<SettingsForm>;
} & Partial<SettingsForm>;

type InstanceResponse = {
  context?: {
    instance?: InstancePayload;
    features?: ApiFeature[] | Record<string, ApiFeature | boolean>;
  };
  instance?: InstancePayload;
  features?: ApiFeature[] | Record<string, ApiFeature | boolean>;
};

const DEFAULT_FORM: SettingsForm = {
  name: "GrowQR Instance",
  logo_url: "",
  favicon_url: "",
  primary_color: "#f97316",
  secondary_color: "#0f172a",
  support_email: "",
  support_contact_name: "",
  support_phone: "",
  email_sender_name: "",
  default_language: "en",
  timezone: "Asia/Kolkata",
  legal_terms_url: "",
  legal_privacy_url: "",
  notifications_enabled: true,
  auto_refresh_enabled: true,
  session_timeout_minutes: 30,
};

const FEATURE_GROUPS: Array<{ category: FeatureCategory; keys: FeatureKey[] }> = [
  { category: "Learning", keys: ["platform_courses", "instance_courses", "platform_assessments", "instance_assessments"] },
  { category: "Practice", keys: ["platform_roleplay", "instance_roleplay"] },
  { category: "Growth", keys: ["job_matchmaking", "ai_auto_apply", "marketplace_access"] },
  { category: "Community", keys: ["social_branding", "community"] },
  { category: "Monetization", keys: ["finance_payments"] },
];

const FEATURE_META: Record<FeatureKey, { name: string; description: string; category: FeatureCategory }> = {
  platform_courses: {
    name: "Platform Courses",
    description: "Access shared course catalog curated by GrowQR.",
    category: "Learning",
  },
  instance_courses: {
    name: "Instance Courses",
    description: "Create and manage your own white-label courses.",
    category: "Learning",
  },
  platform_assessments: {
    name: "Platform Assessments",
    description: "Use prebuilt assessments from the central library.",
    category: "Learning",
  },
  instance_assessments: {
    name: "Instance Assessments",
    description: "Create custom assessments for your learners.",
    category: "Learning",
  },
  platform_roleplay: {
    name: "Platform Roleplay",
    description: "Enable guided roleplay scenarios from the platform.",
    category: "Practice",
  },
  instance_roleplay: {
    name: "Instance Roleplay",
    description: "Publish roleplay modules for your instance.",
    category: "Practice",
  },
  job_matchmaking: {
    name: "Job Matchmaking",
    description: "Match users with relevant jobs based on skills.",
    category: "Growth",
  },
  ai_auto_apply: {
    name: "AI Auto Apply",
    description: "Automate job applications with AI assistance.",
    category: "Growth",
  },
  marketplace_access: {
    name: "Marketplace Access",
    description: "Enable marketplace integrations and partner tools.",
    category: "Growth",
  },
  social_branding: {
    name: "Social Branding",
    description: "Customize social identity and brand visibility.",
    category: "Community",
  },
  community: {
    name: "Community",
    description: "Enable social feeds and community discussions.",
    category: "Community",
  },
  finance_payments: {
    name: "Finance Payments",
    description: "Turn on subscriptions, payouts, and payment flows.",
    category: "Monetization",
  },
};

const ALL_FEATURE_KEYS: FeatureKey[] = [
  "platform_courses",
  "instance_courses",
  "platform_assessments",
  "instance_assessments",
  "platform_roleplay",
  "instance_roleplay",
  "job_matchmaking",
  "ai_auto_apply",
  "marketplace_access",
  "social_branding",
  "community",
  "finance_payments",
];

const toFeatureKey = (value: unknown): FeatureKey | null => {
  const key = String(value || "").trim() as FeatureKey;
  return ALL_FEATURE_KEYS.includes(key) ? key : null;
};

const toBool = (value: unknown, fallback = false): boolean => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.toLowerCase() === "true";
  return fallback;
};

const ensureHex = (value: string, fallback: string): string => {
  const cleaned = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned;
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return `#${cleaned}`;
  return fallback;
};

const buildDefaultFeatures = (): FeatureState[] =>
  ALL_FEATURE_KEYS.map((key) => ({
    key,
    name: FEATURE_META[key].name,
    description: FEATURE_META[key].description,
    category: FEATURE_META[key].category,
    enabled: false,
    locked: false,
    source: undefined,
  }));

const normalizeFeatures = (
  input: ApiFeature[] | Record<string, ApiFeature | boolean> | undefined
): FeatureState[] => {
  const mapped = new Map<FeatureKey, FeatureState>();
  for (const base of buildDefaultFeatures()) mapped.set(base.key, base);

  if (Array.isArray(input)) {
    for (const raw of input) {
      const key = toFeatureKey(raw.key ?? raw.feature_key ?? raw.featureKey);
      if (!key) continue;
      const current = mapped.get(key)!;
      mapped.set(key, {
        ...current,
        name: raw.name || current.name,
        description: raw.description || current.description,
        enabled: toBool(raw.enabled ?? raw.is_enabled ?? raw.active, current.enabled),
        locked: toBool(raw.locked ?? raw.is_locked, current.locked),
        source: raw.source || current.source,
      });
    }
  } else if (input && typeof input === "object") {
    for (const [rawKey, rawValue] of Object.entries(input)) {
      const key = toFeatureKey(rawKey);
      if (!key) continue;
      const current = mapped.get(key)!;
      if (typeof rawValue === "boolean") {
        mapped.set(key, { ...current, enabled: rawValue });
      } else {
        mapped.set(key, {
          ...current,
          name: rawValue.name || current.name,
          description: rawValue.description || current.description,
          enabled: toBool(rawValue.enabled ?? rawValue.is_enabled ?? rawValue.active, current.enabled),
          locked: toBool(rawValue.locked ?? rawValue.is_locked, current.locked),
          source: rawValue.source || current.source,
        });
      }
    }
  }

  return Array.from(mapped.values());
};

export default function SettingsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingKeys, setUpdatingKeys] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<SettingsForm>(DEFAULT_FORM);
  const [initialForm, setInitialForm] = useState<SettingsForm>(DEFAULT_FORM);
  const [features, setFeatures] = useState<FeatureState[]>(buildDefaultFeatures());

  const featureLookup = useMemo(() => {
    const lookup = new Map<FeatureKey, FeatureState>();
    for (const feature of features) lookup.set(feature.key, feature);
    return lookup;
  }, [features]);

  const instanceName = form.name?.trim() || "Instance";

  useEffect(() => {
    const loadInstance = async () => {
      setLoading(true);
      try {
        const response = await apiFetch<InstanceResponse>("/instance");
        const instance = response.context?.instance ?? response.instance ?? {};
        const branding = instance.branding ?? {};
        const settings = instance.settings ?? {};

        const nextForm: SettingsForm = {
          ...DEFAULT_FORM,
          name: instance.name ?? DEFAULT_FORM.name,
          logo_url: String(branding.logo_url ?? instance.logo_url ?? DEFAULT_FORM.logo_url),
          favicon_url: String(branding.favicon_url ?? instance.favicon_url ?? DEFAULT_FORM.favicon_url),
          primary_color: ensureHex(String(branding.primary_color ?? instance.primary_color ?? DEFAULT_FORM.primary_color), DEFAULT_FORM.primary_color),
          secondary_color: ensureHex(String(branding.secondary_color ?? instance.secondary_color ?? DEFAULT_FORM.secondary_color), DEFAULT_FORM.secondary_color),
          support_email: String(settings.support_email ?? instance.support_email ?? DEFAULT_FORM.support_email),
          support_contact_name: String(settings.support_contact_name ?? instance.support_contact_name ?? DEFAULT_FORM.support_contact_name),
          support_phone: String(settings.support_phone ?? instance.support_phone ?? DEFAULT_FORM.support_phone),
          email_sender_name: String(settings.email_sender_name ?? instance.email_sender_name ?? DEFAULT_FORM.email_sender_name),
          default_language: String(settings.default_language ?? instance.default_language ?? DEFAULT_FORM.default_language),
          timezone: String(settings.timezone ?? instance.timezone ?? DEFAULT_FORM.timezone),
          legal_terms_url: String(settings.legal_terms_url ?? instance.legal_terms_url ?? DEFAULT_FORM.legal_terms_url),
          legal_privacy_url: String(settings.legal_privacy_url ?? instance.legal_privacy_url ?? DEFAULT_FORM.legal_privacy_url),
          notifications_enabled: toBool(settings.notifications_enabled ?? instance.notifications_enabled, DEFAULT_FORM.notifications_enabled),
          auto_refresh_enabled: toBool(settings.auto_refresh_enabled ?? instance.auto_refresh_enabled, DEFAULT_FORM.auto_refresh_enabled),
          session_timeout_minutes: Number(settings.session_timeout_minutes ?? instance.session_timeout_minutes ?? DEFAULT_FORM.session_timeout_minutes),
        };

        setForm(nextForm);
        setInitialForm(nextForm);

        const featuresPayload = response.context?.features ?? response.features;
        setFeatures(normalizeFeatures(featuresPayload));
      } catch (error) {
        toast({
          title: "Failed to load settings",
          description: error instanceof Error ? error.message : "Unable to fetch instance settings.",
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    };

    loadInstance();
  }, [toast]);

  const updateForm = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleCancel = () => {
    setForm(initialForm);
    toast({
      title: "Changes discarded",
      description: "Form has been reset to the last saved values.",
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch("/instance", {
        method: "PUT",
        body: JSON.stringify(form),
      });

      setInitialForm(form);
      window.dispatchEvent(new Event("instance:updated"));
      toast({
        title: "Settings saved",
        description: "Instance settings were updated successfully.",
      });
    } catch (error) {
      toast({
        title: "Save failed",
        description: error instanceof Error ? error.message : "Unable to save instance settings.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFeatureToggle = async (featureKey: FeatureKey, nextEnabled: boolean) => {
    const current = featureLookup.get(featureKey);
    if (!current || current.locked || updatingKeys[featureKey]) return;

    setFeatures((prev) =>
      prev.map((feature) =>
        feature.key === featureKey ? { ...feature, enabled: nextEnabled } : feature
      )
    );
    setUpdatingKeys((prev) => ({ ...prev, [featureKey]: true }));

    try {
      await apiFetch(`/instance/features/${featureKey}`, {
        method: "PUT",
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      toast({
        title: "Feature updated",
        description: `${current.name} is now ${nextEnabled ? "enabled" : "disabled"}.`,
      });
    } catch (error) {
      setFeatures((prev) =>
        prev.map((feature) =>
          feature.key === featureKey ? { ...feature, enabled: current.enabled } : feature
        )
      );
      toast({
        title: "Feature update failed",
        description: error instanceof Error ? error.message : `Unable to update ${current.name}.`,
        variant: "destructive",
      });
    } finally {
      setUpdatingKeys((prev) => ({ ...prev, [featureKey]: false }));
    }
  };

  const withInstanceBrand = (text: string) => text.replace(/GrowQR/gi, instanceName);

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 animate-fade-in">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl lg:text-3xl font-bold text-foreground">Instance Settings</h1>
          <p className="text-muted-foreground mt-1">
            Manage your white-label branding, contact details, and admin defaults
          </p>
        </div>

        <Card className="shadow-soft border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-primary" />
              Branding
            </CardTitle>
            <CardDescription>Control instance branding identity and theme colors.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="name">Instance Name</Label>
              <Input
                id="name"
                value={form.name}
                onChange={(e) => updateForm("name", e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="logo_url">Logo URL</Label>
                <Input
                  id="logo_url"
                  placeholder="https://example.com/logo.png"
                  value={form.logo_url}
                  onChange={(e) => updateForm("logo_url", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="favicon_url">Favicon URL</Label>
                <Input
                  id="favicon_url"
                  placeholder="https://example.com/favicon.ico"
                  value={form.favicon_url}
                  onChange={(e) => updateForm("favicon_url", e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="primary_color">Primary Color</Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="primary_color_picker"
                    type="color"
                    value={ensureHex(form.primary_color, DEFAULT_FORM.primary_color)}
                    onChange={(e) => updateForm("primary_color", e.target.value)}
                    className="h-10 w-16 cursor-pointer p-1"
                  />
                  <Input
                    id="primary_color"
                    value={form.primary_color}
                    onChange={(e) => updateForm("primary_color", ensureHex(e.target.value, form.primary_color))}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="secondary_color">Secondary Color</Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="secondary_color_picker"
                    type="color"
                    value={ensureHex(form.secondary_color, DEFAULT_FORM.secondary_color)}
                    onChange={(e) => updateForm("secondary_color", e.target.value)}
                    className="h-10 w-16 cursor-pointer p-1"
                  />
                  <Input
                    id="secondary_color"
                    value={form.secondary_color}
                    onChange={(e) => updateForm("secondary_color", ensureHex(e.target.value, form.secondary_color))}
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-soft border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-primary" />
              Support and Admin Defaults
            </CardTitle>
            <CardDescription>Set support contacts and default admin behavior.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="email_sender_name">Email Sender Name</Label>
                <Input
                  id="email_sender_name"
                  value={form.email_sender_name}
                  onChange={(e) => updateForm("email_sender_name", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="support_email">Support Email</Label>
                <Input
                  id="support_email"
                  value={form.support_email}
                  onChange={(e) => updateForm("support_email", e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="support_contact_name">Support Contact Name</Label>
                <Input
                  id="support_contact_name"
                  value={form.support_contact_name}
                  onChange={(e) => updateForm("support_contact_name", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="support_phone">Support Phone</Label>
                <Input
                  id="support_phone"
                  value={form.support_phone}
                  onChange={(e) => updateForm("support_phone", e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="default_language">Default Language</Label>
                <Input
                  id="default_language"
                  value={form.default_language}
                  onChange={(e) => updateForm("default_language", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="timezone">Timezone</Label>
                <Input
                  id="timezone"
                  value={form.timezone}
                  onChange={(e) => updateForm("timezone", e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="session_timeout_minutes">Session Timeout (minutes)</Label>
                <Input
                  id="session_timeout_minutes"
                  type="number"
                  min={5}
                  value={form.session_timeout_minutes}
                  onChange={(e) =>
                    updateForm("session_timeout_minutes", Math.max(5, Number(e.target.value || 5)))
                  }
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="notifications_enabled">Enable Notifications</Label>
                  <p className="text-sm text-muted-foreground">
                    Show in-app notices for instance activity and admin events
                  </p>
                </div>
                <Switch
                  id="notifications_enabled"
                  checked={form.notifications_enabled}
                  onCheckedChange={(checked) => updateForm("notifications_enabled", checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="auto_refresh_enabled">Auto-refresh Data</Label>
                  <p className="text-sm text-muted-foreground">
                    Refresh dashboards and tables automatically for admins
                  </p>
                </div>
                <Switch
                  id="auto_refresh_enabled"
                  checked={form.auto_refresh_enabled}
                  onCheckedChange={(checked) => updateForm("auto_refresh_enabled", checked)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-soft border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              Feature Access
            </CardTitle>
            <CardDescription>Enable or disable instance features by category.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {FEATURE_GROUPS.map((group) => (
              <div key={group.category} className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.category}
                </h3>
                <div className="space-y-3">
                  {group.keys.map((key) => {
                    const feature = featureLookup.get(key);
                    if (!feature) return null;
                    const isUpdating = !!updatingKeys[key];
                    return (
                      <div
                        key={key}
                        className="flex items-start justify-between gap-4 rounded-lg border border-border px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-foreground">{feature.name}</p>
                            {feature.locked ? (
                              <Badge variant="secondary" className="gap-1">
                                <Lock className="h-3 w-3" />
                                Locked
                              </Badge>
                            ) : (
                              <Badge className="bg-primary/10 text-primary border border-primary/30 hover:bg-primary/10">
                                Available
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {withInstanceBrand(feature.description)}
                          </p>
                          {feature.source === "growqr_super_admin" && (
                            <p className="text-xs text-muted-foreground mt-1">Source: {instanceName} super admin</p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isUpdating && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                          <Switch
                            checked={feature.enabled}
                            disabled={feature.locked || isUpdating}
                            onCheckedChange={(checked) => handleFeatureToggle(feature.key, checked)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="shadow-soft border-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Legal Links
            </CardTitle>
            <CardDescription>Public links shown across the instance.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="legal_terms_url">Terms of Service URL</Label>
              <Input
                id="legal_terms_url"
                value={form.legal_terms_url}
                onChange={(e) => updateForm("legal_terms_url", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="legal_privacy_url">Privacy Policy URL</Label>
              <Input
                id="legal_privacy_url"
                value={form.legal_privacy_url}
                onChange={(e) => updateForm("legal_privacy_url", e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={handleCancel} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Changes
          </Button>
        </div>
      </div>
    </div>
  );
}
