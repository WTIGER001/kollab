# Import a Confluence space

Choose a restricted test project where you can create pages. Kollab uses the destination's permissions. It does not copy Confluence restrictions. Keep restricted material within its approved environment. For a rehearsal, use fictional pages and records.

## Check the archive

1. Go to **Space Import → Confluence** at `/import/confluence`. Select **Browse for .zip Archive**. Use a ZIP up to 50 MiB with HTML or XHTML pages, or an XML export with current pages and matching page bodies in `entities.xml`. Rendered HTML may hide app data.
2. Choose **Next → Destination Space** and select a team and project. Open the conversion review. Check the page count, hierarchy, attachments and link warnings against your inventory.
3. Filter by **editable**, **read-only** and **blocked**. Editable means the block can be worked on in Kollab. Read-only means some behavior needs rebuilding. Blocked items leave a labeled placeholder. A missing app in this list may mean its data was absent from the export.
4. Choose **Download report**. Choose **Download review checklist** to assign owners, record replacement decisions and link approval evidence for each occurrence. Store it separately. Check every essential task before starting the migration. Do not run an import if essential source data is missing or the project is too widely shared.

## Import and compare

Choose **Start Confluence Migration**. Check **Pages Created**, warnings and the individual conversion results. Open sample pages as a reader and an editor. Check every attachment, internal link, excerpt and report. Ambiguous filenames and oversized files need manual review. Imported code and automation stay inactive.

Save the **summary** using **Download report**. PostgreSQL imports also offer **Download original archive** for the importer while they retain destination access. Store both downloads securely. A page can contain the full drawing source.

- Retrying an identical ZIP in the same project skips existing pages. Resolve warnings before retrying.
- For a changed ZIP, choose the earlier summary JSON under **Compare a previous import** for the same space and destination. Review the planned changes. Unchanged pages can be reused. Changed pages become new copies for review. Missing pages are left in place. Without the earlier report the new ZIP is a separate import.
- Before leaving the summary, **Review pilot rollback** checks whether newly created pages can move to Trash. Verify the count before confirming. Rollback refuses changes such as new comments, responses, collaborative edits and pages reused by later batches. If a check fails, inspect the project. Reused pages and the saved source ZIP stay in place.

See [workspace blocks](workspace_blocks.md) for rebuilding polls, forms, reports and drawings. Keep the original services available until the space owner has verified the replacement.
