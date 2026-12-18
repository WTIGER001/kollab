import { authenticatedMediaUrl } from "../services/api";
import React, { useEffect, useState } from "react";
import { 
  Box, 
  Typography, 
  TextField, 
  Button, 
  Avatar, 
  CircularProgress,
  Tabs,
  Tab,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Divider,
  IconButton
} from "@mui/material";
import { Save, ArrowLeft, Image, Users } from "lucide-react";
import { updateProjectSettings, fetchTeamUsers } from "../services/api";
import type { Project } from "../services/api";
import { TagsManager } from "./TagsManager";
import { IntegrationsManager } from "./IntegrationsManager";
import { UserAvatar } from "./UserAvatar";
import { LogoSelector } from "./LogoSelector";

interface ProjectSettingsViewProps {
  project: Project;
  teamAbbreviationOrId: string;
  onUpdateProject: (updatedProject: Project) => void;
  onBack: () => void;
  showToast: (message: string, severity: "success" | "error" | "info" | "warning") => void;
}

export const ProjectSettingsView: React.FC<ProjectSettingsViewProps> = ({
  project,
  teamAbbreviationOrId,
  onUpdateProject,
  onBack,
  showToast
}) => {
  const [name, setName] = useState(project.name);
  const [abbreviation, setAbbreviation] = useState(project.abbreviation || "");
  const [logoUrl, setLogoUrl] = useState(project.logoUrl || "");
  const [description, setDescription] = useState(project.description || "");
  const [saving, setSaving] = useState(false);
  const [tabValue, setTabValue] = useState(0);

  // Members list states
  const [members, setMembers] = useState<{ id: string; username: string }[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);

  useEffect(() => {
    setName(project.name);
    setAbbreviation(project.abbreviation || "");
    setLogoUrl(project.logoUrl || "");
    setDescription(project.description || "");

    if (project.teamId) {
      setLoadingMembers(true);
      fetchTeamUsers(project.teamId)
        .then(data => {
          setMembers(data);
          setLoadingMembers(false);
        })
        .catch(err => {
          console.error("Error loading team members for project:", err);
          setLoadingMembers(false);
        });
    } else {
      setMembers([]);
      setLoadingMembers(false);
    }
  }, [project]);

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast("Project name is required", "error");
      return;
    }
    if (!abbreviation.trim()) {
      showToast("Project abbreviation is required", "error");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateProjectSettings(project.id, name, logoUrl, abbreviation, description);
      onUpdateProject(updated);
      showToast("Project settings updated successfully", "success");
      // Update URL to match new abbreviation
      const newUrl = `/teams/${teamAbbreviationOrId}/p/${updated.abbreviation || updated.id}/_settings`;
      window.history.pushState({}, "", newUrl);
    } catch (err: any) {
      console.error("Failed to update project settings:", err);
      showToast(err.message || "Failed to update project settings", "error");
    } finally {
      setSaving(false);
    }
  };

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
      gap: 3
    }} className="scrollbar-thin">
      
      {/* Header */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
        <IconButton
          size="small"
          onClick={onBack}
          sx={{
            color: "text.secondary",
            border: "1px solid var(--border-color)",
            "&:hover": {
              borderColor: "primary.main",
              backgroundColor: "color-mix(in srgb, var(--primary-color) 8%, transparent)",
              color: "primary.main"
            }
          }}
        >
          <ArrowLeft size={16} />
        </IconButton>
        <Typography variant="h5" sx={{ fontWeight: 800, fontFamily: '"Outfit", sans-serif', color: "text.primary" }}>
          Settings: {project.name}
        </Typography>
      </Box>

      {/* Tabs Selector */}
      <Box sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Tabs 
          value={tabValue} 
          onChange={handleTabChange}
          sx={{
            "& .MuiTab-root": {
              textTransform: "none",
              fontFamily: '"Outfit", sans-serif',
              fontWeight: 600,
              fontSize: "13.5px",
              minWidth: 100
            }
          }}
        >
          <Tab label="General" />
          <Tab label="Members" />
          <Tab label="Tags" />
          <Tab label="Integrations" />
        </Tabs>
      </Box>

      {tabValue === 0 && (
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "8fr 4fr" }, gap: 4 }}>
          {/* Left Side: Settings Form */}
          <Box>
            <Box component="form" onSubmit={handleSave} sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <Typography variant="h6" sx={{ fontWeight: 700, fontFamily: '"Outfit", sans-serif', mb: 1 }}>
                General Details
              </Typography>
              
              <TextField
                label="Project Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                fullWidth
                required
                variant="outlined"
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: 2,
                    fontFamily: '"Outfit", sans-serif'
                  }
                }}
              />

              <TextField
                label="Project Abbreviation / Slug"
                value={abbreviation}
                onChange={(e) => setAbbreviation(e.target.value.toLowerCase().replace(/[^a-z0-9-_]/g, ""))}
                fullWidth
                required
                helperText="Used in URL paths (e.g. /teams/eng/wiki). Alphanumeric, hyphens and underscores only."
                variant="outlined"
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: 2,
                    fontFamily: '"Outfit", sans-serif'
                  }
                }}
              />

              <LogoSelector
                label="Project Logo (Optional)"
                value={logoUrl}
                onChange={setLogoUrl}
                scope="project"
                projectId={project.id}
              />

              <TextField
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                fullWidth
                multiline
                rows={4}
                variant="outlined"
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: 2,
                    fontFamily: '"Outfit", sans-serif'
                  }
                }}
              />

              <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={saving}
                  startIcon={saving ? <CircularProgress size={14} color="inherit" /> : <Save size={14} />}
                  sx={{
                    px: 3,
                    py: 1,
                    fontWeight: 700,
                    textTransform: "none",
                    fontFamily: '"Outfit", sans-serif',
                    borderRadius: 2
                  }}
                >
                  {saving ? "Saving..." : "Save Changes"}
                </Button>
              </Box>
            </Box>
          </Box>

          {/* Right Side: Logo Preview Card */}
          <Box>
            <Box sx={{ 
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 2
            }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "text.secondary", fontFamily: '"Outfit", sans-serif' }}>
                Project Logo Preview
              </Typography>
              <Avatar 
                src={authenticatedMediaUrl(logoUrl || undefined)}
                sx={{ 
                  width: 100, 
                  height: 100, 
                  bgcolor: "secondary.main", 
                  fontSize: "36px", 
                  fontWeight: 700,
                  border: "2px solid var(--border-color)",
                  boxShadow: "var(--shadow-premium)"
                }}
              >
                {name?.slice(0, 1).toUpperCase() || "P"}
              </Avatar>
              {!logoUrl && (
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, color: "text.disabled" }}>
                  <Image size={14} />
                  <Typography variant="caption">Using default fallback initials</Typography>
                </Box>
              )}
            </Box>
          </Box>
        </Box>
      )}

      {tabValue === 1 && (
        <Box sx={{ maxWidth: 650 }}>
          <Box sx={{ 
            display: "flex",
            flexDirection: "column",
            gap: 2
          }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Users size={18} style={{ color: "var(--accent-blue)" }} />
              <Typography variant="h6" sx={{ fontWeight: 700, fontFamily: '"Outfit", sans-serif' }}>
                Project Members ({members.length})
              </Typography>
            </Box>
            <Typography variant="caption" sx={{ color: "text.secondary", mt: -1, mb: 1 }}>
              Project members are inherited from the parent team space.
            </Typography>
            <Divider />

            {loadingMembers ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
                <CircularProgress size={24} />
              </Box>
            ) : members.length === 0 ? (
              <Box sx={{ p: 2, textAlign: "center", bgcolor: "rgba(0,0,0,0.02)", border: "1px dashed var(--border-color)", borderRadius: 2 }}>
                <Typography variant="body2" sx={{ fontSize: "13.5px", color: "text.secondary" }}>
                  No members found in the containing team space.
                </Typography>
              </Box>
            ) : (
              <List sx={{ maxHeight: 400, overflowY: "auto" }} className="scrollbar-thin">
                {members.map((member) => (
                  <ListItem key={member.id} disableGutters sx={{ py: 1 }}>
                    <ListItemAvatar sx={{ minWidth: 36 }}>
                      <UserAvatar
                        userId={member.id}
                        displayName={member.username}
                        sx={{ width: 28, height: 28, fontSize: "11px", fontWeight: 700 }}
                      />
                    </ListItemAvatar>
                    <ListItemText 
                      primary={
                        <Typography sx={{ fontSize: "13.5px", fontWeight: 600, color: "text.primary", fontFamily: '"Outfit", sans-serif' }}>
                          {member.username}
                        </Typography>
                      } 
                      secondary={
                        <Typography sx={{ fontSize: "11px", color: "text.disabled" }}>
                          Member
                        </Typography>
                      }
                    />
                  </ListItem>
                ))}
              </List>
            )}
          </Box>
        </Box>
      )}

      {tabValue === 2 && (
        <TagsManager />
      )}
      {tabValue === 3 && (
        <Box sx={{ p: 4, animation: "fadeIn 0.3s ease" }}>
          <IntegrationsManager scope="project" entityId={project.id} />
        </Box>
      )}
    </Box>
  );
};
