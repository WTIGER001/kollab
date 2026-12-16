# Check your Confluence apps before moving a space

A page can arrive in Kollab while its diagram, form or report loses the behavior you rely on. Keep the original space and app data available until you have checked both the content and the work people do with it.

Copy the [tracking sheet](confluence_plugin_tracker.md) for each space and record what must work before anyone switches.

## Try the fictional studio first

1. Preview [first.zip](../examples/confluence-pilot/first.zip) in an empty test project. Expect two pages and 11 blocks. Five should be editable, one read-only and five blocked. The blocked items demonstrate how to spot a missing workflow.
2. After importing, download the summary JSON. Compare [changed.zip](../examples/confluence-pilot/changed.zip) against it. **Studio rules** should be reused and **Studio bookings** should get a review copy with progress at 65%. Only the new copy is eligible for rollback.
3. On a separate page, insert **Poll** and import [the fictional poll history](../examples/confluence-pilot/historical-poll.json) under **Import historical records**. Check for two East votes and one West vote. This uses Kollab's mapped format. The sample ZIP files contain no real app data.

## Prepare a small pilot

1. List the apps used in your space, their versions, and whether you use Confluence Cloud or Data Center. Ask an owner to name the tasks that must still work after the move.
2. Choose a typical example and a complicated example for each app you use. Include a restricted page, an item reused on another page and an example with attachments where applicable.
3. Save an approved test copy of the space with its attachments. Collect separate app exports where needed. Use fictional survey answers, form submissions and asset details. Keep passwords, tokens and personal responses out of test files.
4. Record what you expect to see, who may see it and what should happen when you edit it. Mark each task **must remain editable**, **must stay live**, **read-only is acceptable** or **can retire**.

## What to bring and what to try

| App | Bring to the pilot | Check before approving the move |
| --- | --- | --- |
| draw.io | Original drawing, preview and a version with links or layers | Edit a shape, save and reopen it. Check another page that reuses it. Hosted editing connects to an external site only where enabled. Use only approved test content. |
| Gliffy | Original file, rendered image and a linked drawing | Compare labels, shapes and links. Try editing a connector. An image alone is useful only for readers. |
| Multivote & Enterprise Survey | Question settings, a closed poll and fictional results | Verify vote limits, totals, question branches, anonymity and who may download results. |
| Table Filter, Charts & Spreadsheets | A filtered report, its source tables and a workbook with formulas | Change a source value and verify the chart, totals, filters and workbook calculations. |
| ScriptRunner | An administrator's list of jobs, scripts, triggers, owners and expected effects | Compare a safe rehearsal with the original outcome. Keep email, ticket creation and other external actions disabled. |
| AURA | A landing page with nested sections and screenshots | Check tabs, cards, links and expandable sections on a phone and desktop in both light and dark modes. |
| ConfiForms | Form layout, rules, sample records, files and approval steps | Submit a test request, edit it and review it as another user. Check that private fields stay private. |
| MultiExcerpt | Two named excerpts, pages that use them and a restricted example | Select the right passage, update its source and check what a reader without access sees. |
| Assets – Confluence Macro | Sample object keys, saved queries and expected results from Jira | Compare a fixed list and a changing list, details, related issues and access for two different readers. |

## Check for an existing feature first

Choose **Edit** and open **Insert macro or block**. Existing blocks should show editing controls immediately. In **Live data**, look for **Poll**, **Survey**, **Form and approvals**, **Live Table Report**, **Spreadsheet**, **Gliffy diagram** and **Jira Assets**. Close the menu and choose **Done** to check that the controls disappear without clicking in the page. These commands depend on the installed version.

For one set of fields per page, try **Page Properties** and **Properties Report**. For several independent requests on one page, try **Form and approvals**. For a passage already maintained elsewhere, try **Excerpt Include** and choose the exact passage. Test the task on a new page and then check the imported page separately. A successful new example can reveal that only the import needs work.

See the [eight-app comparison](../design/33_confluence_plugin_audit.md) for what was verified in each version.

## Try the current tools

- In a test workspace, open **Space Import → Confluence** at `/import/confluence`. Choose **Browse for .zip Archive**, then **Next: Destination Space**. Select a test destination and read the findings before starting an import. Stop if a known page, app or file is missing.
- Download the report. Check every **read-only** or **blocked** item. Some pages may contain only text and pieces of formatting. Keep the original file even when the report says the page was created.
- On a separate test page, choose **Edit** and type `/` to find **Tabs**, **Cards Grid**, **Table**, **Draw.io Diagram** or **Excerpt Area**. To reuse text, add **Excerpt Include** on a second page and choose the source page and passage. Compare newly created blocks with imported content.
- Check the result as an author and as a reader. For restricted material, also check with someone who should have no access. Record the outcome for every essential task.

Keep a list of anything that must be rebuilt or remain in Confluence. If an essential task fails, keep using the original workflow until the space owner approves a replacement. Use the [workspace block instructions](workspace_blocks.md) and [implementation status](../design/32_workspace_blocks.md) alongside the [original acceptance checks](../design/31_confluence_plugin_requirements.md).
