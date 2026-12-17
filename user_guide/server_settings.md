# User Guide: Server Settings, Branding & Security Classification Banner

This guide explains how system administrators can configure global server settings, custom branding, and the **Security Classification Top Banner** in Kollab.

---

## Accessing Server Settings

1. Sign in with an account that has `system.admin` access.
2. Open the user menu and select **Server Settings**.

Kollab replaces the usual workspace sidebar with the **Server settings** sidebar while you are in administration. Use it to move between General, Appearance, [AI Capabilities](ai_assistant.md), Authentication, Users (local deployments), Audit & retention, Document previews, Backup & sync, and Integrations. Each section has its own address, so you can bookmark a specific setting. Select **Back to workspace** at the top of the sidebar when you are finished.

The **Save changes** button only saves the section currently open. Review the setting and save before moving to another section.

## Local users

For local-account deployments, choose **Users** in the Server settings sidebar. This opens the dedicated users page where administrators can add accounts, edit a display name or email address, reset passwords, enable or disable sign-in, and permanently remove an account. Usernames are permanent account IDs and cannot be changed after creation.

Disabling is the safer choice when you may need to preserve the account. Removed accounts can no longer sign in; Kollab keeps existing page history but may no longer show that person’s profile details. For safety, the account currently signed in cannot disable or remove itself.

## Authentication Branding

Under **Authentication**, you can set the logo, logo height, welcome title and subtitle, legal disclaimer, and login button text. Leave the logo URL blank to show the Kollab logo on the sign-in and first administrator setup screens. Kollab also uses its own logo if your image fails to load.

Your custom logo appears on the sign-in form. Shared pages, loading screens and error messages keep the Kollab logo.

## Audit, Retention, and File Previews

Use the remaining settings to control audit-log and trash retention, AI limits, and the Aspose document-preview service.

## Security Classification Top Banner Setup

Administrators can enable a thin, high-visibility security banner across the top of all Kollab pages.

### How to Configure:
1. Navigate to **System Administration** > **Server Settings** (`/_admin/settings`).
2. Locate the **Security Classification Banner** card on the **General** page.
3. Toggle the **Enable Security Classification Banner** switch to **ON**.
4. Choose a quick preset or customize the settings:
   - **UNCLASSIFIED**
   - **PROPRIETARY**
   - **CONFIDENTIAL**
   - **RESTRICTED**

   Presets use theme colors so they remain readable in light and dark mode.
5. Optionally edit the **Classification Text**, **Background theme variable**, and **Text theme variable**. Use the provided `var(--...)` values so the banner adapts to your selected light/dark theme.
6. View the **Live Preview** box to verify contrast and readability.
7. Click **Save Changes**. The banner will instantly display across the top of all user sessions.

For bidirectional package exchange and conflict review, see [Synchronization](synchronization.md).

The in-app **Server Admin Guide** describes accounts, backups, conflict review, replicas, and deployment. Its back arrow returns to Server Settings. For the complete operating procedure, see [Administration and deployment](admin_deployment_guide.md).

## Settings on a phone or tablet

Tap **Open admin navigation** in the top bar to choose a settings page. The drawer replaces the workspace page tree; there are no settings tabs. Tap a section to open it and close the drawer, tap **Close admin navigation**, or tap outside the drawer. On a keyboard, **Escape** closes it too.

The admin sidebar also includes **System images**, **System templates**, **Cloud backups (preview)**, and **Admin guide**. **Back to workspace** returns to your recent pages and restores workspace navigation.

**Save Changes** becomes available when you edit server settings. The **Personal theme** preset saves automatically to your own account across devices. **Backup & sync** and **Integrations** use their own action controls. If branding saves and other changes fail, keep the page open and retry the remaining changes.

See [Using Kollab on a phone](mobile.md) for navigation, search, and editing controls.
