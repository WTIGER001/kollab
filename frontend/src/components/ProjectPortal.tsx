import { authenticatedMediaUrl } from "../services/api";
import React, { useState } from "react";
import { 
  Box, 
  Typography, 
  Button, 
  Avatar, 
  CircularProgress} from "@mui/material";
import { 
  Settings, 
  Briefcase, 
  FileText,
  ArrowRight,
  UserPlus,
  X,
} from "lucide-react";
import { useDocuments } from "../hooks/queries";
import { Link } from "react-router-dom";
import type { Team, Project } from "../services/api";
import { useAppStore } from "../store/useAppStore";

function usePortalPreference(key: string) {
  const [enabled, setEnabled] = useState(() => {
    try {
      return globalThis.localStorage?.getItem(key) === "true";
    } catch {
      return false;
    }
  });

  function update(next: boolean) {
    setEnabled(next);
    try {
      globalThis.localStorage?.setItem(key, String(next));
    } catch {
      // Keep the current view usable when browser storage is unavailable.
    }
  }

  return [enabled, update] as const;
}

interface ProjectPortalProps {
  team: Team;
  project: Project;
  navigateTo: (team: string | null, project: string | null, page: string | null, isSettings?: boolean, isTeamSettings?: boolean) => void;
  onManageMembers: () => void;
}

