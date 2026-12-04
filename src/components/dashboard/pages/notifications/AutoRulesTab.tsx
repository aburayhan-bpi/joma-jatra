"use client";

import InlineLoader from "@/components/shared/InlineLoader";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  useGetAutoNotificationRulesQuery,
  useUpdateAutoNotificationRulesMutation,
} from "@/redux/api/notifications/notificationsApi";
import { AutoNotificationEventKey } from "@/types/backend";
import { IAutoNotificationRule } from "@/types/global";
import { getApiErrorMessage } from "@/utils/formatMoney";
import { RefreshCw, Save, SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

/**
 * Admin-only editor for customizing automated event push notifications
 * (Deposit Submitted/Reviewed, Return Requested/Reviewed, Charges, Mission, Security).
 */
export default function AutoRulesTab() {
  const {
    data: res,
    isLoading,
    isError,
    refetch,
  } = useGetAutoNotificationRulesQuery();
  const [updateRules, { isLoading: isSaving }] =
    useUpdateAutoNotificationRulesMutation();

  const [editsByKey, setEditsByKey] = useState<
    Partial<Record<AutoNotificationEventKey, Partial<IAutoNotificationRule>>>
  >({});

  const rules = useMemo(() => {
    const serverRules = res?.data || [];
    return serverRules.map((rule) => ({
      ...rule,
      ...(editsByKey[rule.key] || {}),
    }));
  }, [res?.data, editsByKey]);

  const hasUnsavedChanges = Object.keys(editsByKey).length > 0;

  const updateRule = (
    key: AutoNotificationEventKey,
    patch: Partial<IAutoNotificationRule>,
  ) => {
    setEditsByKey((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || {}), ...patch },
    }));
  };

  const handleSave = async () => {
    if (rules.length === 0) return;
    try {
      await updateRules({ rules }).unwrap();
      setEditsByKey({});
      toast.success("Auto-notification rules saved");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update auto-rules"));
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 flex justify-center">
        <InlineLoader />
      </div>
    );
  }

  if (isError || (!res?.data && rules.length === 0)) {
    return (
      <div className="rounded-md border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 flex flex-wrap items-center justify-between gap-2">
        <span>Could not load auto-notification rules from the server.</span>
        <button
          type="button"
          onClick={() => refetch()}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-rose-300 bg-white text-rose-800 font-medium hover:bg-rose-100 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="min-w-0 rounded-md border border-border bg-card p-3.5 sm:p-5 space-y-5 shadow-[0_1px_2px_rgba(7,42,31,0.04)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-primary shrink-0" />
            <span>Automated Event Push Templates (Admin Control)</span>
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 break-words">
            Customize automatic background push alerts triggered by deposits,
            returns, charges, missions, and account security. Variables like{" "}
            <code className="px-1 rounded bg-muted">{"{name}"}</code>,{" "}
            <code className="px-1 rounded bg-muted">{"{amount}"}</code>,{" "}
            <code className="px-1 rounded bg-muted">{"{month}"}</code>,{" "}
            <code className="px-1 rounded bg-muted">{"{status}"}</code>,{" "}
            <code className="px-1 rounded bg-muted">{"{title}"}</code>,{" "}
            <code className="px-1 rounded bg-muted">{"{action}"}</code>{" "}
            auto-fill dynamically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={() => setEditsByKey({})}
              className="inline-flex items-center justify-center h-9 px-3 rounded border border-border bg-background text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer flex-1 sm:flex-initial"
            >
              Discard
            </button>
          )}
          <button
            type="button"
            disabled={isSaving || rules.length === 0}
            onClick={handleSave}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark disabled:opacity-50 transition-colors cursor-pointer flex-1 sm:flex-initial"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? "Saving..." : "Save Auto Rules"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {rules.map((rule) => (
          <div
            key={rule.key}
            className="min-w-0 rounded border border-border bg-background p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-foreground">
                  {rule.label}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {rule.description}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={rule.enabled}
                onClick={() =>
                  updateRule(rule.key, { enabled: !rule.enabled })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  rule.enabled
                    ? "border-primary bg-primary"
                    : "border-border bg-muted"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                    rule.enabled ? "translate-x-4" : "translate-x-0.5"
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                  Push Title Template
                </label>
                <Input
                  type="text"
                  value={rule.titleTemplate}
                  onChange={(e) =>
                    updateRule(rule.key, { titleTemplate: e.target.value })
                  }
                  maxLength={120}
                  className="h-8 text-xs bg-card"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                  Push Body Template
                </label>
                <Textarea
                  rows={2}
                  value={rule.bodyTemplate}
                  onChange={(e) =>
                    updateRule(rule.key, { bodyTemplate: e.target.value })
                  }
                  maxLength={320}
                  className="text-xs bg-card min-h-[60px]"
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
