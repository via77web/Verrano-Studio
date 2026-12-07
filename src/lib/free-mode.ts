/**
 * Free local mode (VERRANO_FREE_LOCAL=true): everything runs on this computer.
 * Paid and online services (fal.ai, the Claude AI Director and prompt enhancement) are switched off
 * even if keys are present, and credit/cost displays are hidden.
 */
export function freeLocalMode(): boolean {
  return process.env.VERRANO_FREE_LOCAL === "true";
}