export const ProjectPortal: React.FC<ProjectPortalProps> = ({
  team,
  project,
  navigateTo,
  onManageMembers,
}) => {
  const setCreatePageOpen = useAppStore((state) => state.setCreatePageOpen);
  const { data = [], isLoading: loadingDocs, error, refetch } = useDocuments(project.id, team.id);
  const documents = data.filter(d => !d.deletedAt && d.id !== project.id && d.teamId === team.id && d.projectId === project.id);
  const compact = useAppStore(state => state.compactPages);
  const setCompact = useAppStore(state => state.setCompactPages);
  const [setupDismissed, setSetupDismissed] = usePortalPreference(`kollab:onboarding-dismissed:${project.id}`);

  return (
    <Box sx={{ 
      flex: 1, 
      height: "100%", 
      overflowY: "auto", 
      bgcolor: "background.default",
      px: { xs: 2, sm: 3, md: 4 },
      py: 3,
      display: "flex",
      flexDirection: "column",
      gap: 4
    }} className="scrollbar-thin">
      
      {/* Project Header Portal */}
      <Box sx={{ 
        position: "relative", flexShrink: 0,
        overflow: "hidden"
      }}>
        
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 1, position: "relative", zIndex: 2 }}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
              <Avatar 
                src={authenticatedMediaUrl(project.logoUrl || undefined)}
                variant={project.logoUrl ? "square" : "circular"}
                sx={{ 
                  color: "var(--primary-contrast)",
                  bgcolor: project.logoUrl ? "transparent" : "primary.main", 
                  width: 44, 
                  height: 44, 
                  fontSize: "18px", 
                  fontWeight: 700,
                  "& img": { objectFit: "contain" }
                }}
              >
                {!project.logoUrl && <Briefcase size={20} />}
              </Avatar>
              <Box>
                <Typography variant="h4" sx={{ fontWeight: 800, fontFamily: "var(--font-headings)", color: "text.primary", letterSpacing: "-0.02em" }}>
                  {project.name}
                </Typography>
                <Typography variant="caption" sx={{ color: "var(--text-secondary)", fontWeight: 600 }}>
                  Slug: /teams/{team.abbreviation || team.id}/p/{project.abbreviation || project.id}
                </Typography>
              </Box>
            </Box>
            <Typography variant="body2" sx={{ color: "text.secondary", mt: 2, maxWidth: 600, lineHeight: 1.6 }}>
              {project.description || "Welcome to the project workspace. Create and manage pages specific to this initiative."}
            </Typography>
          </Box>
          
          <Button
            variant="outlined"
            size="small"
            onClick={() => navigateTo(team.abbreviation || team.id, project.abbreviation || project.id, null, true)}
            startIcon={<Settings size={14} />}
            sx={{
              color: "text.secondary",
              borderColor: "var(--border-color)",
              textTransform: "none",
              fontWeight: 600,
              fontSize: "12px",
              fontFamily: "var(--font-sans)",
              "&:hover": {
                borderColor: "primary.main",
                backgroundColor: "color-mix(in srgb, var(--primary-color) 8%, transparent)"
              }
            }}
          >
            Project Settings
          </Button>
        </Box>
      </Box>

      {/* Main Content Area */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2, flex: 1 }}>
        {error && <Box role="alert">Pages unavailable. {documents.length > 0 && "Showing older results."}<Button onClick={() => void refetch()}>Retry</Button></Box>}
        {!error && documents.length === 1 && !setupDismissed && (
          <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
            {project.canCreatePage && <Button onClick={() => setCreatePageOpen(true)}>Create another page</Button>}
            <Button onClick={onManageMembers} startIcon={<UserPlus size={14} />}>Manage team members</Button>
            <Button aria-label="Dismiss project setup" onClick={() => setSetupDismissed(true)}><X size={16} /></Button>
          </Box>
        )}
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="h6" sx={{ fontWeight: 700, fontFamily: "var(--font-headings)", color: "text.primary" }}>
            Project Pages
          </Typography>
          <Button onClick={() => setCompact(!compact)}>{compact ? "Grid" : "Compact list"}</Button>
        </Box>

        {error && !documents.length ? null : loadingDocs ? (
          <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
            <CircularProgress size={24} />
          </Box>
        ) : (documents && documents.length > 0) ? (
          <Box sx={{ 
            display: "grid", 
            gridTemplateColumns: compact ? "minmax(0,1fr)" : { xs: "minmax(0,1fr)", sm: "repeat(2,minmax(0,1fr))", md: "repeat(3,minmax(0,1fr))" },
            gap: 3 
          }}>
            {documents.map((doc) => (
              <Box
                key={doc.id}
                component={Link}
                to={"/teams/" + (team.abbreviation || team.id) + "/p/" + (project.abbreviation || project.id) + "/docs/" + (doc.slug || doc.id)}
                sx={{
                  cursor: "pointer",
                  backgroundColor: "var(--glass-bg)",
                  border: "1px solid var(--border-color)",
                  borderRadius: "var(--border-radius-card)",
                  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                  p: compact ? 1 : 3, textDecoration: "none", overflowWrap: "anywhere",
                  display: "flex", flexWrap: "wrap",
                  flexDirection: compact ? "row" : "column",
                  gap: 1.5,
                  boxShadow: "var(--shadow-elevation)",
                  "&:hover": {
                    borderColor: "primary.main",
                    backgroundColor: "color-mix(in srgb, var(--primary-color) 4%, var(--glass-bg))"
                  }
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                  <Avatar sx={{ width: 32, height: 32, bgcolor: "color-mix(in srgb, var(--text-secondary) 15%, transparent)", color: "text.primary" }}>
                    <FileText size={16} />
                  </Avatar>
                  <Box>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, fontFamily: "var(--font-headings)", color: "text.primary", lineHeight: 1.2 }}>
                      {doc.title || "Untitled Page"}
                    </Typography>
                  </Box>
                </Box>
                
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: "auto", pt: 1 }}>
                  <Typography variant="caption" sx={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 0.5 }}>
                    {documents.find(parent => parent.id === doc.parentId)?.title || project.name} · {doc.updatedBy || doc.createdBy} · {new Date(doc.updatedAt).toLocaleDateString()}
                  </Typography>
                </Box>
                
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, color: "var(--primary-text-color)", fontWeight: 600, fontSize: "12px", mt: 1 }}>
                  Open Page <ArrowRight size={14} />
                </Box>
              </Box>
            ))}
          </Box>
        ) : (
          <Box sx={{ p: { xs: 3, sm: 5 }, textAlign: "center", border: "1px dashed var(--border-color)", bgcolor: "var(--glass-bg)", borderRadius: "var(--border-radius-card)" }}>
            <Box sx={{ width: 42, height: 42, display: "flex", alignItems: "center", justifyContent: "center", mx: "auto", mb: 1.5, borderRadius: "50%", color: "var(--primary-text-color)", bgcolor: "color-mix(in srgb, var(--primary-color) 12%, transparent)" }}>
              <FileText size={20} />
            </Box>
            <Typography variant="h6" sx={{ color: "text.primary", mb: 1, fontWeight: 700, fontFamily: "var(--font-headings)" }}>
              {project.canCreatePage ? "Your project is ready for its first page" : "No pages to display"}
            </Typography>
            {project.canCreatePage && <>
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 2.5, maxWidth: 420, mx: "auto", lineHeight: 1.6 }}>
              Start from a blank page or choose a template. Your page will appear here and in the sidebar automatically.
            </Typography>
            <Button
              variant="contained"
              startIcon={<FileText size={15} />}
              onClick={() => setCreatePageOpen(true)}
              sx={{ textTransform: "none", fontFamily: "var(--font-sans)", fontWeight: 700, borderRadius: "var(--border-radius-button)", boxShadow: "var(--shadow-button)" }}
            >
              Create your first page
            </Button>
            </>}
          </Box>
        )}
      </Box>

    </Box>
  );
};
