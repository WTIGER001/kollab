export interface Team {
  canCreatePage?: boolean;
  id: string;
  name: string;
  abbreviation?: string;
  description?: string;
  logoUrl?: string;
}

export interface Project {
  canCreatePage?: boolean;
  id: string;
  name: string;
  teamId: string;
  logoUrl: string;
  abbreviation: string;
  description: string;
}

export interface Document {
  canWrite?: boolean;
  checkpoint?: { id: string; changeSummary: string };
  publishedVersion?: number;
  parentTitle?: string;
  lastActivityAt?: string;
  activityKind?: "view" | "edit";
  teamId: string;
  id: string;
  title: string;
  slug: string;
  content: string;
  projectId: string | null;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
  deletedAt?: string;
}

export interface ColorScheme {
  primary: string;
  secondary: string;
  background: string;
  paper: string;
  textPrimary: string;
  textSecondary: string;
  border: string;
  accent: string;
}

export interface Task {
  id: string;
  documentId: string;
  docTitle?: string;
  content: string;
  assignee: string;
  dueDate: string | null;
  completed: boolean;
  projectId: string | null;
  teamId: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceTheme {
  id: string;
  name: string;
  logoUrl: string;
  lightMode: ColorScheme;
  darkMode: ColorScheme;
  isDefault: boolean;
}

export interface UserPreference {
  pinnedSpaces?: string[];
  userId: string;
  themeMode: "light" | "dark";
  themePreset: string;
  compactPages: boolean;
  updatedAt: string;
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  content: string;
  versionNumber: number;
  createdBy: string | null;
  changeSummary: string | null;
  createdAt: string;
}

export type TemplateScope = "system" | "team" | "personal";
export type TemplateType = "page" | "block";

export interface Template {
  id: string;
  title: string;
  description: string;
  content: string;
  scope: TemplateScope;
  templateType: TemplateType;
  teamId?: string;
  userId?: string;
  createdAt: string;
}

export const API_BASE_URL = import.meta.env.VITE_API_URL || window.location.origin;
export const WS_BASE_URL = import.meta.env.VITE_WS_URL || API_BASE_URL.replace(/^http/, "ws");

const BASE_URL = API_BASE_URL;
let apiToken: string | null = null;
let sharedAccess: { documentId: string; token: string; password: string; mediaToken?: string } | null = null;
export const setSharedAccess = (value: typeof sharedAccess) => { sharedAccess = value; };
export const getSharedHeaders = (documentId: string): Record<string, string> => sharedAccess?.documentId === documentId ? { "X-Share-Token": sharedAccess.token, "X-Share-Password": sharedAccess.password } : {};
export const getSharedProtocol = (documentId: string): string[] => sharedAccess?.documentId === documentId ? ["kollab", "share." + btoa(unescape(encodeURIComponent(JSON.stringify(sharedAccess)))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")] : [];
export const openSharedDocument = (token: string, password: string): Promise<{ document: Document; html: string; canWrite: boolean; canComment: boolean; mediaToken: string }> => request("/api/shared-links/open", {method: "POST", body: JSON.stringify({token,password}), suppress401: true});

let onUnauthorizedCallback: (() => void) | null = null;

export const setApiToken = (token: string | null) => {
  apiToken = token;
};

export const setOnUnauthorized = (cb: () => void) => {
  onUnauthorizedCallback = cb;
};

export const loginLocal = (username: string, password: string): Promise<{ token: string }> =>
  request("/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }), suppress401: true });

export const setupInitialLocalAdmin = (user: { username: string; password: string; email: string; displayName: string }): Promise<{ token: string }> =>
  request("/api/auth/setup", { method: "POST", body: JSON.stringify(user), suppress401: true });

export interface LocalUser {
  id: string;
  username: string;
  email: string;
  displayName: string;
  isActive: boolean;
}

export const fetchCurrentUser = (): Promise<LocalUser & { isAdmin: boolean }> => request("/api/me");

interface AvatarResponse {
  png: string | null;
}

export const fetchAvatar = async (userId: string): Promise<string | null> => {
  const result: AvatarResponse = await request(`/api/users/avatar?userId=${encodeURIComponent(userId)}`);
  return result.png;
};

export const saveAvatar = async (png: string | null): Promise<string | null> => {
  const result: AvatarResponse = await request("/api/me/avatar", png === null
    ? { method: "DELETE" }
    : { method: "PUT", body: JSON.stringify({ png }) });
  return result.png;
};

export const fetchLocalUsers = (): Promise<LocalUser[]> => request("/api/admin/users");
export const createLocalUser = (user: Omit<LocalUser, "id" | "isActive"> & { password: string }): Promise<LocalUser> =>
  request("/api/admin/users", { method: "POST", body: JSON.stringify(user) });
export const setLocalUserActive = (id: string, isActive: boolean): Promise<void> =>
  request(`/api/admin/users/${encodeURIComponent(id)}/active`, { method: "PUT", body: JSON.stringify({ isActive }) });
export const setLocalUserPassword = (id: string, password: string): Promise<void> =>
  request(`/api/admin/users/${encodeURIComponent(id)}/password`, { method: "PUT", body: JSON.stringify({ password }) });
export const updateLocalUser = (id: string, user: Pick<LocalUser, "email" | "displayName">): Promise<LocalUser> =>
  request(`/api/admin/users/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(user) });
export const deleteLocalUser = (id: string): Promise<void> =>
  request(`/api/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" });

export const request = async (path: string, options: RequestInit & { suppress401?: boolean } = {}) => {
  const headers = new Headers(options.headers || {});
  const target = path.match(/^\/api\/documents\/([^/?]+)/)?.[1];
  if (target) Object.entries(getSharedHeaders(decodeURIComponent(target))).forEach(([key,value]) => headers.set(key,value));
  if (!(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }

  const url = /^\/api\/attachments\//.test(path) ? authenticatedMediaUrl(`${BASE_URL}${path}`)! : `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (!res.ok) {
    if (res.status === 401) {
      if (onUnauthorizedCallback && !options.suppress401) {
        onUnauthorizedCallback();
      }
    }
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }

  if (res.status === 204) {
    return null;
  }

  return res.json();
};

export interface MigrationIssue {
  level: "info" | "warning" | "error";
  code: string;
  entry?: string;
  message: string;
}

export interface ConversionInstance {
  appKey?: string;
  appVersion?: string;
  schemaVersion?: string;
  sourcePath: string;
  name: string;
  id: string;
  parent?: string;
  outcome: 'blocked' | 'editable' | 'read-only';
  reason?: string;
  requirement: string;
  attachment?: string;
}

export interface ConversionPage { sourcePath:string;title:string;fingerprint?:string;destinationId?:string }
export interface ConversionReport {
  pages?: ConversionPage[];
  batchId?: string;
  archiveSha256?: string;
  instances?: ConversionInstance[];
  sourceSaved?: boolean;
}

export interface ConfluencePreflightReport extends ConversionReport {
  spaceKey: string;
  spaceName: string;
  totalPages: number;
  totalAttachments: number;
  pages: ConversionPage[];
  detectedMacros: Array<{ macro: string; count: number; supported: boolean }>;
  issues: MigrationIssue[];
}

export interface ConfluenceMigrationSummary extends ConversionReport {
  spaceKey: string;
  spaceName: string;
  totalPages: number;
  totalAttachments: number;
  successCount: number;
  skippedCount: number;
  durationMs: number;
  warnings: string[];
  issues: MigrationIssue[];
}

const confluenceForm = (file: File, teamId?: string, projectId?: string,previous?:string) => {
  const form = new FormData();
  form.append("backup", file);
  if(previous)form.append("previous",previous);
  if (teamId) form.append("teamId", teamId);
  if (projectId) form.append("projectId", projectId);
  return form;
};

export const preflightConfluenceImport = (file: File): Promise<ConfluencePreflightReport> =>
  request("/api/migration/confluence/preview", { method: "POST", body: confluenceForm(file) });

export const importConfluenceArchive = (file: File, teamId: string, projectId: string,previous?:string): Promise<ConfluenceMigrationSummary> =>
  request("/api/migration/confluence/import", { method: "POST", body: confluenceForm(file, teamId, projectId, previous) });

export interface DocumentProperty {
  documentId: string;
  title: string;
  projectId: string;
  teamId: string;
  key: string;
  value: string;
  valueType: string;
  updatedAt: string;
}

export const fetchDocumentProperties = (projectId?: string | null, teamId?: string | null, key?: string): Promise<DocumentProperty[]> => {
  const parameters = new URLSearchParams();
  if (projectId) parameters.set("projectId", projectId);
  if (teamId) parameters.set("teamId", teamId);
  if (key) parameters.set("key", key);
  return request(`/api/documents/properties?${parameters.toString()}`);
};

export const fetchTeams = (): Promise<Team[]> => {
  return request("/api/teams");
};

export const fetchTeamUsers = (teamId: string): Promise<{ id: string; username: string }[]> => {
  return request(`/api/teams/${teamId}/users`);
};

export const fetchTasks = (username: string): Promise<Task[]> => {
  return request(`/api/tasks?username=${encodeURIComponent(username)}`);
};

export const fetchProjects = async (teamId?: string): Promise<Project[]> => {
  const url = teamId ? `/api/projects?teamId=${teamId}` : "/api/projects";
  try {
    return await request(url, { suppress401: true });
  } catch (err: any) {
    if (err.message && err.message.includes("401")) {
      return [];
    }
    throw err;
  }
};

export const fetchDocuments = (projectId?: string | null, teamId?: string | null): Promise<Document[]> => {
  if (projectId) {
    return request(`/api/documents?projectId=${projectId}`);
  }
  return request(`/api/documents?teamId=${teamId}`);
};

export const createDocument = (
  title: string,
  projectId: string | null,
  teamId: string,
  parentId?: string | null,
  slug?: string,
  content?: string
): Promise<Document> => {
  return request("/api/documents", {
    method: "POST",
    body: JSON.stringify({ title, projectId, teamId, parentId: parentId || null, slug, content }),
  });
};

export const recordDocumentView = (id: string): Promise<void> =>
  request('/api/documents/' + encodeURIComponent(id) + '/views', { method: 'POST' });

export const PAGE_SAVED_EVENT = "kollab:page-saved";

export const savePage = async (id: string, title: string, content: string, summary?: string) => {
  const saved = await updateDocument(id, title, content, summary);
  if (summary && (!saved.checkpoint?.id || saved.checkpoint.changeSummary !== summary)) {
    throw new Error("Checkpoint could not be confirmed");
  }
  window.dispatchEvent(new Event(PAGE_SAVED_EVENT));
  return saved;
};

export const updateDocument = (
  id: string,
  title: string,
  content: string,
  changeSummary?: string,
  slug?: string
): Promise<Document> => {
  return request(`/api/documents/${id}`, {
    method: "PUT",
    body: JSON.stringify({ title, content, changeSummary, slug }),
  });
};

export const moveDocument = (
  id: string,
  parentId: string | null,
  projectId?: string,
  teamId?: string
): Promise<Document> => {
  return request(`/api/documents/${id}/move`, {
    method: "PUT",
    body: JSON.stringify({ parentId, projectId, teamId }),
  });
};

export const autogenSummary = (
  id: string,
  content: string,
  title?: string
): Promise<{ summary: string }> => {
  return request(`/api/documents/${id}/autogen-summary`, {
    method: "POST",
    body: JSON.stringify({ content, title }),
  });
};

export interface DocumentPublication {
  documentId: string;
  versionId: string;
  publishedBy: string;
  publishedAt: string;
}

export const publishDocument = (documentId: string): Promise<DocumentPublication> =>
  request(`/api/documents/${documentId}/publish`, { method: "POST" });

export const fetchReviewedDocument = async (id: string): Promise<Document | null> => {
  try {
    const payload = await request(`/api/documents/${id}/published`);
    return payload.document as Document;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("not been published") || message.includes("status 404")) return null;
    throw err;
  }
};

export const deleteDocument = (id: string, permanent?: boolean): Promise<void> => {
  const url = permanent ? `/api/documents/${id}?permanent=true` : `/api/documents/${id}`;
  return request(url, {
    method: "DELETE",
  });
};

export const fetchTrash = (
  projectId?: string | null,
  teamId?: string | null
): Promise<Document[]> => {
  if (projectId) {
    return request(`/api/documents/trash?projectId=${projectId}`);
  }
  return request(`/api/documents/trash?teamId=${teamId}`);
};

export const restoreDocument = (id: string): Promise<Document> => {
  return request(`/api/documents/${id}/restore`, {
    method: "POST",
  });
};

export const checkSlug = (
  slug: string,
  documentId?: string
): Promise<{ available: boolean; suggested?: string }> => {
  const url = new URL(`${BASE_URL}/api/documents/check-slug`);
  url.searchParams.append("slug", slug);
  if (documentId) {
    url.searchParams.append("documentId", documentId);
  }
  return request(url.pathname + url.search);
};

export const fetchOIDCConfig = (): Promise<{
  authMode: "oidc" | "local";
  localSetupRequired: boolean;
  authority: string;
  clientId: string;
  redirectUri: string;
  apiAudience?: string;
  apiScope?: string;
  theme: WorkspaceTheme | null;
  welcomeTitle?: string;
  welcomeText?: string;
  authLogoUrl?: string;
  authLogoSize?: string;
  legalDisclaimer?: string;
  authLoginButtonText?: string;
}> => {
  return fetch(`${BASE_URL}/api/auth/config`).then((res) => {
    if (!res.ok) throw new Error("Failed to fetch OIDC configuration");
    return res.json();
  });
};

export const fetchUserPreferences = (): Promise<UserPreference> => {
  return request("/api/users/preferences");
};

export type PreferenceChange = Partial<Pick<UserPreference, "themeMode" | "themePreset" | "compactPages" | "pinnedSpaces">>;

export const updateUserPreferences = (change: PreferenceChange): Promise<UserPreference> => {
  return request("/api/users/preferences", {
    method: "PUT",
    body: JSON.stringify(change),
  });
};

export const updateWorkspaceTheme = (
  name: string,
  logoUrl: string,
  lightMode: ColorScheme,
  darkMode: ColorScheme
): Promise<WorkspaceTheme> => {
  return request("/api/theme", {
    method: "PUT",
    body: JSON.stringify({ name, logoUrl, lightMode, darkMode }),
  });
};

export const uploadImage = (file: File): Promise<{
  id: string;
  filename: string;
  mimeType: string;
  originalWidth: number;
  originalHeight: number;
}> => {
  const formData = new FormData();
  formData.append("image", file);

  const headers = new Headers();
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }

  return fetch(`${BASE_URL}/api/images`, {
    method: "POST",
    headers,
    body: formData,
  }).then((res) => {
    if (!res.ok) {
      if (res.status === 401 && onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
      return res.text().then((text) => {
        throw new Error(text || "Failed to upload image");
      });
    }
    return res.json();
  });
};

export const fetchVersions = (docId: string): Promise<DocumentVersion[]> => {
  return request(`/api/documents/${docId}/versions`);
};

export const fetchVersion = (docId: string, versionId: string): Promise<DocumentVersion> => {
  return request(`/api/documents/${docId}/versions/${versionId}`);
};

export const restoreVersion = (docId: string, versionId: string): Promise<Document> => {
  return request(`/api/documents/${docId}/versions/${versionId}/restore`, {
    method: "POST",
  });
};

export const createMilestone = (docId: string, summary: string): Promise<DocumentVersion> => {
  return request(`/api/documents/${docId}/versions`, {
    method: "POST",
    body: JSON.stringify({ summary }),
  });
};

export const searchDocuments = (projectId: string, query: string, mode: "ai" | "keyword" = "ai"): Promise<Document[]> => {
  return request(`/api/search?q=${encodeURIComponent(query)}&projectId=${encodeURIComponent(projectId)}&mode=${encodeURIComponent(mode)}`);
};

export interface AnalyticsDataPoint {
  date: string;
  views: number;
  uniqueVisitors: number;
}

export interface DocumentAnalytics {
  totalViews: number;
  totalVisitors: number;
  trendPercentage: number;
  history: AnalyticsDataPoint[];
}

export const fetchDocument = (id: string): Promise<Document> => {
  return request(`/api/documents/${id}`);
};

export const fetchDocumentAnalytics = (docId: string): Promise<DocumentAnalytics> => {
  return request(`/api/documents/${docId}/analytics`);
};

export const updateTeamSettings = async (
  teamId: string,
  name: string,
  abbreviation: string,
  description: string,
  logoUrl?: string
): Promise<Team> => {
  return request(`/api/teams/${encodeURIComponent(teamId)}`, {
    method: "PUT",
    body: JSON.stringify({ name, abbreviation, description, logoUrl }),
  });
};

export const updateProjectSettings = (
  id: string,
  name: string,
  logoUrl: string,
  abbreviation: string,
  description: string
): Promise<Project> => {
  return request(`/api/projects/${id}`, {
    method: "PUT",
    body: JSON.stringify({ name, logoUrl, abbreviation, description }),
  });
};

export const fetchTeamByAbbreviation = (abbreviation: string): Promise<Team> => {
  return request(`/api/teams/by-abbreviation/${encodeURIComponent(abbreviation)}`);
};

export const createTeam = (
  name: string,
  abbreviation: string,
  description: string
): Promise<Team> => {
  return request("/api/teams", {
    method: "POST",
    body: JSON.stringify({ name, abbreviation, description }),
  });
};

export const createProject = (
  teamId: string,
  name: string,
  abbreviation: string,
  description: string,
  logoUrl?: string
): Promise<Project> => {
  return request("/api/projects", {
    method: "POST",
    body: JSON.stringify({ teamId, name, abbreviation, description, logoUrl: logoUrl || "" }),
  });
};

export interface Favorite {
  teamId: string;
  projectId: string | null;
  userId: string;
  documentId: string;
  title: string;
  spaceType: "team" | "project" | "personal";
  spaceName: string;
  lastAccessedAt: string;
  createdAt: string;
}

export const fetchFavorites = (): Promise<Favorite[]> => {
  return request("/api/favorites");
};

export const addFavorite = (documentId: string): Promise<{ status: string }> => {
  return request(`/api/favorites/${encodeURIComponent(documentId)}`, {
    method: "POST"
  });
};

export const removeFavorite = (documentId: string): Promise<{ status: string }> => {
  return request(`/api/favorites/${encodeURIComponent(documentId)}`, {
    method: "DELETE"
  });
};

export const isFavorite = (documentId: string): Promise<boolean> => {
  return request(`/api/favorites/${encodeURIComponent(documentId)}/status`)
    .then(res => !!res.isFavorite);
};

export const addWatch = (documentId: string): Promise<{ status: string }> => {
  return request(`/api/watches/${encodeURIComponent(documentId)}`, {
    method: "POST"
  });
};

export const removeWatch = (documentId: string): Promise<{ status: string }> => {
  return request(`/api/watches/${encodeURIComponent(documentId)}`, {
    method: "DELETE"
  });
};

export const isWatching = (documentId: string): Promise<boolean> => {
  return request(`/api/watches/${encodeURIComponent(documentId)}/status`)
    .then(res => !!res.isWatching);
};

export interface DocumentReview {
  documentId: string;
  status: "draft" | "in_review" | "approved" | "stale";
  nextReviewAt?: string | null;
  updatedById?: string;
  updatedAt?: string;
}

export const fetchDocumentReview = (documentId: string): Promise<DocumentReview> =>
  request(`/api/documents/${encodeURIComponent(documentId)}/review`);

export const updateDocumentReview = (
  documentId: string,
  status: DocumentReview["status"],
  nextReviewAt?: string | null,
): Promise<DocumentReview> =>
  request(`/api/documents/${encodeURIComponent(documentId)}/review`, {
    method: "PUT",
    body: JSON.stringify({ status, nextReviewAt: nextReviewAt || null }),
  });

export interface DocumentNotification {
  id: string;
  userId: string;
  actorId: string;
  documentId: string;
  documentTitle: string;
  eventType: string;
  isRead: boolean;
  createdAt: string;
}

export const fetchNotifications = (): Promise<DocumentNotification[]> => request("/api/notifications");
export const markNotificationRead = (notificationId: string): Promise<void> =>
  request(`/api/notifications/${encodeURIComponent(notificationId)}/read`, { method: "PUT" });

export const fetchRecentDocuments = (type: "views" | "edits" | "both" = "both"): Promise<Document[]> => {
  return request(`/api/documents/recent?type=${encodeURIComponent(type)}`);
};

export type CapabilityRules = Record<string, Record<string,string>>;
export interface SystemSettings {
  auditRetentionPolicy: string;
  auditRetentionCustomDays: number;
  auditLogDestination: string;
  trashRetentionPolicy: string;
  trashRetentionCustomDays: number;
  welcomeTitle: string;
  welcomeText: string;
  authLogoUrl: string;
  authLogoSize: string;
  authLegalDisclaimer: string;
  authLoginButtonText: string;
  aiRateLimit: number;
  aiCapabilities?: CapabilityRules;
  aiPolicy?: string;
  clearOpenaiKey?: boolean;
  asposeEnabled: boolean;
  asposeLicense: string;
  classificationBannerEnabled?: boolean;
  classificationBannerText?: string;
  classificationBannerBgColor?: string;
  classificationBannerTextColor?: string;
  openaiApiKey?: string;
  openaiApiKeyConfigured?: boolean;
  openaiKeySource?: "saved" | "environment";
  openaiBaseUrl?: string;
  openaiModel?: string;
}

export interface AuditLogEntry {
  id: string;
  documentId: string;
  userId: string;
  action: "view" | "edit";
  createdAt: string;
  userDisplayName: string;
  userEmail: string;
}

export const fetchSystemSettings = (): Promise<SystemSettings> => {
  return request("/api/system/settings");
};

export const updateSystemSettings = (settings: Partial<SystemSettings>): Promise<SystemSettings> => {
  return request("/api/system/settings", {
    method: "PATCH",
    body: JSON.stringify(settings),
  });
};

export const generateAIContent = (prompt: string, documentId?: string, selection?: string, feature?: "authoring"|"discussion"): Promise<{ text: string }> => {
  return request("/api/ai/generate", {
    method: "POST",
    body: JSON.stringify({ prompt, documentId, selection, feature }),
  });
};

export const fetchDocumentAuditLogs = (docId: string): Promise<AuditLogEntry[]> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/audit`);
};

export interface Comment {
  id: string;
  documentId: string;
  parentId?: string | null;
  content: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export const fetchComments = (docId: string): Promise<Comment[]> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/comments`);
};

export const createComment = (
  docId: string,
  parentId: string | null,
  content: string
): Promise<Comment> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/comments`, {
    method: "POST",
    body: JSON.stringify({ parentId, content }),
  });
};

export const updateComment = (id: string, content: string): Promise<Comment> => {
  return request(`/api/comments/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ content }),
  });
};

