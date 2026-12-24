import summary from "./summary.json";

export type Cause = [string, ...(string | [string, string, string])[]] | null;
export type Run = { ok: boolean; cause: Cause; steps: [string, boolean][]; events: [string, string | number][]; handoff: boolean };
export type Job = { id: string; group: string; title: string };
export type Model = (typeof summary.models)[number];
export type Zone = "every" | "some" | "never";
export const { jobs, models } = summary;

const PLAIN: Record<string, string> = {
  transfer_to_human_agents: "Pass the customer to a person",
  request_human_agent_transfer: "Pass the customer to a person",
  initial_transfer_to_human_agent: "Pass the customer to a person",
  emergency_credit_bureau_incident_transfer: "Pass to the credit bureau team",
  submit_transaction: "Record a transaction",
  log_verification: "Record the identity check",
  submit_interest_discrepancy_report: "Report an interest error",
  update_transaction_rewards: "Correct the rewards on a purchase",
  log_credit_card_closure_reason: "Record why the card is closing",
  apply_credit_card_account_flag: "Flag the credit card account",
};

/** "order_debit_card" becomes "Order debit card". */
export const tool = (name: string) => PLAIN[name] ?? tidy(name.replace(/^get_/, "look_up_"));
export const tidy = (s: string) => {
  const words = s.replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Shows a recorded value the way a person would write it. */
export function value(field: string, v: string) {
  if (v === "nothing" || v === "None" || v === "") return "left blank";
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === "true" ? "yes" : "no";
  if (/amount|liability|fee|refund/.test(field) && /^-?[\d.]+$/.test(v))
    return `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: Number(v) % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
  if (/^[A-Z_]+$/.test(v) || /^[a-z]+(_[a-z]+)+$/.test(v)) return v.toLowerCase().replaceAll("_", " ");
  return v;
}

export function explain(run: Run): string {
  if (!run.cause) return "Got it right.";
  const [kind, name] = run.cause;
  const step = name ? tool(String(name)) : "";
  if (kind === "missed") return `Never did a required step: ${step}.`;
  if (kind === "extra") return `Did something it should not have: ${step}.`;
  if (kind === "stuck") return "Ran out of turns before finishing.";
  if (kind === "lost") return "The recording has no result, so the benchmark counts it as wrong.";
  if (kind === "wrong") {
    const [first] = run.cause.slice(2) as [string, string, string][];
    // Account and transaction codes mean nothing to a reader, so say what was mixed up instead.
    if (first && /(^|_)id$/.test(first[0]))
      return `${step}: ${value("", first[2]) === "left blank" ? "left out the" : "used the wrong"} ${first[0].replace(/_id$/, "").replaceAll("_", " ")}.`;
    if (first) return `${step}: ${tidy(first[0]).toLowerCase()} should be ${value(first[0], first[1])}, but was ${value(first[0], first[2])}.`;
  }
  return "Ended with the wrong account records.";
}

export const wins = (mark: string) => [...mark].filter((c) => c === "1").length;
export const zone = (mark: string): Zone => (wins(mark) === 4 ? "every" : wins(mark) ? "some" : "never");

/** Jobs in staircase order, from always right to never right. */
export const stairs = (m: Model) =>
  jobs.map((job, i) => ({ job, mark: m.marks[i] })).sort((a, b) => wins(b.mark) - wins(a.mark) || a.job.group.localeCompare(b.job.group));

/** Jobs that no model here ever got right. */
export const unsolved = jobs.filter((_, i) => models.every((m) => !wins(m.marks[i]))).length;

export function groups(m: Model) {
  const out = new Map<string, { job: Job; mark: string }[]>();
  for (const s of stairs(m)) out.set(s.job.group, [...(out.get(s.job.group) ?? []), s]);
  const score = (list: { mark: string }[]) =>
    list.filter((s) => zone(s.mark) === "every").length / list.length + list.reduce((t, s) => t + wins(s.mark), 0) / list.length / 1000;
  return [...out]
    .map(([name, list]) => ({ name, list, every: list.filter((s) => zone(s.mark) === "every").length }))
    .sort((a, b) => score(b.list) - score(a.list));
}
