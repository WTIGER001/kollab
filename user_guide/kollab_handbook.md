# Kollab handbook demonstration

The maintained handbook creates a **Kollab** team with three projects: **Features**, **Technical Implementation**, and **Training & Workshops**. Its 122 pages combine practical instructions, technical references, working macro examples, and guided exercises. A 22-slide PowerPoint with instructor notes is included as a page attachment.

## Import the demonstration team

1. Open **Server Settings → Backup & sync → Team & project transfer**.
2. Choose **`kollab-handbook-team.zip`**. The preview should show 122 pages, 3 projects, and 8 files.
3. Choose an unused team name and abbreviation and select an existing local owner.
4. Review the user mappings and access settings, then select **Create team & import**.
5. Open the new **Kollab** team. Start in **Features**, or open **Training & Workshops** to download the course materials.

The import adds a new team and preserves existing spaces and accounts. Continue using your current login; the team ZIP includes no account passwords. Each import creates a new copy, so it does not update an earlier imported team. Source permission exceptions are not retained, and pages inherit destination access. Review any task assignee text after importing.

If you see **unexpected ZIP entry**, check the filename. **`kollab-handbook.zip` is the separate full-server backup**; it belongs on **Upload & Restore Backup ZIP**, where it replaces destination application data, uploaded files, and accounts. Use that backup only on a fresh, disposable installation with compatible schema and local authentication. Its private `credentials.txt` applies only after full-server restore. See [Backups and restores](backups_and_restores.md).

## Try one macro at a time

Open **Kollab → Features → Macro Showcase**. Pick a group in the directory, or expand **Browse every example by title** at the bottom. Each of the 47 examples has its own page. Use **Back to Macro Showcase** to return to the directory.

For a guided tour, select **Next · Callout Panel →** near the top of the directory. At the bottom of each example, the **Next** button names the page that opens in the same tab. Your sidebar stays open as you move through the examples. Follow the arrows in directory order, even across categories. The last example, **AI Content**, has a **Back to Macro Showcase** button.

1. Start with **Tabs** and select **Reviewer → Second pass**. Copy the link beside the inner tabs. Reopen it and check that the same two tabs are selected.
2. Open **How to insert it** on the page. In **Edit**, type the suggested shortcut on an empty line and choose the named item. For blocks without a shortcut, copy the example to your practice page.
3. Try **Spreadsheet**. Change B2 from 6 to 8 and check that D4 changes from 16 to 20.
4. Follow **Related macros** to **Live Table Report** to see the schedule joined to a room list. Filter by Library to show 25 minutes of writing.
5. On **Gliffy diagram**, review both drawings. The second one has a group, a layer and a link. Check the warning, then cancel to preserve the example.
6. Try **Excerpt Area** and **Excerpt Include** together. Choose between arrival and departure instructions. Copy and rename a passage and check which text appears on the other page.

Changes on a shared page are visible to other readers. Use fictional answers in **Poll**, **Survey** and **Form and approvals**. Responses are stored separately from page history. On a newly imported example, select **Edit**, review the prefilled workshop questions and choose **Save collection settings** once. Try opening the poll results after closing, answering Yes in the survey and linking a second room request to your first one. View those requests by date and preview the Studio rule before applying it. **Jira Assets** requires a separately approved connection. See [workspace blocks](workspace_blocks.md) for voting, branching and review settings.

## Explore the demonstrations

- **AI & page maintenance** includes a practice review, a comparison and guides to [review sessions](ai_maintenance.md) and [AI Capabilities](ai_assistant.md).
- **Rich authoring demonstration:** callouts, status and date pills, tasks, tabs, expandable details, columns, tables, and exact-text blocks.
- **Knowledge directory:** page indexes, tags, and a populated properties report.
- **Reusable knowledge:** excerpts, excerpt includes, retained Markdown, templates, and snippets.
- **Collaboration laboratory:** sample comment thread, assigned task, review state, and a named baseline checkpoint.
- **Architecture walkthrough:** editable Mermaid diagrams alongside technical explanations.
- **Training materials:** downloadable PowerPoint, instructor guide, and a reusable course-cover image.

Enter **Edit** to change a block or inspect its settings. Read mode still allows navigation through tabs and expandable sections. Try light and dark themes while reading; the examples use the application's existing themed controls.

GitLab, Jira Assets and AI examples need approved connections or providers. Draw.io supports local preview. Optional hosted editing sends the drawing to diagrams.net. Office previews require the preview service. You can still download the original file.

## Keep it current

The source content lives in [examples/kollab-team](../examples/kollab-team/README.md). Update the maintained Markdown guides or design documents, update the curated demonstrations and slide source where needed, and rebuild the package. The generated page IDs remain stable while source keys remain unchanged.

Editing a restored demonstration does not update Git automatically. Copy intentional edits back into the source files before rebuilding. Workshop practice pages should be preserved separately before replacing an instance. Generated team/full-server ZIPs and passwords stay outside Git; editable source, the finished PowerPoint, and generated content stay in the repository.
