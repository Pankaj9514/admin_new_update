"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiFetch, getApiBase } from "@/lib/api";
import { Globe, History, Loader2, Lock, Palette, RefreshCw, Settings2, ShieldCheck, Sparkles } from "lucide-react";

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
    domain?: DomainResponse;
    features?: ApiFeature[] | Record<string, ApiFeature | boolean>;
  };
  instance?: InstancePayload;
  domain?: DomainResponse;
  features?: ApiFeature[] | Record<string, ApiFeature | boolean>;
};

type DomainStatus = "submitted" | "in_review" | "provisioning" | "active" | "rejected";

type DomainRequest = {
  id: number;
  domain: string;
  status: DomainStatus;
  admin_note?: string | null;
  ops_note?: string | null;
  submitted_at?: string | null;
  resolved_at?: string | null;
  updated_at?: string | null;
};

type DomainResponse = {
  default_domain: string;
  active_domain: string;
  request?: DomainRequest | null;
};

type FeatureAuditEntry = {
  id: number;
  feature_key: string;
  old_enabled: boolean;
  new_enabled: boolean;
  changed_by_user_id?: number | null;
  reason?: string | null;
  created_at?: string | null;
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

const DEFAULT_DOMAIN_RESPONSE: DomainResponse = {
  default_domain: "instance.growqr.com",
  active_domain: "instance.growqr.com",
  request: null,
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

const formatDateTime = (value?: string | null): string => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function SettingsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [updatingKeys, setUpdatingKeys] = useState<Record<string, boolean>>({});
  const [form, setForm] = useState<SettingsForm>(DEFAULT_FORM);
  const [initialForm, setInitialForm] = useState<SettingsForm>(DEFAULT_FORM);
  const [features, setFeatures] = useState<FeatureState[]>(buildDefaultFeatures());
  const [featureAudit, setFeatureAudit] = useState<FeatureAuditEntry[]>([]);
  const [domainData, setDomainData] = useState<DomainResponse>(DEFAULT_DOMAIN_RESPONSE);
  const [domainInput, setDomainInput] = useState("");
  const [domainNote, setDomainNote] = useState("");
  const [submittingDomain, setSubmittingDomain] = useState(false);
  const [refreshingDomain, setRefreshingDomain] = useState(false);

  const featureLookup = useMemo(() => {
    const lookup = new Map<FeatureKey, FeatureState>();
    for (const feature of features) lookup.set(feature.key, feature);
    return lookup;
  }, [features]);

  const instanceName = form.name?.trim() || "Instance";

  const loadFeatureAudit = async () => {
    try {
      const response = await apiFetch<{ items?: FeatureAuditEntry[] }>("/instance/features/audit?limit=20");
      setFeatureAudit(response.items || []);
    } catch {
      setFeatureAudit([]);
    }
  };

  useEffect(() => {
    const loadInstance = async () => {
      setLoading(true);
      try {
        const [response, explicitDomain, auditResponse] = await Promise.all([
          apiFetch<InstanceResponse>("/instance"),
          apiFetch<DomainResponse>("/instance/domain-request").catch(() => null),
          apiFetch<{ items?: FeatureAuditEntry[] }>("/instance/features/audit?limit=20").catch(() => null),
        ]);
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
        const domainPayload = explicitDomain ?? response.context?.domain ?? response.domain ?? DEFAULT_DOMAIN_RESPONSE;
        setDomainData(domainPayload);
        setDomainInput(domainPayload.request?.domain ?? "");
        setDomainNote(domainPayload.request?.admin_note ?? "");
        setFeatureAudit(auditResponse?.items || []);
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

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const isSupportedType =
      ["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!isSupportedType) {
      toast({
        title: "Unsupported logo format",
        description: "Upload PNG, JPG, JPEG, or WEBP.",
        variant: "destructive",
      });
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast({
        title: "Logo too large",
        description: "Logo file must be 2MB or smaller.",
        variant: "destructive",
      });
      return;
    }

    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("token");
      const apiBase = getApiBase();

      const response = await fetch(`${apiBase}/instance/logo`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail =
          typeof payload?.detail === "string"
            ? payload.detail
            : "Unable to upload logo right now.";
        throw new Error(detail);
      }

      const nextLogoUrl = String(
        payload?.logo_url ?? payload?.context?.instance?.branding?.logo_url ?? ""
      ).trim();
      if (!nextLogoUrl) {
        throw new Error("Logo uploaded but no URL was returned.");
      }

      setForm((prev) => ({ ...prev, logo_url: nextLogoUrl }));
      setInitialForm((prev) => ({ ...prev, logo_url: nextLogoUrl }));
      window.dispatchEvent(new Event("instance:updated"));
      toast({
        title: "Logo uploaded",
        description: "Instance logo updated successfully.",
      });
    } catch (error) {
      toast({
        title: "Logo upload failed",
        description: error instanceof Error ? error.message : "Unable to upload logo.",
        variant: "destructive",
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleLogoRemove = async () => {
    setUploadingLogo(true);
    try {
      await apiFetch("/instance", {
        method: "PUT",
        body: JSON.stringify({ logo_url: "" }),
      });
      setForm((prev) => ({ ...prev, logo_url: "" }));
      setInitialForm((prev) => ({ ...prev, logo_url: "" }));
      window.dispatchEvent(new Event("instance:updated"));
      toast({
        title: "Logo removed",
        description: "Instance logo reset to default.",
      });
    } catch (error) {
      toast({
        title: "Unable to remove logo",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setUploadingLogo(false);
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
      loadFeatureAudit();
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

  const domainRequest = domainData.request ?? null;

  const domainStatusMeta = useMemo(() => {
    const status = domainRequest?.status;
    if (status === "active") {
      return { label: "Active", className: "bg-emerald-100 text-emerald-700 border border-emerald-200" };
    }
    if (status === "rejected") {
      return { label: "Rejected", className: "bg-rose-100 text-rose-700 border border-rose-200" };
    }
    if (status === "provisioning") {
      return { label: "Provisioning", className: "bg-blue-100 text-blue-700 border border-blue-200" };
    }
    if (status === "in_review") {
      return { label: "In Review", className: "bg-amber-100 text-amber-700 border border-amber-200" };
    }
    return { label: "Submitted", className: "bg-orange-100 text-orange-700 border border-orange-200" };
  }, [domainRequest?.status]);

  const refreshDomainStatus = async () => {
    setRefreshingDomain(true);
    try {
      const latest = await apiFetch<DomainResponse>("/instance/domain-request");
      setDomainData(latest);
      setDomainInput(latest.request?.domain ?? domainInput);
      setDomainNote(latest.request?.admin_note ?? domainNote);
    } catch (error) {
      toast({
        title: "Unable to refresh domain status",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setRefreshingDomain(false);
    }
  };

  const submitDomainRequest = async () => {
    const requestedDomain = domainInput.trim();
    if (!requestedDomain) {
      toast({
        title: "Custom domain required",
        description: "Enter the domain you want GrowQR ops to provision.",
        variant: "destructive",
      });
      return;
    }

    setSubmittingDomain(true);
    try {
      const response = await apiFetch<DomainResponse & { success?: boolean }>("/instance/domain-request", {
        method: "POST",
        body: JSON.stringify({
          domain: requestedDomain,
          note: domainNote.trim() || undefined,
        }),
      });
      const latestDomain = {
        default_domain: response.default_domain,
        active_domain: response.active_domain,
        request: response.request ?? null,
      } satisfies DomainResponse;
      setDomainData(latestDomain);
      toast({
        title: "Domain request submitted",
        description: "GrowQR ops has been notified. Track provisioning status in this card.",
      });
    } catch (error) {
      toast({
        title: "Domain request failed",
        description: error instanceof Error ? error.message : "Unable to submit custom domain request.",
        variant: "destructive",
      });
    } finally {
      setSubmittingDomain(false);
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
                <Label>Upload Logo</Label>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="h-12 w-[176px] overflow-hidden rounded-md bg-white ring-1 ring-slate-200">
                    {form.logo_url ? (
                      <img
                        src={form.logo_url}
                        alt={`${instanceName} logo`}
                        className="h-12 w-full object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs font-semibold text-slate-500">
                        No custom logo
                      </div>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-70">
                      {uploadingLogo ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Uploading...
                        </>
                      ) : (
                        "Upload Logo"
                      )}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingLogo}
                        onChange={handleLogoUpload}
                      />
                    </label>
                    {form.logo_url && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleLogoRemove}
                        disabled={uploadingLogo}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Use PNG/JPG/WEBP up to 2MB.</p>
                </div>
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
              <Globe className="h-5 w-5 text-primary" />
              Domain Setup
            </CardTitle>
            <CardDescription>
              Submit your custom domain request. GrowQR ops will provision and activate it.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Current Active Domain</Label>
                <Input value={domainData.active_domain} readOnly />
              </div>
              <div className="space-y-2">
                <Label>Default GrowQR Domain</Label>
                <Input value={domainData.default_domain} readOnly />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="custom_domain">Requested Custom Domain</Label>
                <Input
                  id="custom_domain"
                  placeholder="careers.yourorg.com"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Provisioning Status</Label>
                <div className="h-10 flex items-center">
                  {domainRequest ? (
                    <Badge className={domainStatusMeta.className}>{domainStatusMeta.label}</Badge>
                  ) : (
                    <Badge variant="secondary">No request submitted</Badge>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="domain_note">Request Note (optional)</Label>
              <Textarea
                id="domain_note"
                placeholder="Any DNS context GrowQR ops should know..."
                value={domainNote}
                onChange={(e) => setDomainNote(e.target.value)}
                maxLength={1000}
              />
            </div>

            {domainRequest && (
              <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm space-y-1">
                <p>
                  <span className="font-semibold">Last submitted:</span> {formatDateTime(domainRequest.submitted_at)}
                </p>
                <p>
                  <span className="font-semibold">Last updated:</span> {formatDateTime(domainRequest.updated_at)}
                </p>
                {domainRequest.ops_note && (
                  <p>
                    <span className="font-semibold">Ops note:</span> {domainRequest.ops_note}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-3 justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={refreshDomainStatus}
                disabled={refreshingDomain || submittingDomain}
              >
                {refreshingDomain && <RefreshCw className="mr-2 h-4 w-4 animate-spin" />}
                Refresh Status
              </Button>
              <Button type="button" onClick={submitDomainRequest} disabled={submittingDomain || refreshingDomain}>
                {submittingDomain && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Submit Domain Request
              </Button>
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
              <History className="h-5 w-5 text-primary" />
              Feature Toggle Audit
            </CardTitle>
            <CardDescription>Latest enable/disable actions captured for compliance.</CardDescription>
          </CardHeader>
          <CardContent>
            {featureAudit.length === 0 ? (
              <p className="text-sm text-muted-foreground">No toggle changes recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {featureAudit.map((entry) => (
                  <div key={entry.id} className="rounded-lg border border-border px-3 py-2 text-sm">
                    <p className="font-medium text-foreground">
                      {entry.feature_key} {entry.old_enabled ? "ON" : "OFF"} → {entry.new_enabled ? "ON" : "OFF"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {entry.created_at ? new Date(entry.created_at).toLocaleString() : "Unknown time"}
                      {entry.changed_by_user_id ? ` • by user #${entry.changed_by_user_id}` : ""}
                    </p>
                    {entry.reason && <p className="text-xs text-muted-foreground mt-1">Reason: {entry.reason}</p>}
                  </div>
                ))}
              </div>
            )}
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
