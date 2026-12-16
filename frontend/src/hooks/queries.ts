import { useQuery } from '@tanstack/react-query';
import {
  fetchTeams,
  fetchProjects,
  fetchDocuments,
  fetchSystemSettings,
  fetchUserPreferences,
} from '../services/api';
import type {
  Team,
  Project,
  Document,
  SystemSettings,
  UserPreference
} from '../services/api';

export const useTeams = (options?: { enabled?: boolean }) => {
  return useQuery<Team[]>({
    queryKey: ['teams'],
    queryFn: fetchTeams,
    enabled: options?.enabled !== false,
  });
};

export const useProjects = (teamId?: string, options?: { enabled?: boolean }) => {
  return useQuery<Project[]>({
    queryKey: ['projects', teamId],
    queryFn: () => fetchProjects(teamId || ''),
    enabled: !!teamId && options?.enabled !== false,
  });
};

export const useAllProjects = () => {
  return useQuery<Project[]>({
    queryKey: ['projects', 'all'],
    queryFn: () => fetchProjects('all'),
  });
};

export const useDocuments = (projectId?: string | null, teamId?: string | null) => {
  return useQuery<Document[]>({
    queryKey: ['documents', projectId ?? null, teamId ?? null],
    // A portal has no active document socket. Refresh it on return and
    // periodically while it remains visible in a separate browser.
    refetchOnWindowFocus: 'always',
    refetchInterval: 30000,
    queryFn: async () => (await fetchDocuments(projectId, teamId)) || [],
    enabled: !!projectId || !!teamId,
  });
};

export const useSystemSettings = (options?: { enabled?: boolean }) => {
  return useQuery<SystemSettings>({
    queryKey: ['systemSettings'],
    queryFn: fetchSystemSettings,
    enabled: options?.enabled !== false,
  });
};

export const useUserPreferences = (userId?: string) => {
  return useQuery<UserPreference | null>({
    queryKey: ['userPreferences', userId],
    queryFn: () => (userId ? fetchUserPreferences() : Promise.resolve(null)),
    enabled: !!userId,
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
  });
};
