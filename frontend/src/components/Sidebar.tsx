import { authenticatedMediaUrl } from "../services/api";
import React, { useState } from "react";
import PostAdd from "@mui/icons-material/PostAdd";
import { 
  Box, 
  List, 
  ListItemButton, 
  ListItemText, 
  ListItemIcon,
  IconButton, 
  Typography, 
  Tooltip,
  Collapse,
  Button,
  Menu,
  MenuItem,
  Divider,
  Avatar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Select,
  FormControl,
  InputLabel
} from "@mui/material";
import { 
  ChevronDown, 
  ChevronRight, 
  Plus, 
  History, Star, ListChecks, Bell,
  Trash2,
  Briefcase,
  MoreHorizontal,
  FileText,
  Settings,
  Users,
  Check,
  User,
  X,
  AtSign,
  FileUp,
  Image,
  Grid
} from "lucide-react";
import { useDocuments } from "../hooks/queries";
import { useDocumentTree } from "../hooks/useDocumentTree";
import type { Team, Project } from "../services/api";
import { ImportDialog } from "./ImportDialog";


export interface RecentSpace {
  id: string;
  type: "team" | "project" | "personal";
  name: string;
  abbreviation?: string;
  teamId?: string;
  teamAbbreviation?: string;
}

export interface DocumentItem {
  projectId?: string | null;
  teamId?: string;
  id: string;
  title: string;
  isFolder?: boolean;
  content?: string;
  children?: DocumentItem[];
  parentId?: string | null;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
  updatedBy?: string;
  deletedAt?: string;
}

const isDescendant = (draggedId: string, targetId: string, items: DocumentItem[]): boolean => {
  const findItem = (id: string, list: DocumentItem[]): DocumentItem | null => {
    for (const item of list) {
      if (item.id === id) return item;
      if (item.children) {
        const found = findItem(id, item.children);
        if (found) return found;
      }
    }
    return null;
  };

  const draggedItem = findItem(draggedId, items);
  if (!draggedItem || !draggedItem.children) return false;

  const checkChildren = (id: string, children: DocumentItem[]): boolean => {
    for (const child of children) {
      if (child.id === id) return true;
      if (child.children && checkChildren(id, child.children)) return true;
    }
    return false;
  };

  return checkChildren(targetId, draggedItem.children);
};

export const getMoveCandidates = (items: DocumentItem[], excludeId: string): { id: string; title: string; depth: number }[] => {
  const candidates: { id: string; title: string; depth: number }[] = [];

  const traverse = (list: DocumentItem[], depth = 0) => {
    for (const item of list) {
      if (item.id === excludeId) {
        continue;
      }
      candidates.push({ id: item.id, title: item.title, depth });
      if (item.children) {
        traverse(item.children, depth + 1);
      }
    }
  };

  traverse(items);
  return candidates;
};

interface MovePageDialogProps {
  open: boolean;
  onClose: () => void;
  documentId: string;
  documentTitle: string;
  documents: DocumentItem[];
  teams: Team[];
  projects: Project[];
  currentTeamId: string | null;
  currentProjectId: string | null;
  onConfirm: (id: string, parentId: string | null, projectId?: string, teamId?: string) => Promise<void>;
}

