# Use workspace blocks

On a page you can edit, choose **Edit**, start an empty line, type `/` and search for the bold names below. Editing controls appear as soon as you choose **Edit** and disappear on **Done**. Save the page before inviting others. Use a restricted project and fictional examples for your first test. Page editors can manage responses, including existing ones. Check the editor list before collecting information.

## Run a vote or survey

1. Insert **Poll**. Set a title, a question and distinct choices. Set **Votes per person** to 1 for a single choice. Set **Votes per option** to limit places. Zero removes the corresponding limit.
2. For a questionnaire, use **Survey** and **Add question**. Choose the answer type and whether an answer is required. To branch, select an earlier question and enter its exact answer under **Equals**. Hidden answers are discarded. **Add rating matrix** adds two rows. Adjacent rating questions share a 1–5 scale.
3. Under **Voting and response permissions**, enter comma-separated Kollab account IDs to restrict participants or grant access to choice totals. Leave participants blank to allow all signed-in page readers. **Show choice totals to readers** makes those totals visible to all page readers. For a poll or survey, choose **Wait until closing** to delay totals for those readers and additional results readers. Managers still have access throughout.
4. Set a closing time in UTC or close the collection manually. Reopening still respects the deadline. Readers can edit their own identified response while the collection is open. Refresh after another person submits or changes a response.

**Omit names from responses** is permanent once configured. It removes the owner and time from the answer. A separate voting list limits repeat submissions. Voters cannot retrieve a nameless ballot to edit it. Administrators may still infer identity from timing, answers or small groups. Keep confidential elections on an approved platform.

## Collect requests and approve them

Insert **Form and approvals**. Add questions for a request, such as a title, start date and reason. For a single answer, set **Default answer** to prefill it. A person field accepts text. With **Allow multiple responses** on, add an optional **related** question so people can choose one of their other requests in this form. Clear a link before deleting its target. For a supporting document, use an HTTPS link with its own access controls. Check that the intended reviewers can open it.

- Enter reviewer IDs to allow people with page access to see requests and change status. Select **Hide from reviewers and choice totals** for private answers. The submitter and page editors can still see them.
- Under **Approval rules**, select a trigger, an optional exact answer and a new status. The first matching rule applies. **Submission** runs on save. **Pending for** checks the age of a pending request in hours. **Manual run** lets you preview changes. Expand **Review proposed changes** to check each request, revision and proposed status. If a request changed, refresh and preview again. Rules change local status only.
- Use **View** to switch between the table, status board, agenda and monthly calendar. Choose **Calendar by** for a date question to see the filtered requests. Missing dates count as unscheduled. Return to the table to edit or remove a request, review a decision or undo a status change. An edited request is assessed again. Use **Download visible responses** for a CSV of the filtered rows.
- Page editors can use **Export schema and records** to keep a JSON copy. On an empty block of the same kind, open **Import historical records**, select a mapped file and check the row count before choosing **Archive**. An archive stays closed. Only page editors can inspect its records. Convert vendor data to the Kollab format before using this option. Keep question history with the export. For a collection with several versions, expand **Question versions and response counts** to reconcile the imported totals. CSV includes the question version and response revision.

Answers are stored separately. Restoring a page revision does not undo votes. Removing the block hides the collection. Restoring the same block on the same page can reconnect it. Use a fresh slash command for an independent collection. Keep exports private.

## Filter tables and work with spreadsheets

1. Insert **Table** and put column names in the first row. Insert **Live Table Report** on the same page. Choose the table in edit mode.
2. Optionally select a second table. **Left join** starts with the first column of each table. Choose **Source key** and **Second key** to match different columns exactly. Unmatched left rows stay visible. Multiple matches repeat a row. If a key was deleted, choose a replacement. **Append** expects the same headings in the same order.
3. Choose a grouping column, measure, aggregation and chart. Use **min** or **max** for the smallest or largest number. Choose **equals** and pick a value to filter. Readers can filter and sort without changing anyone else's view. Try changing a source value. Check the chart and download the filtered data. Use **Chart** for a standalone dataset.
4. Insert **Spreadsheet** and choose **Create workbook**. Click a cell to see its formula. Try `=A1+B1`, `=SUM(A1:A5)` or `=AVERAGE(Sheet2!B1:B3)`. Try `=ROUND(ABS($A$1),2)` for a positive value rounded to two places or `=COUNTA(A1:A5)` to count filled cells. Under **Cell dropdown**, enter a cell address and comma-separated options. Clear the options to remove a list.
5. Import XLSX files up to 4 MiB and 10,000 cells. Use **Download XLSX** for supported formulas and literal lists or **Download values** for CSV. Keep the source workbook. Layout, macros, linked data and many formulas do not transfer. Check error cells and compare totals before relying on the result.

## Bring in drawings and reuse a passage

Use **Draw.io Diagram** for XML or **Gliffy diagram** for JSON up to 2 MiB. Choose a file, inspect the preview, acknowledge any warnings, then select **Use reviewed drawing**. Conversion approximates shapes and connectors. Groups become separate shapes. Hidden layers can become visible, so review the source before sharing it. Verify labels, links, groups and layers against the original. Page readers can expand **Original conversion warnings** when present and download drawing source stored in the block.

Use the local preview to zoom, switch drawing pages or layers and download a preview. If a drawing cannot be shown, download it and use an approved editor. Hosted editing is off by default. **Edit Diagram** opens diagrams.net only in an enabled space. If Kollab detects a conflict, download your copy and compare it to the latest drawing before importing a revision.

Put a drawing or formatted passage inside an **Excerpt Area**. Give it a distinct name. Renaming keeps existing includes connected. Pasting a copy on the same page gives it a distinct name such as “Policy (2)”. On another page in the same project, add **Excerpt Include**, open its settings and choose the source and excerpt. For a drawing, choose a page and layer and select **Use this view**. Use one drawing per excerpt. For a spreadsheet, insert the workbook in its own excerpt. In the include, choose a source sheet, enter a range such as `A1:B4` and choose **Use this range**. Readers need permission for the entire source page, including cells outside the range. The selection belongs to the include. Other readers can change their own view.

The include uses the latest approved source when available and otherwise uses the live page. To require the current approval, select **Show only while version … is approved** in the include settings. A later approval hides the passage until an editor reviews the source and selects the new version. **Follow future approvals** restores automatic updates. This option does not retain a copy of an older publication. The include refreshes on window focus and about every 30 seconds. Readers need access to the source. Nested includes and private collections stay on their original page. A shared link alone cannot grant access to the source.

## Build a landing page or display assets

Combine **Tabs**, **Cards Grid**, **Button link**, **Progress** and **Countdown**. Select the desired tab and choose **Copy link to tab** to send someone directly to it. They still need page access. Search the slash menu for **Team Calendar** or **Roadmap Planner** to insert events or milestones saved on this page. Enter countdown times in UTC. Check the page in read mode and on a narrow screen. Use native blocks for interactive content. Imported scripts and custom HTML require separate review.

For **Jira Assets**, choose a suggested **Approved view** or type its name and choose **Apply**. Never enter a token or a query in a page. Select a key to inspect allowed fields and follow references in the visible results. Select **Follow references across up to three pages** to load up to 75 objects together, starting on page one. **Show related Jira issues** appears only for enabled views. Use **Refresh** after a change and check the refresh time. **Download page** or **Download results** exports the visible set.

See the [Confluence import guide](confluence_import_guide.md) before migrating a space.
