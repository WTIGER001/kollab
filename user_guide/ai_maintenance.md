# Review and maintain pages together

Use the sparkle icon **AI & page maintenance** in the top navigation. Opening it from a page starts with that page selected. You can also open `/maintenance`. Save your page first.

For key setup, provider testing and individual switches, see [AI Capabilities](ai_assistant.md). The new AI tools start off. **Find & replace** and **Change Sets** work without a model.

## Select pages and save a collection

1. Search by keyword, choose a project or start with recent pages. Expand **Filter listed pages** to narrow the list by tag or last update date. Select the pages you want. Check **Selected pages** before starting, especially after changing filters.
2. Expand **Save a collection** and enter a name. By default this saves the selected page IDs. Select **Re-run this search or project filter** to use the current matching list each time instead. Keyword searches show a limited result set, so check the list for missing pages.
3. The collection includes your review mode, reviewer profile and instructions. Older collections start in **Review and propose fixes**. It is private to your account. Removing a collection leaves its pages intact.

## Review one or more pages

Choose **Review**, then pick a mode above **Reviewer**.

| Review mode | What to expect |
| --- | --- |
| **Review only** | Get findings, questions and optional comment drafts. The review offers no edits to apply. |
| **Review and propose fixes** (default) | Compare targeted corrections and new content such as worked examples, missing steps or a short section. |
| **Comprehensive rewrite** | Rework the flow and wording of related paragraphs together. Compare each proposed section, including any new content. |

For a training page, try “Make this useful to a first-time reader. Correct unclear instructions and add a short worked example under the Example heading.” The reviewer may ask for missing facts rather than inventing details.

Select a reviewer, then check the full page, changes since its last approval or a single page against a checkpoint. To compare several pages against a policy, add the policy page and choose it as the approved reference. The reference is excluded from edits. Make sure the reference is suitable for everyone who can see the target pages.

For example, try “Update installation requirements to Java 21. Preserve historical notes and flag unverified image names.” A review sends one request per target, up to ten targets at a time. Use **Stop** to interrupt the run. A provider may charge for work already started.

### Follow a review

When you start, the page list and form give way to full-width results. The progress bar counts pages that have returned a result or an error. The timer shows elapsed time. The current page is marked **Reviewing** and later pages are **Queued**. If you stop, finished pages stay available and remaining pages show **Unfinished**. A failed page shows the reason beside its name.

Expand a page by clicking its title or pressing Enter on its row. When the run finishes, the first page with findings opens. Compare the original passage with the proposed text under each finding. On narrow screens the two versions stack vertically. **Back to setup** restores your page selection and instructions. Unsaved edits and checkmarks are discarded when you leave results.

A finding can include **Proposed text** and **New content** together. The first changes the original passage. The second follows the indicated block. You can select either or both. **Rewritten section** can combine or rearrange adjacent plain paragraphs. Links, formatting and embedded blocks limit which paragraphs can be grouped.

Choose **Preview formatting** for an addition or rewritten section. Each nonempty line becomes a paragraph. Start a heading with `## ` or a subheading with `### `. Edit the draft before ticking its checkbox. No page changes until you choose **Apply selected**.

Use **Filter findings** to focus on a severity. **Select visible edits** selects only the filtered proposals. If an earlier selection becomes hidden, show all severities or clear the selection before applying anything.

Check the severity, passage and explanation. Dismissal is temporary. For reviews without a separate reference you can draft a page comment and edit it before posting. Check all claims yourself. The model cannot approve a page.

## Replace text without AI

Choose **Find & replace**. Enter the original and replacement text. Choose **Whole words**, **Ignore case** or **Regular expression** as needed. Replacement text is literal. A change cannot remove an entire text passage.

Both workflows work on supported text passages. Text split by formatting may need separate changes. Links, inline comment marks, code, task items, URLs and special blocks are skipped. A clean result only covers the passages inspected.

## Check, apply and undo

- Preview the changes and compare the two columns. Tick each edit you want or choose **Select all edits**. Editing a proposal clears its tick. Check the revised text and select it again.
- Choose **Apply selected**. Each page saves separately. Close any other sessions on a busy page, wait about 15 seconds and retry. If the page changed, create a new preview.
- Applied edits go to live pages. Never-approved pages can be visible to shared readers immediately. Existing [approved copies](content_reviews.md) stay in use until the next approval.
- **Change Sets** shows up to 100 recent page previews. Reopen an unapplied preview or choose **Preview revert** for a completed set. Review and select the inverse edits before applying. When changes altered the block structure, **Restore this page** reverses the entire set on that page, including any corrections you applied with it. It requires the page to match the saved result. If later edits prevent a revert, compare [History](version_history.md) and resolve it manually. Stopping a batch leaves completed pages in place.

## Ask a question

Choose **Ask Kollab**. Select up to 20 pages, choose a project, or leave the selection empty to search the workspace by keyword. Choose a task and enter your question. Open each cited source to check the answer. The assistant samples passages and can miss relevant material. Readers get approved text where available. Editors can ask about live revisions.

## Draft in the editor

In edit mode, type `/ai-` and choose a command. Add details to the prompt and choose **Generate suggestion**. Check the draft and choose **Insert** or **Discard**. These commands create ordinary editable content. Re-run them when sources change.

| Commands | Result |
| --- | --- |
| `/ai-tasks`, `/ai-table`, `/ai-comparison`, `/ai-diagram` | An unassigned checklist, table or linear Mermaid flowchart |
| `/ai-minutes`, `/ai-decisions`, `/ai-risks`, `/ai-report` | Notes and reports based on supplied material |
| `/ai-summary`, `/ai-question`, `/ai-review`, `/ai-glossary`, `/ai-faq` | Explanations and review notes |
| `/ai-transform`, `/ai-changelog`, `/ai-insights` | Restructured notes, release notes from supplied changes or observations about supplied data |

In [Comments](comments.md), use **Summarize comments** on the visible discussion. Open a thread with an empty reply box to **Draft reply**. **Use in reply** fills the box. Check the text before sending.