export const deleteComment = (id: string): Promise<void> => {
  return request(`/api/comments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
};

export interface Attachment {
  id: string;
  documentId: string;
  filename: string;
  mimeType: string;
  fileSize: number;
  storageKey: string;
  uploadedBy: string;
  uploadedAt: string;
}

export const fetchAttachments = (docId: string): Promise<Attachment[]> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/attachments`);
};

export interface PreviewStatus {
  attachmentId: string;
  status: 'pending' | 'converting_aspose' | 'converting_libreoffice' | 'completed' | 'failed';
  progress: number;
  format: 'html' | 'pdf' | '';
  errorMessage?: string;
  updatedAt: string;
}

export const fetchPreviewStatus = (attachmentId: string): Promise<PreviewStatus> => {
  return request(`/api/attachments/${encodeURIComponent(attachmentId)}/preview/status`);
};

export const retryPreviewGeneration = (attachmentId: string): Promise<void> => {
  return request(`/api/attachments/${encodeURIComponent(attachmentId)}/preview/retry`, {
    method: "POST",
  });
};

export const getAttachmentUrl = (id: string): string => `${BASE_URL}/api/attachments/${encodeURIComponent(id)}`;
export const authenticatedMediaUrl = (src: string | undefined): string | undefined => {
  if (!src) return undefined;
  try {
    const url = new URL(src, BASE_URL);
    const api = new URL(BASE_URL, window.location.origin);
    if (url.origin === api.origin && /^\/api\/(attachments|images)\//.test(url.pathname)) {
      if (apiToken) url.searchParams.set('authToken', apiToken);
      if (sharedAccess?.mediaToken) url.searchParams.set('mediaToken', sharedAccess.mediaToken);
    }
    return url.toString();
  } catch { return src; }
};

