/** Shared types used across stages and connectors. */
export const CONNECTOR_NAMES = ["web", "arxiv", "github", "producthunt", "x"] as const;
export type ConnectorName = (typeof CONNECTOR_NAMES)[number];

export type Log = (message: string) => void;

export interface Theme {
  title: string;
  reason: string;
  sourceType: "idea" | "metric" | "feedback";
  sourceRef: string;
}

/** One researched item. Every item must carry a source URL. */
export interface Item {
  title: string;
  summary: string;
  impact?: string;
  url: string;
  kind?: "big_story" | "quick_update";
  extra?: Record<string, string>;
}

/** Thrown by connectors when they cannot run (no credentials, no access). */
export class UnavailableError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "UnavailableError";
  }
}

export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
