/**
 * A narrative is a list of sentences, each citing the facts it relies on.
 * "fact" sentences restate computed facts; "explanation" sentences interpret them
 * (recommendations, emphasis) and are shown as such in the UI.
 */
export interface NarrativeSentence {
  text: string;
  /** Fact IDs from the fact sheet, or linked evidence record IDs. */
  citations: string[];
  kind: "fact" | "explanation";
}

export interface NarrativeSection {
  heading: string;
  sentences: NarrativeSentence[];
}

export interface Narrative {
  provider: "template" | "llm";
  /** Model identifier when an LLM wrote it. */
  model?: string;
  sections: NarrativeSection[];
}