export const getApiToken = (): string | null => {
  return apiToken;
};

export const uploadAttachment = (docId: string, file: File): Promise<Attachment> => {
  const formData = new FormData();
  formData.append("file", file);

  const headers = new Headers(getSharedHeaders(docId));
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }

  return fetch(`${BASE_URL}/api/documents/${encodeURIComponent(docId)}/attachments`, {
    method: "POST",
    headers,
    body: formData,
  }).then((res) => {
    if (!res.ok) {
      if (res.status === 401 && onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
      return res.text().then((text) => {
        throw new Error(text || "Failed to upload attachment");
      });
    }
    return res.json();
  });
};

export const deleteAttachment = (id: string): Promise<void> => {
  return request(`/api/attachments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
};

export interface Tag {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: string;
  pageCount?: number;
}

export const fetchTags = (): Promise<Tag[]> => {
  return request("/api/tags");
};

export const createTag = (name: string, description: string, color: string): Promise<Tag> => {
  return request("/api/tags", {
    method: "POST",
    body: JSON.stringify({ name, description, color }),
  });
};

export const updateTag = (id: string, name: string, description: string, color: string): Promise<Tag> => {
  return request(`/api/tags/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ name, description, color }),
  });
};

export const deleteTag = (id: string): Promise<void> => {
  return request(`/api/tags/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
};

export const fetchDocumentTags = (docId: string): Promise<Tag[]> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/tags`);
};