export const MovePageDialog: React.FC<MovePageDialogProps> = ({
  open,
  onClose,
  documentId,
  documentTitle,
  documents,
  teams,
  projects,
  currentTeamId,
  currentProjectId,
  onConfirm
}) => {
  const defaultSpace = currentProjectId ? `project:${currentProjectId}` : `team:${currentTeamId}`;
  const [selectedSpace, setSelectedSpace] = useState<string>(defaultSpace);
  const [selectedParentId, setSelectedParentId] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isProject = selectedSpace.startsWith("project:");
  const selectedProjId = isProject ? selectedSpace.substring(8) : null;
  const selectedTeamId = !isProject ? selectedSpace.substring(5) : null;

  const { data: fetchedDocs } = useDocuments(selectedProjId, selectedTeamId);
  const tree = useDocumentTree(fetchedDocs);

  const displayTree = selectedSpace === defaultSpace ? documents : tree;
  const candidates = getMoveCandidates(displayTree, documentId);

  const handleMove = async () => {
    setIsSubmitting(true);
    try {
      await onConfirm(documentId, selectedParentId === "" ? null : selectedParentId, selectedProjId || undefined, selectedTeamId || undefined);
      onClose();
    } catch (err) {
      console.error("Move dialog confirm error:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontFamily: "var(--font-sans)", fontWeight: 700 }}>
        Move "{documentTitle}"
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 3, color: "text.secondary", fontSize: "13px" }}>
          Select the new parent page for this document. Moving it to the "Top Level (Root)" will place it at the base of the space.
        </Typography>

        <FormControl fullWidth size="small" sx={{ mb: 2 }}>
          <InputLabel id="move-space-select-label" sx={{ fontFamily: "var(--font-sans)" }}>
            Destination Space
          </InputLabel>
          <Select
            labelId="move-space-select-label"
            value={selectedSpace}
            label="Destination Space"
            onChange={(e) => {
              setSelectedSpace(e.target.value as string);
              setSelectedParentId("");
            }}
            sx={{ fontFamily: "var(--font-sans)", fontSize: "13px" }}
          >
            {teams.map(t => (
              <MenuItem key={`team:${t.id}`} value={`team:${t.id}`} sx={{ fontFamily: "var(--font-sans)", fontSize: "13px" }}>
                {t.id.startsWith("personal_") ? "👤 Personal Space" : `🏢 Team: ${t.name}`}
              </MenuItem>
            ))}
            {projects.map(p => (
              <MenuItem key={`project:${p.id}`} value={`project:${p.id}`} sx={{ fontFamily: "var(--font-sans)", fontSize: "13px" }}>
                🎯 Project: {p.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl fullWidth size="small">
          <InputLabel id="move-parent-select-label" sx={{ fontFamily: "var(--font-sans)" }}>
            New Parent Page
          </InputLabel>
          <Select
            labelId="move-parent-select-label"
            value={selectedParentId}
            label="New Parent Page"
            onChange={(e) => setSelectedParentId(e.target.value as string)}
            sx={{ fontFamily: "var(--font-sans)", fontSize: "13px" }}
          >
            <MenuItem value="" sx={{ fontFamily: "var(--font-sans)", fontSize: "13px", fontWeight: 600 }}>
              📁 Top Level (Root)
            </MenuItem>
            {candidates.map((c) => (
              <MenuItem
                key={c.id}
                value={c.id}
                sx={{
                  fontFamily: "var(--font-sans)",
                  fontSize: "13px",
                  pl: c.depth * 2 + 2,
                }}
              >
                {"\u00A0".repeat(c.depth * 2)} 📄 {c.title}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} size="small" sx={{ fontFamily: "var(--font-sans)", textTransform: "none" }}>
          Cancel
        </Button>
        <Button
          onClick={handleMove}
          variant="contained"
          size="small"
          disabled={isSubmitting}
          sx={{
            fontFamily: "var(--font-sans)",
            textTransform: "none",
            backgroundColor: "var(--primary-color)",
            "&:hover": { backgroundColor: "color-mix(in srgb, var(--primary-color) 94%, var(--primary-contrast))" },
          }}
        >
          {isSubmitting ? "Moving..." : "Move"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

interface SidebarProps {
  loadingTree?: boolean;
  retryTree?: () => void;
  onOpenQueue?: (path: string) => void;
  documents: DocumentItem[];
  activeDocId: string | null;
  onSelectDoc: (id: string) => void;
  onAddDoc: (parentId?: string, bypassWizard?: boolean) => void;
  onImportMarkdown?: (parentId: string | undefined, title: string, markdown: string) => void;
  onDeleteDoc: (id: string) => void;
  onMoveDoc: (id: string, parentId: string | null, projectId?: string, teamId?: string) => Promise<void>;
  
  // OIDC & Workspace Hierarchy
  teams: Team[];
  projects: Project[];
  selectedTeamId: string | null;
  selectedProjectId: string | null;
  navigateTo: (
    team: string | null,
    project: string | null,
    page: string | null,
    isSettings?: boolean,
    isTeamSettings?: boolean,
    isFavoritesPage?: boolean,
    isRecentsPage?: boolean,
    isAuditPage?: boolean,
    isTrashPage?: boolean,
    isTasksPage?: boolean,
    isMentionsPage?: boolean,
    isImagesPage?: boolean,
    isTemplatesPage?: boolean
  ) => void;
  width?: number;

  recentSpaces: RecentSpace[];
  onOpenCreateSpace: () => void;
  onRestoreDoc: (id: string) => Promise<void>;
  onDeleteDocPermanently: (id: string) => Promise<void>;
  isMobile?: boolean;
  onCloseSidebar?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  loadingTree, retryTree, onOpenQueue,
  documents,
  activeDocId,
  onSelectDoc,
  onAddDoc,
  onImportMarkdown,
  onMoveDoc,
  teams,
  projects,
  selectedTeamId,
  selectedProjectId,
  navigateTo,
  width = 240,
  recentSpaces,
  onOpenCreateSpace,
  isMobile = false,
  onCloseSidebar
}) => {
  const [expandedDocs, setExpandedDocs] = useState<Record<string, boolean>>({
    "1": true,
    "2": true,
  });

  const [projectMenuAnchor, setProjectMenuAnchor] = useState<null | HTMLElement>(null);
  const [templateMenuAnchor, setTemplateMenuAnchor] = useState<null | HTMLElement>(null);

  const activeProject = projects.find(p => p.id === selectedProjectId && p.teamId === selectedTeamId);
  const basePath = selectedTeamId?.startsWith("personal_") ? "/personal" :
    "/teams/" + selectedTeamId + (activeProject ? "/p/" + activeProject.id : "");
  const activeTeam = teams.find(t => t.id === selectedTeamId);

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedDocs(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenProjectMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setProjectMenuAnchor(e.currentTarget);
  };

  const handleCloseProjectMenu = () => {
    setProjectMenuAnchor(null);
  };

  const handleOpenTemplates = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setTemplateMenuAnchor(e.currentTarget);
  };

  const handleCloseTemplates = () => {
    setTemplateMenuAnchor(null);
  };

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [moveDialogOpen, setMoveDialogOpen] = useState(false);
  const [moveDialogDocId] = useState<string>("");
  const [moveDialogDocTitle] = useState<string>("");
  const [importDialogOpen, setImportDialogOpen] = useState(false);

  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData("text/plain", id);
    setDraggedId(id);
  };

  const handleDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) return;
    if (isDescendant(draggedId, targetId, documents)) return;
    setDragOverId(targetId);
  };

  const handleDragLeave = () => {
    setDragOverId(null);
  };

  const handleDrop = async (e: React.DragEvent, targetId: string | null) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || draggedId;
    setDraggedId(null);
    setDragOverId(null);

    if (!id || id === targetId) return;
    if (targetId && isDescendant(id, targetId, documents)) return;

    await onMoveDoc(id, targetId);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  const renderDocTree = (items: DocumentItem[], depth = 0) => {
    return items.map(doc => {
      const isExpanded = !!expandedDocs[doc.id];
      const isActive = activeDocId === doc.id;

      return (
        <React.Fragment key={doc.id}>
          <Box
            draggable
            onDragStart={(e) => handleDragStart(e, doc.id)}
            onDragOver={(e) => handleDragOver(e, doc.id)}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, doc.id)}
            onDragEnd={handleDragEnd}
            sx={{
              display: "flex", alignItems: "center",
              pl: `${depth * 8 + 4}px`,
              pr: 1.5,
              py: 0,
              mx: 1,
              my: 0,
              borderRadius: "4px",
              color: isActive ? "var(--primary-text-color)" : "text.secondary",
              backgroundColor: dragOverId === doc.id
                ? "color-mix(in srgb, var(--primary-color) 15%, transparent)"
                : isActive 
                  ? "color-mix(in srgb, var(--primary-color) 12%, transparent)" 
                  : "transparent",
              border: dragOverId === doc.id
                ? "1px dashed var(--primary-color)"
                : isActive 
                  ? "1px solid color-mix(in srgb, var(--primary-color) 25%, transparent)" 
                  : "1px solid transparent",
              "& .action-btn": { opacity: isMobile ? 1 : 0 },
              "&:focus-within .action-btn": { opacity: 1 },
              "&:hover": {
                color: isActive ? "var(--primary-text-color)" : "text.primary",
                backgroundColor: isActive 
                  ? "color-mix(in srgb, var(--primary-color) 18%, transparent)" 
                  : "color-mix(in srgb, var(--text-primary) 4%, transparent)",
                "& .action-btn": { opacity: 1 },
              },
              transition: "all 0.15s ease",
              minHeight: 28,
            }}
          >
            <ListItemIcon sx={{ minWidth: "auto", color: "inherit", mr: "4px", display: "flex", alignItems: "center" }}>
              {doc.isFolder ? (
                <IconButton aria-label={(isExpanded ? "Collapse " : "Expand ") + doc.title} aria-expanded={isExpanded}
                  onClick={(e) => toggleExpand(doc.id, e)} 
                  sx={{
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    p: 0,
                    borderRadius: 0.5,
                    color: "var(--text-secondary)",
                    "&:hover": { backgroundColor: "action.hover", color: "text.primary" }
                  }}
                >
                  {isExpanded ? <ChevronDown size={12} style={{ flexShrink: 0 }} /> : <ChevronRight size={12} style={{ flexShrink: 0 }} />}
                </IconButton>
              ) : (
                <Box sx={{ width: 12 }} />
              )}
            </ListItemIcon>
            
            <ListItemButton component="a" href={basePath + "/docs/" + doc.id}
              aria-current={isActive ? "page" : undefined}
              sx={{ minWidth: 0, p: 0, color: "inherit" }}
              onClick={e => {
                if (e.ctrlKey || e.shiftKey || e.metaKey || e.altKey) return;
                e.preventDefault();
                onSelectDoc(doc.id);
              }}>
            <ListItemText
              primary={
                <Typography 
                  noWrap 
                  sx={{ 
                    fontSize: "13px", 
                    fontWeight: isActive ? 600 : 500,
                    fontFamily: "var(--font-sans)"
                  }}
                >
                  {doc.title}
                </Typography>
              }
            />

            </ListItemButton>
            {/* Hover Actions */}
            <Box className="action-btn" sx={{ display: "flex", alignItems: "center", gap: 0.25, transition: "all 0.15s ease" }}>
              <Tooltip title="Add sub-page" placement="top" arrow>
                <IconButton
                  size="small" aria-label={"Add sub-page to " + doc.title}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddDoc(doc.id, true);
                  }}
                  sx={{ p: 0.25, color: "text.secondary", "&:hover": { color: "primary.main" } }}
                >
                  <Plus size={12} />
                </IconButton>
              </Tooltip>
            </Box>
          </Box>

          {doc.isFolder && doc.children && (
            <Collapse in={isExpanded} timeout="auto" unmountOnExit>
              <List component="div" disablePadding sx={{ mt: 0 }}>
                {renderDocTree(doc.children, depth + 1)}
              </List>
            </Collapse>
          )}
        </React.Fragment>
      );
    });
  };

  return (
    <Box 
      component="aside"
      aria-label="Workspace navigation"
      className="glass-sidebar"
      sx={{
        width: isMobile ? "100%" : width,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        flexShrink: 0,
        zIndex: isMobile ? 1200 : 10,
        position: "relative",
        left: 0,
        top: 0,
        borderRight: isMobile ? "none" : "1px solid var(--border-color)",
        backgroundColor: "var(--sidebar-color)",
        boxShadow: "none",
        "@media (max-width:899.95px)": { "& .MuiIconButton-root": { minWidth: 44, minHeight: 44 }, "& .MuiListItemButton-root": { minHeight: 44 } },
      }}
    >
      <Box component="nav" aria-label="My work" sx={{
        p: 1, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(112px, 100%), 1fr))", gap: 0.5,
      }}>
        {[
          {label:"Recents", icon:History}, {label:"Favorites", icon:Star},
          {label:"Tasks", icon:ListChecks}, {label:"Notifications", icon:Bell},
        ].map(({label, icon: Icon}) =>
          <Button size="small" key={label} href={"/my/" + label.toLowerCase()}
            onClick={e => {
              if (!onOpenQueue || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onOpenQueue("/my/" + label.toLowerCase());
            }} sx={{
              justifyContent: "flex-start", gap: 1, px: 1, fontWeight: 500,
              color: "var(--text-primary)", fontSize: "12.5px", minHeight: isMobile ? 44 : 32,
            }}>
            <Icon size={15} color="var(--text-secondary)" aria-hidden="true" />{label}
          </Button>)}
      </Box>
      {/* Active Project Switcher Header */}
      {selectedProjectId === null && activeTeam ? (
        <Box sx={{ p: 2, display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border-color)", mb: 2 }}>
          <Box 
            onClick={() => {
              if (activeTeam.id.startsWith("personal_")) {
                navigateTo("personal", null, null);
              } else {
                navigateTo(activeTeam.abbreviation || activeTeam.id, null, null);
              }
            }}
            sx={{ 
              display: "flex", 
              alignItems: "center", 
              gap: 1, 
              cursor: "pointer",
              flex: 1,
              minWidth: 0,
              "&:hover": { opacity: 0.85 }
            }}
          >
            <Avatar 
              src={authenticatedMediaUrl(activeTeam.logoUrl || undefined)}
              variant={activeTeam.logoUrl ? "square" : "circular"}
              sx={{ 
                width: 24, 
                height: 24, 
                color: activeTeam.id.startsWith("personal_") ? "var(--secondary-contrast)" : "var(--primary-contrast)",
                bgcolor: activeTeam.logoUrl ? "transparent" : (activeTeam.id.startsWith("personal_") ? "secondary.main" : "primary.main"), 
                fontSize: "10px", 
                fontWeight: 700,
                flexShrink: 0,
                "& img": { objectFit: "contain" }
              }}
            >
              {activeTeam.id.startsWith("personal_") ? <User size={12} /> : activeTeam.name.slice(0, 2).toUpperCase()}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography 
                noWrap
                sx={{ 
                  fontSize: "13px", 
                  fontWeight: 700, 
                  color: "text.primary", 
                  fontFamily: "var(--font-sans)",
                  lineHeight: 1.2
                }}
              >
                {activeTeam.name}
              </Typography>
              <Typography 
                variant="caption" 
                noWrap
                sx={{ 
                  fontSize: "9.5px", 
                  color: "var(--text-secondary)",
                  display: "block",
                  fontFamily: "var(--font-sans)",
                  lineHeight: 1.1
                }}
              >
                {activeTeam.id.startsWith("personal_") ? "Personal Space" : "Team Space"}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <IconButton 
              size="small" 
              aria-label="Switch space" onClick={handleOpenProjectMenu}
              sx={{ color: "text.secondary", "&:hover": { color: "text.primary" } }}
            >
              <MoreHorizontal size={14} />
            </IconButton>
            {isMobile && onCloseSidebar && (
              <IconButton 
                size="small" 
                onClick={onCloseSidebar}
                aria-label="Close workspace navigation"
                sx={{ color: "text.secondary", "&:hover": { color: "text.primary" } }}
              >
                <X size={16} />
              </IconButton>
            )}
          </Box>
        </Box>
      ) : activeProject ? (
        <Box sx={{ p: 2, display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border-color)", mb: 2 }}>
          <Box 
            onClick={() => {
              if (activeTeam && activeProject) {
                const url = `/teams/${activeTeam.abbreviation || activeTeam.id}/p/${activeProject.abbreviation || activeProject.id}`;
                window.history.pushState({}, "", url);
                window.dispatchEvent(new PopStateEvent("popstate"));
              }
            }}
            sx={{ 
              display: "flex", 
              alignItems: "center", 
              gap: 1, 
              cursor: "pointer",
              flex: 1,
              minWidth: 0,
              "&:hover": { opacity: 0.85 }
            }}
          >
            <Avatar 
              src={authenticatedMediaUrl(activeProject.logoUrl || undefined)}
              variant={activeProject.logoUrl ? "square" : "circular"}
              sx={{ 
                width: 24, 
                height: 24, 
                color: "var(--secondary-contrast)",
                bgcolor: activeProject.logoUrl ? "transparent" : "secondary.main", 
                fontSize: "11px", 
                fontWeight: 700,
                flexShrink: 0,
                "& img": { objectFit: "contain" }
              }}
            >
              {!activeProject.logoUrl && <Briefcase size={12} />}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography 
                noWrap
                sx={{ 
                  fontSize: "13px", 
                  fontWeight: 700, 
                  color: "text.primary", 
                  fontFamily: "var(--font-sans)",
                  lineHeight: 1.2
                }}
              >
                {activeProject.name}
              </Typography>
              <Typography 
                variant="caption" 
                noWrap
                sx={{ 
                  fontSize: "9.5px", 
                  color: "var(--text-secondary)",
                  display: "block",
                  fontFamily: "var(--font-sans)",
                  lineHeight: 1.1
                }}
              >
                Project Space
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <IconButton 
              size="small" 
              aria-label="Switch space" onClick={handleOpenProjectMenu}
              sx={{ color: "text.secondary", "&:hover": { color: "text.primary" } }}
            >
              <MoreHorizontal size={14} />
            </IconButton>
            {isMobile && onCloseSidebar && (
              <IconButton 
                size="small" 
                onClick={onCloseSidebar}
                aria-label="Close workspace navigation"
                sx={{ color: "text.secondary", "&:hover": { color: "text.primary" } }}
              >
                <X size={16} />
              </IconButton>
            )}
          </Box>
        </Box>
      ) : activeTeam ? (
        <Box sx={{ p: 2, display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border-color)", mb: 2 }}>
          <Box 
            onClick={() => {
              if (activeTeam.id.startsWith("personal_")) {
                navigateTo("personal", null, null);
              } else {
                navigateTo(activeTeam.abbreviation || activeTeam.id, null, null);
              }
            }}
            sx={{ 
              display: "flex", 
              alignItems: "center", 
              gap: 1, 
              cursor: "pointer",
              flex: 1,
              minWidth: 0,
              "&:hover": { opacity: 0.85 }
            }}
          >
            <Avatar 
              src={authenticatedMediaUrl(activeTeam.logoUrl || undefined)}
              variant={activeTeam.logoUrl ? "square" : "circular"}
              sx={{ 
                width: 24, 
                height: 24, 
                color: activeTeam.id.startsWith("personal_") ? "var(--secondary-contrast)" : "var(--primary-contrast)",
                bgcolor: activeTeam.logoUrl ? "transparent" : (activeTeam.id.startsWith("personal_") ? "secondary.main" : "primary.main"), 
                fontSize: "10px", 
                fontWeight: 700,
                flexShrink: 0,
                "& img": { objectFit: "contain" }
              }}
            >
              {activeTeam.id.startsWith("personal_") ? <User size={12} /> : activeTeam.name.slice(0, 2).toUpperCase()}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography 
                noWrap
                sx={{ 
                  fontSize: "13px", 
                  fontWeight: 700, 
                  color: "text.primary", 
                  fontFamily: "var(--font-sans)",
                  lineHeight: 1.2
                }}
              >
                {activeTeam.name}
              </Typography>
              <Typography 
                variant="caption" 
                noWrap
                sx={{ 
                  fontSize: "9.5px", 
                  color: "var(--text-secondary)",
                  display: "block",
                  fontFamily: "var(--font-sans)",
                  lineHeight: 1.1
                }}
              >
                {activeTeam.id.startsWith("personal_") ? "Personal Space" : "Team Space"}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <IconButton 
              size="small" 
              aria-label="Switch space" onClick={handleOpenProjectMenu}
              sx={{ color: "text.secondary", "&:hover": { color: "text.primary" } }}
            >
              <MoreHorizontal size={14} />
            </IconButton>
            {isMobile && onCloseSidebar && (
              <IconButton 
                size="small" 
                onClick={onCloseSidebar}
                aria-label="Close workspace navigation"
                sx={{ color: "text.secondary", "&:hover": { color: "text.primary" } }}
              >
                <X size={16} />
              </IconButton>
            )}
          </Box>
        </Box>
      ) : (
        <Box sx={{ p: 2, display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid var(--border-color)", mb: 2 }}>
          <Typography sx={{ fontSize: "13px", fontWeight: 600, color: "text.secondary", fontFamily: "var(--font-sans)" }}>
            Choose a space
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <IconButton size="small" aria-label="Switch space" onClick={handleOpenProjectMenu} sx={{ color: "text.secondary" }}>
              <MoreHorizontal size={14} />
            </IconButton>
            {isMobile && onCloseSidebar && (
              <IconButton size="small" onClick={onCloseSidebar}
                aria-label="Close workspace navigation" sx={{ color: "text.secondary" }}>
                <X size={16} />
              </IconButton>
            )}
          </Box>
        </Box>
      )}

      {/* Switch Project Menu Popover */}
      <Menu
        anchorEl={projectMenuAnchor}
        open={Boolean(projectMenuAnchor)}
        onClose={handleCloseProjectMenu}
        slotProps={{
          paper: {
            sx: {
              width: 250,
              mt: 0.5,
              maxHeight: "85vh",
            }
          }
        }}
      >
        {/* -- RECENT -- */}
        {recentSpaces.length > 0 && (
          <>
            <Typography variant="caption" sx={{ px: 2, py: 0.75, display: "block", color: "var(--text-secondary)", fontWeight: 700, fontSize: "9px", fontFamily: "var(--font-sans)", textTransform: "uppercase" }}>
              RECENT
            </Typography>
            {recentSpaces.map((space) => {
              const isSelected = space.type === "personal" 
                ? (selectedTeamId?.startsWith("personal_") && selectedProjectId === null)
                : space.type === "team"
                ? (selectedTeamId === space.id && selectedProjectId === null)
                : (selectedProjectId === space.id);

              return (
                <MenuItem
                  key={`recent-${space.id}`}
                  selected={isSelected}
                  onClick={() => {
                    if (space.type === "personal") {
                      navigateTo("personal", null, null);
                    } else if (space.type === "team") {
                      navigateTo(space.abbreviation || space.id, null, null);
                    } else {
                      navigateTo(space.teamAbbreviation || space.teamId || null, space.abbreviation || space.id, null);
                    }
                    handleCloseProjectMenu();
                  }}
                  sx={{
                    py: 0.75,
                    px: 2,
                    fontSize: "12px",
                    fontWeight: isSelected ? 600 : 500,
                    fontFamily: "var(--font-sans)",
                    color: isSelected ? "var(--primary-text-color)" : "text.primary",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between"
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    {space.type === "personal" ? (
                      <User size={12} style={{ color: isSelected ? "var(--primary-text-color)" : "inherit" }} />
                    ) : space.type === "team" ? (
                      <Users size={12} style={{ color: isSelected ? "var(--primary-text-color)" : "inherit" }} />
                    ) : (
                      <Briefcase size={12} style={{ color: isSelected ? "var(--primary-text-color)" : "inherit" }} />
                    )}
                    <Typography sx={{ fontSize: "12px", fontFamily: "var(--font-sans)", fontWeight: isSelected ? 600 : 500 }} noWrap>
                      {space.name}
                    </Typography>
                  </Box>
                  {isSelected && <Check size={12} style={{ color: "var(--primary-text-color)" }} />}
                </MenuItem>
              );
            })}
            <Divider sx={{ my: 0.5 }} />
          </>
        )}

        {/* -- Teams -- */}
        <Typography variant="caption" sx={{ px: 2, py: 0.75, display: "block", color: "var(--text-secondary)", fontWeight: 700, fontSize: "9px", fontFamily: "var(--font-sans)", textTransform: "uppercase" }}>
          Teams
        </Typography>
        {teams.filter(t => !t.id.startsWith("personal_")).map((t) => {
          const isTeamActive = selectedTeamId === t.id;
          const isTeamSelected = isTeamActive && selectedProjectId === null;
          const teamProjects = projects.filter(p => p.teamId === t.id);

          return (
            <React.Fragment key={t.id}>
              {/* Team Item */}
              <MenuItem
                selected={isTeamSelected}
                onClick={() => {
                  navigateTo(t.abbreviation || t.id, null, null);
                  handleCloseProjectMenu();
                }}
                sx={{
                  py: 0.75,
                  px: 2,
                  fontSize: "12.5px",
                  fontWeight: isTeamSelected ? 600 : 500,
                  fontFamily: "var(--font-sans)",
                  color: isTeamSelected ? "var(--primary-text-color)" : "text.primary",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between"
                }}
              >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Users size={12} style={{ color: isTeamSelected ? "var(--primary-text-color)" : "inherit" }} />
                  <Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)", fontWeight: isTeamSelected ? 700 : 600 }} noWrap>
                    {t.name}
                  </Typography>
                </Box>
                {isTeamSelected && <Check size={12} style={{ color: "var(--primary-text-color)" }} />}
              </MenuItem>

              {/* Projects under this Team */}
              {teamProjects.map((p) => {
                const isProjectSelected = selectedProjectId === p.id;
                return (
                  <MenuItem
                    key={p.id}
                    selected={isProjectSelected}
                    onClick={() => {
                      navigateTo(t.abbreviation || t.id, p.abbreviation || p.id, null);
                      handleCloseProjectMenu();
                    }}
                    sx={{
                      py: 0.75,
                      pl: 4, // Indent projects under team
                      pr: 2,
                      fontSize: "12px",
                      fontWeight: isProjectSelected ? 600 : 500,
                      fontFamily: "var(--font-sans)",
                      color: isProjectSelected ? "var(--primary-text-color)" : "text.secondary",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between"
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Briefcase size={10} style={{ color: isProjectSelected ? "var(--primary-text-color)" : "inherit" }} />
                      <Typography sx={{ fontSize: "12px", fontFamily: "var(--font-sans)", fontWeight: isProjectSelected ? 600 : 500 }} noWrap>
                        {p.name}
                      </Typography>
                    </Box>
                    {isProjectSelected && <Check size={10} style={{ color: "var(--primary-text-color)" }} />}
                  </MenuItem>
                );
              })}
            </React.Fragment>
          );
        })}
        <Divider sx={{ my: 0.5 }} />

        {/* -- Personal -- */}
        <Typography variant="caption" sx={{ px: 2, py: 0.75, display: "block", color: "var(--text-secondary)", fontWeight: 700, fontSize: "9px", fontFamily: "var(--font-sans)", textTransform: "uppercase" }}>
          Personal
        </Typography>
        {(() => {
          const isPersonalSelected = selectedTeamId?.startsWith("personal_") && selectedProjectId === null;
          return (
            <MenuItem
              selected={isPersonalSelected}
              onClick={() => {
                navigateTo("personal", null, null);
                handleCloseProjectMenu();
              }}
              sx={{
                py: 0.75,
                px: 2,
                fontSize: "12.5px",
                fontWeight: isPersonalSelected ? 600 : 500,
                fontFamily: "var(--font-sans)",
                color: isPersonalSelected ? "var(--primary-text-color)" : "text.primary",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between"
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <User size={12} style={{ color: isPersonalSelected ? "var(--primary-text-color)" : "inherit" }} />
                <Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)", fontWeight: isPersonalSelected ? 700 : 600 }} noWrap>
                  Personal Space
                </Typography>
              </Box>
              {isPersonalSelected && <Check size={12} style={{ color: "var(--primary-text-color)" }} />}
            </MenuItem>
          );
        })()}
        <Divider sx={{ my: 0.5 }} />

        {/* Create Team or Project */}
        <MenuItem
          onClick={() => {
            onOpenCreateSpace();
            handleCloseProjectMenu();
          }}
          sx={{
            py: 0.75,
            px: 2,
            fontSize: "12.5px",
            fontFamily: "var(--font-sans)",
            color: "text.primary",
          }}
        >
          <ListItemIcon sx={{ minWidth: 24 }}>
            <Plus size={12} />
          </ListItemIcon>
          <ListItemText primary={<Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)" }}>Create Team or Project</Typography>} />
        </MenuItem>

        {/* Settings options contextually */}
        {selectedTeamId && !selectedTeamId.startsWith("personal_") && selectedProjectId === null && (
          <MenuItem
            onClick={() => {
              const team = teams.find(t => t.id === selectedTeamId);
              if (team) {
                navigateTo(team.abbreviation || team.id, null, null, false, true);
              }
              handleCloseProjectMenu();
            }}
            sx={{
              py: 0.75,
              px: 2,
              fontSize: "12.5px",
              fontFamily: "var(--font-sans)",
            }}
          >
            <ListItemIcon sx={{ minWidth: 24 }}>
              <Settings size={12} />
            </ListItemIcon>
            <ListItemText primary={<Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)" }}>Team Settings</Typography>} />
          </MenuItem>
        )}

        {selectedProjectId && (
          <MenuItem
            onClick={() => {
              const team = teams.find(t => t.id === selectedTeamId);
              const proj = projects.find(p => p.id === selectedProjectId);
              if (team && proj) {
                navigateTo(team.abbreviation || team.id, proj.abbreviation || proj.id, null, true);
              }
              handleCloseProjectMenu();
            }}
            sx={{
              py: 0.75,
              px: 2,
              fontSize: "12.5px",
              fontFamily: "var(--font-sans)",
            }}
          >
            <ListItemIcon sx={{ minWidth: 24 }}>
              <Settings size={12} />
            </ListItemIcon>
            <ListItemText primary={<Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)" }}>Project Settings</Typography>} />
          </MenuItem>
        )}

        {selectedTeamId?.startsWith("personal_") && (
          <MenuItem
            onClick={() => {
              navigateTo("personal", null, null, true);
              handleCloseProjectMenu();
            }}
            sx={{
              py: 0.75,
              px: 2,
              fontSize: "12.5px",
              fontFamily: "var(--font-sans)",
            }}
          >
            <ListItemIcon sx={{ minWidth: 24 }}>
              <Settings size={12} />
            </ListItemIcon>
            <ListItemText primary={<Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)" }}>Personal Settings</Typography>} />
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            if (selectedTeamId?.startsWith("personal_")) {
              navigateTo("personal", null, null, false, false, false, false, false, false, false, false, true);
            } else if (selectedProjectId) {
              const team = teams.find(t => t.id === selectedTeamId);
              const proj = projects.find(p => p.id === selectedProjectId);
              if (team && proj) {
                navigateTo(team.abbreviation || team.id, proj.abbreviation || proj.id, null, false, false, false, false, false, false, false, false, true);
              }
            } else if (selectedTeamId) {
              const team = teams.find(t => t.id === selectedTeamId);
              if (team) {
                navigateTo(team.abbreviation || team.id, null, null, false, false, false, false, false, false, false, false, true);
              }
            }
            handleCloseProjectMenu();
          }}
          sx={{
            py: 0.75,
            px: 2,
            fontSize: "12.5px",
            fontFamily: "var(--font-sans)",
          }}
        >
          <ListItemIcon sx={{ minWidth: 24 }}>
            <Image size={12} />
          </ListItemIcon>
          <ListItemText primary={<Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)" }}>Image Library</Typography>} />
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (selectedTeamId?.startsWith("personal_")) {
              navigateTo("personal", null, null, false, false, false, false, false, false, false, false, false, true);
            } else if (selectedProjectId) {
              const team = teams.find(t => t.id === selectedTeamId);
              const proj = projects.find(p => p.id === selectedProjectId);
              if (team && proj) {
                navigateTo(team.abbreviation || team.id, proj.abbreviation || proj.id, null, false, false, false, false, false, false, false, false, false, true);
              }
            } else if (selectedTeamId) {
              const team = teams.find(t => t.id === selectedTeamId);
              if (team) {
                navigateTo(team.abbreviation || team.id, null, null, false, false, false, false, false, false, false, false, false, true);
              }
            }
            handleCloseProjectMenu();
          }}
          sx={{
            py: 0.75,
            px: 2,
            fontSize: "12.5px",
            fontFamily: "var(--font-sans)",
          }}
        >
          <ListItemIcon sx={{ minWidth: 24 }}>
            <Grid size={12} />
          </ListItemIcon>
          <ListItemText primary={<Typography sx={{ fontSize: "12.5px", fontFamily: "var(--font-sans)" }}>Template Library</Typography>} />
        </MenuItem>
      </Menu>

      {/* Split Create Button */}
      <Box 
        sx={{ 
          px: 2, 
          mb: 2,
          display: "flex",
          alignItems: "center",
          gap: 0.5
        }}
      >
        <Button
          variant="text"
          size="small"
          onClick={() => {
            onAddDoc(undefined, false);
          }}
          startIcon={<PostAdd sx={{ fontSize: 16 }} />}
          sx={{ 
            textTransform: "none", 
            fontWeight: 600,
            fontSize: "13px",
            fontFamily: "var(--font-sans)",
            color: "var(--primary-text-color)",
            p: 0,
            minWidth: "auto",
            justifyContent: "flex-start",
            backgroundColor: "transparent",
            "&:hover": {
              backgroundColor: "transparent",
              textDecoration: "underline",
              color: "var(--accent-purple-hover)",
            },
            "&.Mui-disabled": {
              color: "var(--text-secondary)",
              opacity: 0.5,
            }
          }}
        >
          Create page
        </Button>
        <IconButton
          size="small"
          disabled={!selectedTeamId}
          aria-label="Page templates" onClick={handleOpenTemplates}
          sx={{ 
            p: 0.25,
            color: "var(--primary-text-color)",
            backgroundColor: "transparent",
            "&:hover": {
              backgroundColor: "transparent",
              color: "var(--accent-purple-hover)",
            },
            "&.Mui-disabled": {
              color: "var(--text-secondary)",
              opacity: 0.5,
            }
          }}
        >
          <ChevronDown size={14} />
        </IconButton>
      </Box>
      <Menu
        anchorEl={templateMenuAnchor}
        open={Boolean(templateMenuAnchor)}
        onClose={handleCloseTemplates}
        slotProps={{
          paper: {
            sx: {
              width: 180,
              mt: 0.5,
            }
          }
        }}
      >
        <MenuItem
          onClick={() => {
            handleCloseTemplates();
            setImportDialogOpen(true);
          }}
          sx={{ fontSize: "12px", fontFamily: "var(--font-sans)" }}
        >
          <ListItemIcon sx={{ minWidth: 24 }}><FileUp size={12} /></ListItemIcon>
          <ListItemText primary={<Typography sx={{ fontSize: "12px", fontFamily: "var(--font-sans)" }}>Import Hierarchy</Typography>} />
        </MenuItem>

        <MenuItem
          onClick={() => {
            handleCloseTemplates();
            const input = document.createElement("input");
            input.type = "file";
            input.accept = ".md,.markdown,text/markdown,text/plain";
            input.onchange = (e: any) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = (evt) => {
                const text = evt.target?.result as string;
                let title = file.name.replace(/\.md$/, "");
                let markdownContent = text;
                
                const lines = text.split('\n');
                const firstH1Index = lines.findIndex(line => line.startsWith('# '));
                if (firstH1Index !== -1) {
                  title = lines[firstH1Index].substring(2).trim();
                  lines.splice(firstH1Index, 1);
                  markdownContent = lines.join('\n');
                }
                
                if (onImportMarkdown) {
                  const isDoc = activeDocId && activeDocId !== selectedProjectId && activeDocId !== selectedTeamId;
                  onImportMarkdown(isDoc ? activeDocId : undefined, title, markdownContent);
                }
              };
              reader.readAsText(file);
            };
            input.click();
          }}
          sx={{ fontSize: "12px", fontFamily: "var(--font-sans)" }}
        >
          <ListItemIcon sx={{ minWidth: 24 }}><FileText size={12} /></ListItemIcon>
          <ListItemText primary={<Typography sx={{ fontSize: "12px", fontFamily: "var(--font-sans)" }}>Import Markdown File</Typography>} />
        </MenuItem>

        <MenuItem onClick={() => {
          handleCloseTemplates();
          onAddDoc(undefined, false);
        }} sx={{ fontSize: "12px", fontFamily: "var(--font-sans)" }}>
          <ListItemIcon sx={{ minWidth: 24 }}><Grid size={12} /></ListItemIcon>
          <ListItemText primary={<Typography sx={{ fontSize: "12px", fontFamily: "var(--font-sans)" }}>Open Template Gallery</Typography>} />
        </MenuItem>
      </Menu>

      {/* Documents Page Tree */}
      <Box sx={{ flex: 1, overflowY: "auto", pb: 2 }} className="scrollbar-thin">
        {draggedId && (
          <Box
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverId("root");
            }}
            onDragLeave={handleDragLeave}
            onDrop={(e) => handleDrop(e, null)}
            sx={{
              mx: 2,
              my: 1,
              py: 1,
              border: "1.5px dashed",
              borderColor: dragOverId === "root" ? "primary.main" : "rgba(255, 255, 255, 0.08)",
              borderRadius: "6px",
              backgroundColor: dragOverId === "root" ? "color-mix(in srgb, var(--primary-color) 8%, transparent)" : "transparent",
              textAlign: "center",
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <Typography variant="caption" sx={{ color: dragOverId === "root" ? "primary.light" : "text.secondary", fontWeight: 600, fontSize: "11px" }}>
              Drop here to move to Top Level (Root)
            </Typography>
          </Box>
        )}
        <List component="div" disablePadding sx={{ display: "flex", flexDirection: "column", gap: 0 }}>
          {retryTree && <Box role="alert" sx={{ px: 2 }}>Could not refresh pages. <Button onClick={retryTree}>Retry</Button></Box>}
          {loadingTree ? "Loading pages…" : retryTree && !documents.length ? null : !selectedTeamId ? (
            <Typography variant="caption" sx={{ px: 3, py: 4, display: "block", textAlign: "center", color: "var(--text-secondary)", fontFamily: "var(--font-sans)" }}>
              Select a space to load pages.
            </Typography>
          ) : documents.length > 0 ? (
            renderDocTree(documents)
          ) : (
            <Typography variant="caption" sx={{ px: 3, py: 4, display: "block", textAlign: "center", color: "var(--text-secondary)", fontFamily: "var(--font-sans)" }}>
              No documents. Click 'Create' to start.
            </Typography>
          )}
        </List>
      </Box>

      {/* Global & Navigation Buttons */}
      <Divider sx={{ borderColor: "var(--border-color)", opacity: 0.5 }} />
      <Box sx={{ p: 1, display: "flex", flexDirection: "column", gap: 0.5 }}>
        {/* Trash Button */}
        {selectedTeamId && (
          <ListItemButton
            onClick={() => {
              if (selectedTeamId) {
                const isPersonal = selectedTeamId.startsWith("personal_") || selectedTeamId === "personal";
                const teamArg = isPersonal ? "personal" : (activeTeam?.abbreviation || activeTeam?.id || selectedTeamId);
                const projectArg = isPersonal ? null : (activeProject?.abbreviation || activeProject?.id || selectedProjectId);
                navigateTo(teamArg, projectArg, null, false, false, false, false, false, true);
              }
            }}
            sx={{
              py: 0.75,
              px: 1.5,
              borderRadius: "6px",
              color: "text.secondary",
              "&:hover": {
                color: "var(--primary-color, #8b5cf6)",
                bgcolor: "action.hover",
              },
            }}
          >
            <ListItemIcon sx={{ minWidth: 28, color: "inherit" }}>
              <Trash2 size={16} />
            </ListItemIcon>
            <ListItemText
              primary={
                <Typography sx={{ fontSize: "13px", fontWeight: 600, fontFamily: "var(--font-sans)" }}>
                  Trash Bin
                </Typography>
              }
            />
          </ListItemButton>
        )}

        {/* My Mentions Button */}
        <ListItemButton
          onClick={() => {
            navigateTo(null, null, null, false, false, false, false, false, false, false, true);
          }}
          sx={{
            py: 0.75,
            px: 1.5,
            borderRadius: "6px",
            color: "text.secondary",
            "&:hover": {
              color: "var(--primary-color, #8b5cf6)",
              bgcolor: "action.hover",
            },
          }}
        >
          <ListItemIcon sx={{ minWidth: 28, color: "inherit" }}>
            <AtSign size={16} />
          </ListItemIcon>
          <ListItemText
            primary={
              <Typography sx={{ fontSize: "13px", fontWeight: 600, fontFamily: "var(--font-sans)" }}>
                My Mentions
              </Typography>
            }
          />
        </ListItemButton>
      </Box>

      {/* Import Hierarchy Dialog */}
      {importDialogOpen && selectedTeamId && (
        <ImportDialog
          open={importDialogOpen}
          onClose={() => setImportDialogOpen(false)}
          teamId={selectedTeamId}
          projectId={selectedProjectId}
          parentId={activeDocId}
          onImportSuccess={(newDocId) => {
            onSelectDoc(newDocId);
          }}
        />
      )}
      
      {/* Move Document Dialog */}
      {moveDialogOpen && moveDialogDocId && (
        <MovePageDialog
          open={moveDialogOpen}
          onClose={() => setMoveDialogOpen(false)}
          documentId={moveDialogDocId}
          documentTitle={moveDialogDocTitle}
          documents={documents}
          teams={teams}
          projects={projects}
          currentTeamId={selectedTeamId}
          currentProjectId={selectedProjectId}
          onConfirm={async (id, parentId, projectId, teamId) => {
            await onMoveDoc(id, parentId, projectId, teamId);
          }}
        />
      )}
    </Box>
  );
};
