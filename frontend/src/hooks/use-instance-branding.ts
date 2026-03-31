"use client";

import { useCallback, useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";

type InstanceBrandingResponse = {
  context?: {
    instance?: {
      name?: string;
      logo_url?: string;
      branding?: {
        logo_url?: string;
      };
    };
  };
  instance?: {
    name?: string;
    logo_url?: string;
    branding?: {
      logo_url?: string;
    };
  };
};

type InstanceBrandingState = {
  name: string;
  logoUrl: string;
};

const DEFAULT_INSTANCE_BRANDING: InstanceBrandingState = {
  name: "GrowQR",
  logoUrl: "",
};

export function useInstanceBranding() {
  const [branding, setBranding] = useState<InstanceBrandingState>(DEFAULT_INSTANCE_BRANDING);

  const refreshBranding = useCallback(async () => {
    try {
      const response = await apiFetch<InstanceBrandingResponse>("/instance");
      const instance = response.context?.instance ?? response.instance;
      if (!instance) return;

      const nextName = String(instance.name || "").trim() || DEFAULT_INSTANCE_BRANDING.name;
      const nextLogo = String(instance.branding?.logo_url ?? instance.logo_url ?? "").trim();

      setBranding({
        name: nextName,
        logoUrl: nextLogo,
      });
    } catch {
      // Keep fallback branding if instance endpoint cannot be reached.
    }
  }, []);

  useEffect(() => {
    refreshBranding();

    const onInstanceUpdated = () => {
      refreshBranding();
    };

    window.addEventListener("instance:updated", onInstanceUpdated);
    return () => {
      window.removeEventListener("instance:updated", onInstanceUpdated);
    };
  }, [refreshBranding]);

  return { branding, refreshBranding };
}
