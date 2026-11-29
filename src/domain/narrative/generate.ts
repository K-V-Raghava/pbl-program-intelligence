import type { FactSheet } from "../factsheet";
import { templateNarrative } from "./template";
import type { Narrative } from "./types";
import { validateNarrative, type ValidationResult } from "./validate";

/** Anything that can turn a fact sheet into a cited narrative (an LLM client, a mock, a test double). */
export interface NarrativeProvider {
  name: string;
  generate(sheet: FactSheet): Promise<Narrative>;
}

export interface GeneratedReport {
  narrative: Narrative;
  validation: ValidationResult;
  /** Set when an AI provider was tried and its output was not used. */
  fallback: { reason: string; rejected?: { narrative: Narrative; validation: ValidationResult } } | null;
}

/**
 * facts → provider → claim check → render.
 * With no provider (AI off) the deterministic template is used. With a provider, its output is
 * shown only if it passes the claim checker; otherwise the template is shown and the reason kept.
 */
export async function generateReport(sheet: FactSheet, provider?: NarrativeProvider | null): Promise<GeneratedReport> {
  const fallbackTo = (reason: string, rejected?: { narrative: Narrative; validation: ValidationResult }): GeneratedReport => {
    const narrative = templateNarrative(sheet);
    return { narrative, validation: validateNarrative(narrative, sheet), fallback: { reason, rejected } };
  };

  if (!provider) {
    const narrative = templateNarrative(sheet);
    return { narrative, validation: validateNarrative(narrative, sheet), fallback: null };
  }
  try {
    const narrative = await provider.generate(sheet);
    const validation = validateNarrative(narrative, sheet);
    if (validation.ok) return { narrative, validation, fallback: null };
    const errors = validation.issues.filter((i) => i.severity === "error");
    return fallbackTo(`${provider.name} output failed the claim check (${errors.length} error${errors.length === 1 ? "" : "s"}); showing the template instead.`, {
      narrative,
      validation,
    });
  } catch (err) {
    return fallbackTo(`${provider.name} could not be reached (${(err as Error).message}); showing the template instead.`);
  }
}
