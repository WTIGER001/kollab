import { resolveProject } from "../utils/projectScope";
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Box, CircularProgress } from '@mui/material';
import { EditorCanvas } from '../components/EditorCanvas';
import { CommentDrawer } from '../components/CommentDrawer';
import { fetchDocument, fetchDocumentCapabilities, savePage, recordDocumentView, deleteDocument, moveDocument } from '../services/api';
import { useAppStore } from '../store/useAppStore';
import { useSession } from '../auth/SessionContext';
import { useToastStore } from '../store/useToastStore';
import { useTeams, useAllProjects, useDocuments } from '../hooks/queries';
import { useDocumentTree } from '../hooks/useDocumentTree';
import { getLegacyNavigateFn } from '../utils/navigation';

export const DocumentPage: React.FC<{ isMockMode?: boolean }> = ({ isMockMode }) => {
  const { teamId, projectId, docId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const legacyNavigate = getLegacyNavigateFn(navigate);
  const queryClient = useQueryClient();

  const { developerMode } = useAppStore();
  
	const { token, user } = useSession();
  const { showToast } = useToastStore();
  const userToken = isMockMode ? "mock-jwt-token" : token;

  const { data: teams = [], isLoading: loadingTeams } = useTeams();
  const { data: allProjects = [], isLoading: loadingProjects } = useAllProjects();
  
  // Resolve actual team ID
  let actualTeamId: string | null = teamId === 'personal' ? null : teamId || null;
  const isPersonalRoute = location.pathname.startsWith('/personal');
  if (isPersonalRoute) {
    const personalTeam = teams.find(t => t.id === 'personal_' + user?.id);
    if (personalTeam) actualTeamId = personalTeam.id;
  }
  
  const activeTeam = teams.find(t => t.id === actualTeamId || t.abbreviation === actualTeamId);
  const activeProject = resolveProject(allProjects, activeTeam?.id, projectId);
  actualTeamId = activeTeam?.id || actualTeamId;
  const actualProjectId = activeProject?.id || null;
  const validScope = !!activeTeam && (!projectId || !!activeProject);

  const { data: flatDocs } = useDocuments(actualProjectId, validScope ? actualTeamId : null);
  const filteredDocs = (flatDocs || []).filter(d => d.id !== actualTeamId && d.id !== actualProjectId && d.teamId === actualTeamId && (d.projectId || null) === actualProjectId);
  const documents = useDocumentTree(filteredDocs);

  const resolvedId = filteredDocs.find(d => d.id === docId || d.slug === docId)?.id ?? docId;
  const { data: activeDoc, isLoading, error } = useQuery({
    queryKey: ['document', resolvedId],
    queryFn: () => fetchDocument(resolvedId!),
    enabled: !!resolvedId && validScope,
  });

  const { data: capabilities } = useQuery({ queryKey: ['documentCapabilities', activeDoc?.id, userToken], queryFn: () => fetchDocumentCapabilities(activeDoc!.id), enabled: !!activeDoc?.id });

  const matches = !!activeDoc && activeDoc.teamId === activeTeam?.id && (activeDoc.projectId || null) === actualProjectId;
  const viewed = React.useRef("");
  useEffect(() => {
    if (!matches || !activeDoc || activeDoc.deletedAt) return;
    if (resolvedId !== activeDoc.id) queryClient.setQueryData(['document', activeDoc.id], activeDoc);
    const key = location.key + ":" + activeDoc.id;
    if (viewed.current === key) return;
    viewed.current = key;
    void recordDocumentView(activeDoc.id).catch(() => undefined);
  }, [matches, activeDoc, resolvedId, location.key, queryClient]);

  // Automatically replace URL address bar if navigating via alias or old ID
  useEffect(() => {
    if (matches && activeDoc && docId) {
      let urlChanged = false;
      const preferredDocId = activeDoc.slug || activeDoc.id;
      const preferredTeamId = activeTeam?.abbreviation || activeTeam?.id;
      const preferredProjectId = activeProject?.abbreviation || activeProject?.id;
      
      const currentUrl = new URL(window.location.href);
      const pathParts = currentUrl.pathname.split('/');
      
      // Assuming docId is the last part of the path
      if (docId !== preferredDocId && pathParts[pathParts.length - 1] === docId) {
        pathParts[pathParts.length - 1] = preferredDocId;
        urlChanged = true;
      }
      
      if (teamId && preferredTeamId && teamId !== preferredTeamId) {
        const teamIndex = pathParts.indexOf('teams') + 1;
        if (teamIndex > 0 && pathParts[teamIndex] === teamId) {
          pathParts[teamIndex] = preferredTeamId;
          urlChanged = true;
        }
      }

      if (projectId && preferredProjectId && projectId !== preferredProjectId) {
        const pIndex = pathParts.indexOf('p') + 1;
        if (pIndex > 0 && pathParts[pIndex] === projectId) {
          pathParts[pIndex] = preferredProjectId;
          urlChanged = true;
        }
      }

      if (urlChanged) {
        currentUrl.pathname = pathParts.join('/');
        window.history.replaceState(window.history.state, "", currentUrl.toString());
      }
    }
  }, [matches, activeDoc, docId, teamId, projectId, activeTeam, activeProject]);

  const [isSaving, setIsSaving] = useState(false);

  const handleSaveDoc = async (id: string, title: string, content: string, summary?: string) => {
    setIsSaving(true);
    try {
      const saved = await savePage(id, title, content, summary);
      await queryClient.cancelQueries({ queryKey: ['document', id] });
      if (resolvedId !== id) await queryClient.cancelQueries({ queryKey: ['document', resolvedId] });
      queryClient.setQueryData(['document', id], saved);
      if (resolvedId !== id) queryClient.setQueryData(['document', resolvedId], saved);
      queryClient.invalidateQueries({ queryKey: ['documents'] });

    } catch (err) {
      showToast("Could not save. Your changes have not been saved.", "error");
      throw err;
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteDoc = async (id: string) => {
    await deleteDocument(id);
    queryClient.invalidateQueries({ queryKey: ['documents'] });
    legacyNavigate(actualTeamId, projectId || null, null);
  };

  const handleMoveDoc = async (id: string, parentId: string | null) => {
    await moveDocument(id, parentId);
    queryClient.invalidateQueries({ queryKey: ['documents'] });
  };

  if (loadingTeams || (projectId && loadingProjects)) return <CircularProgress aria-label="Loading space" />;
  if (!validScope || (activeDoc && !matches)) return <Box sx={{ p: 3 }}>Page unavailable in this space.</Box>;
  if (error && !activeDoc) return <Box sx={{ p: 3, color: "var(--text-primary)" }}>This page could not be loaded. Check your access and try again.</Box>;

  if (isLoading || !activeDoc) {
    return (
      <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <CircularProgress size={32} />
      </Box>
    );
  }

  return (
    <Box sx={{ display: "flex", width: "100%", height: "100%", minWidth: 0, minHeight: 0 }}>
      <EditorCanvas
        key={activeDoc.id} // Remount editor on switching documents
        activeDocId={activeDoc.id}
        authToken={isMockMode ? null : userToken}
        initialTitle={activeDoc.title}
        initialContent={activeDoc.content || ""}
        taskText={location.state?.task}
        initialEditMode={!!location.state?.edit}
        canEdit={!activeDoc.deletedAt && (isMockMode || !!capabilities?.write)}
        trashPath={location.pathname.replace(/\/docs\/[^/]+\/?$/, "/trash")}
        canComment={!!capabilities?.comment}
        developerMode={developerMode}
        onSave={(title, content, summary) => handleSaveDoc(activeDoc.id, title, content, summary)}
        isSaving={isSaving}
        documents={documents}
        selectedTeamName={activeTeam?.name}
        selectedProjectName={activeProject?.name}
        selectedTeamId={actualTeamId || undefined}
        selectedProjectId={actualProjectId}
        teams={teams}
        projects={allProjects}
        onDeleteDoc={capabilities?.delete ? handleDeleteDoc : undefined}
        onMoveDoc={capabilities?.write ? handleMoveDoc : undefined}
        createdAt={activeDoc.createdAt}
        updatedAt={activeDoc.updatedAt}
        createdBy={activeDoc.createdBy}
        updatedBy={activeDoc.updatedBy}
        deletedAt={activeDoc.deletedAt}
      />
      {userToken && capabilities?.comment && <CommentDrawer
        documentId={activeDoc.id} 
        authToken={userToken} 
        currentUserId={user?.id}
        currentUserDisplayName={user?.displayName || user?.username}
      />}
    </Box>
  );
};
