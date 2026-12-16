# Confluence app pilot tracking sheet

Copy this page for one space. Start with the [pilot checklist](confluence_plugin_pilot.md). The [requirements plan](../design/31_confluence_plugin_requirements.md) contains the test for each ID.

| Space | Confluence edition and version | Test project | Space owner | Review date |
| --- | --- | --- | --- | --- |
| — | — | — | — | — |

1. Record each installed app version and assign an owner. Duplicate a row when two workflows depend on the same feature.
2. Set **Need** to essential, useful or unused. In **Evidence**, link to a permitted test result or record an unresolved blocker. Keep sensitive data in its source system.
3. Set **Decision** to accepted, rebuild, keep original, approved archive or retire. Record approver and date for exceptions. Every essential task needs an accepted replacement or an explicit decision to keep using its original system.

The baseline describes the initial Kollab review. Compare it with [current implementation status](../design/32_workspace_blocks.md). Observed means a limited check passed. It does not replace your own test. All local decisions start open.

## [Shared migration checks](../design/31_confluence_plugin_requirements.md#first-release-criteria)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| M1 | Discover each app instance and its dependencies | Partial | — | — | — | Open |
| M2 | Preserve source before transforming it | Missing | — | — | — | Open |
| M3 | Measure conversion by instance | Missing | — | — | — | Open |
| M4 | Preserve identity, links and privileges | Partial | — | — | — | Open |
| M5 | Rehearse replay, cutover and rollback | Partial | — | — | — | Open |

## [draw.io](../design/31_confluence_plugin_requirements.md#drawio)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | Create, edit, save and reopen diagrams | Unverified | — | — | — | Open |
| D2 | View diagrams when the editor is unavailable | Partial | — | — | — | Open |
| D3 | Reuse one drawing with page and layer selections | Missing | — | — | — | Open |
| D4 | Import and restore editable originals | Missing | — | — | — | Open |
| D5 | Handle concurrent edits | Missing | — | — | — | Open |
| D6 | Enforce deployment policy | Partial | — | — | — | Open |

## [Gliffy](../design/31_confluence_plugin_requirements.md#gliffy)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| G1 | Recover source, preview and history | Missing | — | — | — | Open |
| G2 | Maintain editable shapes and structure | Missing | — | — | — | Open |
| G3 | Preserve navigation and reuse | Missing | — | — | — | Open |
| G4 | Make conversion loss explicit | Partial | — | — | — | Open |

## [Multivote & Enterprise Survey](../design/31_confluence_plugin_requirements.md#multivote)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| V1 | Run a quick single or multiple-choice poll | Missing | — | — | — | Open |
| V2 | Build branching questionnaires | Missing | — | — | — | Open |
| V3 | Separate anonymous and identified collection | Missing | — | — | — | Open |
| V4 | Manage results and voting rights | Missing | — | — | — | Open |
| V5 | Preserve historical evidence | Missing | — | — | — | Open |

## [Table Filter, Charts & Spreadsheets](../design/31_confluence_plugin_requirements.md#tables)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| T1 | Filter and sort tables interactively | Partial | — | — | — | Open |
| T2 | Create charts from saved values | Observed | — | — | — | Open |
| T3 | Bind live charts to tables and filters | Missing | — | — | — | Open |
| T4 | Pivot, merge and transform multiple tables | Missing | — | — | — | Open |
| T5 | Edit spreadsheets | Missing | — | — | — | Open |
| T6 | Preserve live dependencies on import | Missing | — | — | — | Open |

## [ScriptRunner](../design/31_confluence_plugin_requirements.md#scriptrunner)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| S1 | Bulk administration and one-off maintenance | Partial | — | — | — | Open |
| S2 | Scheduled jobs and event listeners | Missing | — | — | — | Open |
| S3 | Custom macros and interface extensions | Missing | — | — | — | Open |
| S4 | Custom endpoints and integrations | Missing | — | — | — | Open |
| S5 | Retire or replace each legacy script | Missing | — | — | — | Open |

## [AURA](../design/31_confluence_plugin_requirements.md#aura)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Switch between tabbed sections | Observed | — | — | — | Open |
| A2 | Present panels, expandable sections and dividers | Partial | — | — | — | Open |
| A3 | Build landing pages with cards, buttons, heroes and backgrounds | Partial | — | — | — | Open |
| A4 | Display statuses, progress and countdowns | Partial | — | — | — | Open |
| A5 | Handle advanced content | Missing | — | — | — | Open |
| A6 | Convert designs and reusable templates | Missing | — | — | — | Open |

## [ConfiForms](../design/31_confluence_plugin_requirements.md#confiforms)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Design forms and conditional rules | Missing | — | — | — | Open |
| F2 | Submit and manage independent records | Missing | — | — | — | Open |
| F3 | Apply form, record and field permissions | Missing | — | — | — | Open |
| F4 | Offer multiple views of the same records | Partial | — | — | — | Open |
| F5 | Automate approvals and downstream actions | Missing | — | — | — | Open |
| F6 | Migrate data and integration contracts | Missing | — | — | — | Open |

## [MultiExcerpt](../design/31_confluence_plugin_requirements.md#multiexcerpt)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| E1 | Select multiple excerpts from a source page | Observed | — | — | — | Open |
| E2 | Embed rich content in block and inline modes | Partial | — | — | — | Open |
| E3 | Update all permitted consumers | Partial | — | — | — | Open |
| E4 | Reuse content across pages and spaces safely | Partial | — | — | — | Open |
| E5 | Migrate excerpt names and include relationships | Missing | — | — | — | Open |

## [Assets – Confluence Macro](../design/31_confluence_plugin_requirements.md#assets)

App version or export date ________

| ID | Task | Baseline | Need | Owner | Evidence | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| J1 | Establish read-only, space-scoped connectivity | Missing | — | — | — | Open |
| J2 | Query objects or select fixed keys | Missing | — | — | — | Open |
| J3 | Show object details, lists and CSV | Missing | — | — | — | Open |
| J4 | Explore dependencies and related issues | Missing | — | — | — | Open |
| J5 | Migrate saved views with freshness controls | Missing | — | — | — | Open |

## Space decision

| Essential tasks still open | Workflows staying in Confluence | Rollback owner | Approver and date | Move this space? |
| --- | --- | --- | --- | --- |
| To review | To review | — | — | Pending |