export const addTagToDocument = (docId: string, tagId: string): Promise<void> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/tags/${encodeURIComponent(tagId)}`, {
    method: "POST",
  });
};

export const removeTagFromDocument = (docId: string, tagId: string): Promise<void> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/tags/${encodeURIComponent(tagId)}`, {
    method: "DELETE",
  });
};

export const fetchAllDocumentTags = (): Promise<Record<string, Tag[]>> => {
  return request("/api/tags/document-associations");
};

export const fetchUserMentions = (username: string): Promise<Document[]> => {
  return request(`/api/mentions?username=${encodeURIComponent(username)}`);
};

export const downloadDocumentExport = async (documentId: string, format: string, hierarchy: boolean, title: string) => {
  const headers = new Headers(getSharedHeaders(documentId));
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }

  const res = await fetch(`${BASE_URL}/api/documents/${documentId}/export?format=${format}&hierarchy=${hierarchy ? "true" : "false"}`, {
    method: "GET",
    headers,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Export failed with status ${res.status}`);
  }

  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = window.document.createElement("a");
  a.href = url;
  
  let extension = "json";
  if (format === "html") {
    extension = hierarchy ? "zip" : "html";
  } else if (format === "pdf") {
    extension = "pdf";
  } else if (format === "word") {
    extension = "docx";
  }

  const cleanTitle = title.replace(/[/\\?%*:|"<>.]/g, "_").trim() || "Untitled_Page";
  a.download = `${cleanTitle}.${extension}`;
  window.document.body.appendChild(a);
  a.click();
  window.document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
};

export const importDocumentHierarchy = (teamId: string, projectId: string | null, parentId: string | null, tree: any): Promise<any> => {
  return request("/api/documents/import", {
    method: "POST",
    body: JSON.stringify({
      teamId,
      projectId,
      parentId,
      tree,
    }),
  });
};

export interface PermissionGrant {
  id: number;
  granteeType: "user" | "group";
  granteeId: string;
  roleId: string;
}

export interface DocumentPermissionsResponse {
  documentId: string;
  classification: "public" | "internal" | "confidential" | "pii";
  inheritanceBroken: boolean;
  projectId: string;
  teamId: string;
  grants: PermissionGrant[];
}

export interface ShareLink {
  tokenHash: string;
  roleId: string;
  scope: "anyone" | "organization";
  expiresAt: string | null;
  createdAt: string;
}

export interface CreateShareLinkResponse {
  token: string;
  documentId: string;
  roleId: string;
  scope: string;
  expiresAt: string | null;
}

export const fetchDocumentPermissions = (docId: string): Promise<DocumentPermissionsResponse> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/permissions`);
};

