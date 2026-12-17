# Kollab System Design & Specifications

This directory contains the hierarchical technical specifications of Project Kollab. It details the data schemas, DOM models, API endpoints, and WebSocket relays designed for developers and AI agents.

---

## 🗂️ Table of Contents

### 🖥️ [1. System Architecture Overview](01_system_overview.md)
*High-level architecture, technology stack details, database indexing strategy, and Gantt charts.*

### [37. AI Capabilities and maintenance release](37_ai_maintenance_release.md)
*Implemented endpoints, space policies, review and Change Set safeguards and outstanding work.*

### [36. Phased AI implementation plan](36_ai_implementation_plan.md)
*Proposed OpenAI pilot, Google Gemini and Anthropic milestones, feature backlog and release tests.*

### [35. AI reviews, knowledge discovery and multi-page maintenance](35_ai_and_page_maintenance.md)
*Proposed provider controls, cited answers, review findings, collections and reversible Change Sets.*

### [34. Editor fix and plugin audit follow-up](34_plugin_extensions.md)
*Edit-mode regression, reuse decisions, API changes and remaining compatibility work.*

### [33. Existing features for eight Confluence apps](33_confluence_plugin_audit.md)
*Committed features, local additions, browser observations and remaining compatibility checks.*

### [32. Workspace blocks and conversion contracts](32_workspace_blocks.md)
*Implementation status by requirement, data ownership, API contracts and verification limits.*

### [31. Confluence plugin replacement plan](31_confluence_plugin_requirements.md)
*Requirements, current behavior, migration gaps, vendor references and acceptance tests for nine apps.*

### [30. Page integrity and workspace behavior](30_page_integrity.md)
*Save transactions, recovery, assistant previews, activity, collaboration, navigation and settings.*

### 🧭 [28. Administration Settings Navigation](28_admin_settings_navigation.md)
*Route-backed server administration, replacement sidebar behavior, and local-user management APIs.*

### 🗄️ [23. Database Migrations](23_database_migrations.md)
*Append-only PostgreSQL migration ledger, checksums, and transactional application lifecycle.*

### 🔐 [24. OIDC Authentication](24_oidc_authentication.md)
*OIDC discovery, JWKS verification, issuer/audience binding, and local-development isolation.*

### 👤 [25. Local Identity](25_local_identity.md)
*Explicit local-account mode, bootstrap administration, password controls, and account suspension.*

### 🔐 [26. Confluence-Style Permissions](26_confluence_style_permissions.md)
*Space roles, page general/specific access, and inherited view restrictions.*

### 🧭 [26. Macro Roadmap](26_macro_roadmap.md)
*Living, prioritised catalog of formatting, engineering, typed-data, and enterprise-integration macros.*

### 🎨 [2. Editor Core & Canvas](02_editor_core.md)
*Tiptap headless editor integration, Yjs syncing updates, WebSocket relays, presence cursors, shadow DOM plugin architecture, and read-only states.*

### ⚙️ Systems & Administration
- [Responsive authoring](responsive_authoring.md) - Mobile navigation, editor controls, comments, and form layouts.
- [Container releases](container_releases.md) - GitHub/GHCR builds, image-only deployment, and the local build script.
- [15. Server Settings & Branding](15_server_settings_and_branding.md) - Site title, welcome messages, auth background imagery.
- [16. URL Slugs & Aliases](16_url_slugs.md) - Dynamic slug auto-generation, uniqueness constraints, and old-alias redirection routing.
- [17. Automated Testing Strategy](17_automated_testing.md) - Dual-execution backend E2E testing, testcontainers-go, and frontend component mocking.
- [18. Enterprise System & Scoped Backups with Azure](18_enterprise_backups_and_azure.md) - Proposed Azure backup architecture; current adapters are prototypes.
- [20. Jira & Confluence Live Integrations](20_jira_confluence_integrations.md) - Proposed integration architecture; current transport is placeholder-only.
- [21. Confluence Space Migration Engine](21_confluence_migration_engine.md) - Confluence ZIP export parser, XHTML to Tiptap AST transformer, media attachment migration.
- [22. Kubernetes & Azure Deployment Architecture](22_kubernetes_and_azure_deployment.md) - Future AKS/Azure reference; deployment manifests are not included.

### 🧩 [3. Macros & Plugins](03_macros_and_plugins.md)
*Native rich content macros (Callouts, Status Badges), advanced plugins (Polyglot blocks, Data tables), and external integrations (GitLab).*

### 🔍 [4. Hybrid Search & AI Providers](04_search_and_ai.md)
*Postgres pgvector similarity queries, Ollama embedding configurations, keyword fallback logic, and the Multi-Provider LLM adapter.*

- [AI assistant context and OpenAI configuration](ai_assistant.md) - OpenAI-first provider selection, configurable API gateways, authorized page references, and safe public URL ingestion.

### ⏳ [5. Data Lifecycle & Version Control](05_data_lifecycle.md)
*Version DB schemas, auto-snapshot rules, history restorations, soft deletes, cascading page deletions, and trash recovery.*

### 🔐 [6. Access & Permissions Model](06_access_and_permissions.md)
*Role-Based Access Control (RBAC), Attribute-Based Access Control (ABAC), go-permissions integration, and Confluence-style hierarchical inheritance.*

### 💾 [7. Import, Export & Media Preview](07_import_export_media.md)
*Word/PDF/HTML serialization, page hierarchy JSON trees, and isolated Media Preview Service architecture.*

### 💬 [8. Metadata, Social, & Collaboration](08_metadata_and_social.md)
*Document comments, nested threads, task AST parser synchronization, global tagging, and user avatars.*

### 🏠 [9. Customizable Workspace Homepage](09_custom_homepage.md)
*Dynamic, document-based user dashboard utilizing the Tiptap editor engine and the Workspace Directory Macro.*

### 🚀 [27. First-Start Experience](27_first_start_experience.md)
*Guided empty-state progression from the default recent-pages route to a team, project, and first document.*

### 🔔 [10. Watch Capabilities & Notifications](10_watch_and_notifications.md)
*Subscription data models, event routing pipelines, WebSocket real-time pushes, and email digest batching.*

### 🏢 [11. Enterprise Publishing, Templates, & Transclusion](11_enterprise_publishing_and_templates.md)
*Draft vs. Published state separation, the Page Blueprint engine, and dynamic content transclusion (Excerpts and Includes).*

### 🔗 [12. Page Routing and Custom Slugs](12_page_routing_and_slugs.md)
*Dual UUID/Slug URL resolution, title-based auto-generation, global uniqueness constraints, and user-defined nickname overrides.*

- [Production readiness updates](production_readiness.md)

- [Multiple API instances and bidirectional synchronization](multi_instance_sync.md)

- [Maintained Kollab handbook archive](kollab_handbook.md)

- [Portable team and project transfers](scoped_transfers.md): additive cross-server import into new spaces, identity mapping, archive validation, and transactional persistence.
- [Development startup and migration recovery](startup_recovery.md): known `0015` forward repair, startup readiness, and themed connection failures.
