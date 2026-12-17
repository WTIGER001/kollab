export const reviewModes = [
  {
    id: "reviewOnly",
    label: "Review only",
    help: "Flag issues and ask questions without drafting changes.",
  },
  {
    id: "fixes",
    label: "Review and propose fixes",
    help: "Correct text and draft missing examples, steps or sections.",
  },
  {
    id: "rewrite",
    label: "Comprehensive rewrite",
    help: "Reorganize related paragraphs, improve flow and fill gaps.",
  },
] as const;
export type ReviewMode = (typeof reviewModes)[number]["id"];
export const defaultReviewMode: ReviewMode = "fixes";
export function reviewModeName(mode?: ReviewMode) {
  return reviewModes.find((entry) => entry.id === mode)?.label;
}