export const addPermissionGrant = (
  docId: string,
  granteeType: "user" | "group",
  granteeId: string,
  roleId: string
): Promise<void> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/permissions/grants`, {
    method: "POST",
    body: JSON.stringify({ granteeType, granteeId, roleId }),
  });
};

export const deletePermissionGrant = (docId: string, grantId: number): Promise<void> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/permissions/grants/${encodeURIComponent(grantId)}`, {
    method: "DELETE",
  });
};

export const updatePermissionSettings = (
  docId: string,
  classification: "public" | "internal" | "confidential" | "pii",
  inheritanceBroken: boolean
): Promise<void> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/permissions/settings`, {
    method: "PUT",
    body: JSON.stringify({ classification, inheritanceBroken }),
  });
};

export const createShareLink = (
  docId: string,
  roleId: string,
  scope: "anyone" | "organization",
  password?: string,
  expiresInDays?: number
): Promise<CreateShareLinkResponse> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/permissions/share-links`, {
    method: "POST",
    body: JSON.stringify({ roleId, scope, password, expiresInDays }),
  });
};

export const fetchShareLinks = (docId: string): Promise<ShareLink[]> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/permissions/share-links`);
};

export const deleteShareLink = (docId: string, linkId: string): Promise<void> => {
  return request(`/api/documents/${encodeURIComponent(docId)}/permissions/share-links/${encodeURIComponent(linkId)}`, {
    method: "DELETE",
  });
};

export interface UserDirectoryItem {
  id: string;
  username: string;
  email?: string;
  displayName?: string;
}

export const fetchAllUsers = (): Promise<UserDirectoryItem[]> => {
  return request("/api/users");
};

export const addTeamMember = (teamId: string, userId: string): Promise<void> => {
  return request(`/api/teams/${encodeURIComponent(teamId)}/users`, {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
};

export const removeTeamMember = (teamId: string, userId: string): Promise<void> => {
  return request(`/api/teams/${encodeURIComponent(teamId)}/users/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
};

