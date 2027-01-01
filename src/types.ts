import type { CategoryId } from "./categories.ts";

/** connectors/<id>/connector.json, as contributors write it (schema/connector.v1.json). */
export interface ConnectorFile {
  $schema?: string;
  name: string;
  description: string;
  category: CategoryId;
  url?: string;
  /** Instead of `url`: an address with `{inputs.<id>}` where a chosen option's value goes. */
  urlTemplate?: string;
  package?: string;
  inputs?: ConnectorInput[];
  headers?: Record<string, string>;
  args?: string[];
  env?: Record<string, string>;
  homepage?: string;
  support?: string;
}

export interface ConnectorInput {
  id: string;
  label: string;
  helpUrl?: string;
  /** Defaults to true, or to false with `options`. */
  secret?: boolean;
  /** The answers to choose from. Without it, the user types a value. */
  options?: InputOption[];
}

export interface InputOption {
  value: string;
  label: string;
}

/** An input in the published index: `secret` is always present (default applied). */
export interface IndexInput {
  id: string;
  label: string;
  helpUrl?: string;
  secret: boolean;
  options?: InputOption[];
}

/** connectors/<id>/tippi.json, written by maintainers only (schema/tippi.v1.json). */
export interface TippiFile {
  official?: boolean;
}

/** One entry in the published index.json. */
export interface IndexEntry {
  id: string;
  name: string;
  description: string;
  category: CategoryId;
  /** Absolute CDN URL of the logo; the file name carries a content hash. */
  logo: string;
  official: boolean;
  url?: string;
  /** Never beside `url`: apps from before it need a `url`, so they leave the entry out. */
  urlTemplate?: string;
  package?: string;
  inputs?: IndexInput[];
  headers?: Record<string, string>;
  args?: string[];
  env?: Record<string, string>;
  homepage?: string;
  support?: string;
}

/** The published registry/v1/index.json. */
export interface RegistryIndex {
  schemaVersion: 1;
  generatedAt: string;
  categories: { id: CategoryId; name: string }[];
  connectors: IndexEntry[];
}
