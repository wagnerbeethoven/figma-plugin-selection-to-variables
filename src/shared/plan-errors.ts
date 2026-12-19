import { t, type Locale } from "./i18n";

export type PlanErrorCode = "invalid_value" | "empty_name" | "duplicate_name" | "invalid_grid" | "root_conflict" | "type_conflict" | "alias_cycle";
export type PlanErrorDetail = { code: PlanErrorCode; params: Record<string, string | number> };

export class PlanError extends Error {
  constructor(public code: PlanErrorCode, public params: Record<string, string | number> = {}) {
    super(t(`plan_${code}`, "en", params));
    this.name = "PlanError";
  }
  detail(): PlanErrorDetail { return { code: this.code, params: this.params }; }
}

export function formatPlanError(error: unknown, locale: Locale): string {
  if (error instanceof PlanError) return t(`plan_${error.code}`, locale, error.params);
  if (error && typeof error === "object" && "code" in error && "params" in error) {
    const detail = error as PlanErrorDetail;
    if (["invalid_value", "empty_name", "duplicate_name", "invalid_grid", "root_conflict", "type_conflict", "alias_cycle"].includes(detail.code)) return t(`plan_${detail.code}`, locale, detail.params);
  }
  return error instanceof Error ? error.message : String(error);
}