export const downloadBackup = async (): Promise<Blob> => {
  const headers = new Headers();
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }
  const res = await fetch(`${BASE_URL}/api/system/backup`, {
    headers,
  });
  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  return res.blob();
};

export const downloadSyncExport = async (sinceId: string): Promise<Blob> => {
  const headers = new Headers();
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }
  const res = await fetch(`${BASE_URL}/api/system/sync/export?since_id=${encodeURIComponent(sinceId)}`, {
    headers,
  });
  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  return res.blob();
};

export const restoreBackup = async (formData: FormData): Promise<{ message: string }> => {
  const headers = new Headers();
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }
  const res = await fetch(`${BASE_URL}/api/system/restore`, {
    method: "POST",
    headers,
    body: formData,
  });
  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  return res.json();
};

export interface SyncConflict {
  id: string; table: string; key: string; local: unknown; incoming: unknown;
  localDeleted: boolean; incomingDeleted: boolean;
}
export class SyncConflictError extends Error {
  conflict: SyncConflict;
  constructor(message: string, conflict: SyncConflict) { super(message); this.conflict = conflict; }
}

export const importSyncPackage = async (formData: FormData): Promise<{ message: string; importedCount?: number }> => {
  const headers = new Headers();
  if (apiToken) {
    headers.set("Authorization", `Bearer ${apiToken}`);
  }
  const res = await fetch(`${BASE_URL}/api/system/sync/import`, {
    method: "POST",
    headers,
    body: formData,
  });
  if (res.status === 409 && res.headers.get("Content-Type")?.includes("application/json")) { const result = await res.json(); throw new SyncConflictError(result.message || "Conflicting changes", result.conflict); }
  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  return res.json();
};

