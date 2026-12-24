/** The shape of `schema/index.json`, the list of vocabularies. */

/** How far a project's terms can be relied on. */
export type Status = "stable" | "experimental" | "demo";

/** What each status in `schema/index.json` means. */
export const STATUS: Readonly<Record<Status, string>> = {
  stable: "released software uses these terms.",
  experimental: "the project is new or a trial, and may still add terms.",
  demo: "the terms were made for one example.",
};

/** A vocabulary that another site publishes: the index only links to it. */
export interface External {
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly namespace: string;
  readonly terms: number;
}

/** What `schema/index.json` says about one vocabulary. */
export interface IndexEntry {
  readonly status: Status;
  /** The path of the page, if it isn't the name of the Turtle file. */
  readonly page?: string;
  /** IRIs that are not terms, by their pattern, with what each one means. */
  readonly notes?: {
    readonly title: string;
    readonly items: Readonly<Record<string, string>>;
  };
  readonly external?: External;
}

/** `schema/index.json`. */
export interface SchemaIndex {
  readonly title: string;
  readonly description: string;
  /** By the name of the Turtle file, in the order of the index. */
  readonly vocabularies: Readonly<Record<string, IndexEntry>>;
}
