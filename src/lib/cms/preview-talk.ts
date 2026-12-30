/** What the homepage editor and the shop page inside it say to each other. */
export type ToPreview =
  /** The draft was saved: show it. */
  | { do: "refresh" }
  /** Mark a section, and bring it into view. */
  | { do: "show"; key: string | null };

export type FromPreview =
  | { did: "open" }
  | { did: "refresh" }
  /** Somebody clicked on a section … */
  | { did: "pick"; key: string }
  /** … or on the parts around them, which have their own pages. */
  | { did: "around"; part: "menu" | "footer" };