export interface LibraryImage {
  uploaderName?: string;
  id: string;
  filename: string;
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  scope: "system" | "team" | "project" | "personal";
  teamId?: string | null;
  projectId?: string | null;
  uploadedBy: string;
  createdAt: string;
}

const getHeaders = (isFormData = false) => {
  const headers: HeadersInit = {};
  if (apiToken) {
    headers["Authorization"] = `Bearer ${apiToken}`;
  }
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
};

const handleResponse = async (res: Response) => {
  if (!res.ok) {
    if (res.status === 401) {
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
    }
    const text = await res.text();
    throw new Error(text || `Request failed with status ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
};

export const fetchLibraryImages = async (scope: string, teamId?: string | null, projectId?: string | null): Promise<LibraryImage[]> => {
  const query = new URLSearchParams({ scope });
  if (teamId) query.append("teamId", teamId);
  if (projectId) query.append("projectId", projectId);

  const res = await fetch(`${BASE_URL}/api/library/images?${query.toString()}`, {
    headers: getHeaders(),
  });
  return handleResponse(res);
};

export const uploadLibraryImage = async (file: File, scope: string, teamId?: string | null, projectId?: string | null): Promise<LibraryImage> => {
  const formData = new FormData();
  formData.append("image", file);
  formData.append("scope", scope);
  if (teamId) formData.append("teamId", teamId);
  if (projectId) formData.append("projectId", projectId);

  const res = await fetch(`${BASE_URL}/api/library/images`, {
    method: "POST",
    headers: getHeaders(true), // Assuming getHeaders(true) does not set Content-Type so the browser sets it with boundaries
    body: formData,
  });
  return handleResponse(res);
};

export const updateLibraryImageName = async (id: string, displayName: string): Promise<LibraryImage> => {
  const res = await fetch(`${BASE_URL}/api/library/images/${id}`, {
    method: "PUT",
    headers: getHeaders(),
    body: JSON.stringify({ displayName }),
  });
  return handleResponse(res);
};

export const deleteLibraryImage = async (id: string): Promise<void> => {
  const res = await fetch(`${BASE_URL}/api/library/images/${id}`, {
    method: "DELETE",
    headers: getHeaders(),
  });
  return handleResponse(res);
};

export const getTemplate = async (id: string): Promise<Template> => {
  const res = await fetch(`${BASE_URL}/api/templates/${id}`, { headers: getHeaders() });
  return handleResponse(res);
};

export const getTemplates = async (params?: { scope?: string; templateType?: string; teamId?: string; userId?: string }): Promise<Template[]> => {
  const url = new URL(`${BASE_URL}/api/templates`);
  if (params) {
    if (params.scope) url.searchParams.append("scope", params.scope);
    if (params.templateType) url.searchParams.append("templateType", params.templateType);
    if (params.teamId) url.searchParams.append("teamId", params.teamId);
    if (params.userId) url.searchParams.append("userId", params.userId);
  }
  const res = await fetch(url.toString(), { headers: getHeaders() });
  return handleResponse(res);
};

export const createTemplate = async (template: Partial<Template>): Promise<Template> => {
  const res = await fetch(`${BASE_URL}/api/templates`, {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify(template),
  });
  return handleResponse(res);
};

export const updateTemplate = async (id: string, template: Partial<Template>): Promise<Template> => {
  const res = await fetch(`${BASE_URL}/api/templates/${id}`, {
    method: "PUT",
    headers: getHeaders(),
    body: JSON.stringify(template),
  });
  return handleResponse(res);
};

export const deleteTemplate = async (id: string): Promise<void> => {
  const res = await fetch(`${BASE_URL}/api/templates/${id}`, {
    method: "DELETE",
    headers: getHeaders(),
  });
  return handleResponse(res);
};

export const fetchDocumentCapabilities = (id: string): Promise<Record<"write" | "comment" | "delete" | "grant", boolean>> => request(`/api/documents/${encodeURIComponent(id)}/capabilities`);

export interface ScopePreview {
  kind: 'team' | 'project'; name: string; abbreviation: string; teamName: string; teamAbbreviation: string;
  createdAt: string; counts: Record<string, number>; files: number;
  users: { id: string; username: string; name: string; member: boolean }[];
}
export interface ScopeImportOptions {
  name: string; abbreviation: string; teamId: string; teamName: string; teamAbbreviation: string;
  ownerId: string; userMap: Record<string, string>;
}
export interface ScopeImportResult { teamId: string; projectId?: string; pages: number }
export const previewScopeArchive = (file: File): Promise<ScopePreview> => {
  const form = new FormData(); form.append('archive', file);
  return request('/api/system/transfer/preview', { method: 'POST', body: form });
};
export const importScopeArchive = (file: File, options: ScopeImportOptions): Promise<ScopeImportResult> => {
  const form = new FormData(); form.append('archive', file); form.append('options', JSON.stringify(options));
  return request('/api/system/transfer/import', { method: 'POST', body: form });
};
export const exportScopeArchive = async (kind: 'team' | 'project', id: string): Promise<Blob> => {
  const res = await fetch(`${BASE_URL}/api/system/transfer/export?${new URLSearchParams({kind, id})}`, {
    headers: apiToken ? { Authorization: `Bearer ${apiToken}` } : {},
  });
  if (!res.ok) { if (res.status === 401) onUnauthorizedCallback?.(); throw new Error(await res.text()); }
  return res.blob();
};
