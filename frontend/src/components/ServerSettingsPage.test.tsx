import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ServerSettingsPage } from './ServerSettingsPage';
import * as api from '../services/api';

// Mock the API calls
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual as any,
    downloadBackup: vi.fn().mockResolvedValue(new Blob(['dummy backup'])),
    downloadSyncExport: vi.fn().mockResolvedValue(new Blob(['dummy sync'])),
    restoreBackup: vi.fn().mockResolvedValue({ message: 'Success' }),
    importSyncPackage: vi.fn().mockResolvedValue({ message: 'Success' }),
  };
});

// Mock child components
vi.mock('./ThemeSelector', () => ({
  ThemeSelector: () => <div data-testid="mock-theme-selector" />
}));
vi.mock('./LogoSelector', () => ({
  LogoSelector: () => <div data-testid="mock-logo-selector" />
}));

// Mock window.URL
global.URL.createObjectURL = vi.fn();
global.URL.revokeObjectURL = vi.fn();

describe('ServerSettingsPage', () => {
  const mockOnSave = vi.fn();
  const mockOnSaveSettings = vi.fn().mockResolvedValue(undefined);
  const mockOnBack = vi.fn();
  const mockShowToast = vi.fn();

  const defaultProps = {
    currentTheme: {
      id: 'theme_1',
      name: 'Default Theme',
      isDefault: true,
      logoUrl: 'http://example.com/logo.png',
      lightMode: {
        primary: '#000000',
        secondary: '#000000',
        background: '#000000',
        paper: '#000000',
        textPrimary: '#000000',
        textSecondary: '#000000',
        border: '#000000',
        accent: '#000000'
      },
      darkMode: {
        primary: '#ffffff',
        secondary: '#ffffff',
        background: '#ffffff',
        paper: '#ffffff',
        textPrimary: '#ffffff',
        textSecondary: '#ffffff',
        border: '#ffffff',
        accent: '#ffffff'
      }
    },
    systemSettings: {
      auditRetentionPolicy: '30days',
      auditRetentionCustomDays: 30,
      auditLogDestination: 'postgres',
      trashRetentionPolicy: 'forever',
      trashRetentionCustomDays: 30,
      welcomeTitle: 'Custom Welcome',
      welcomeText: 'Custom text',
      authLogoUrl: '',
      authLogoSize: 'Medium',
      authLegalDisclaimer: '',
      authLoginButtonText: 'Log In',
      aiRateLimit: 20,
      asposeEnabled: true,
      asposeLicense: ''
    },
    onSave: mockOnSave,
    onSaveSettings: mockOnSaveSettings,
    onBack: mockOnBack,
    showToast: mockShowToast,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders correctly and populates form from props', () => {
    render(<ServerSettingsPage {...defaultProps} />);
    
    expect(screen.getByText('Server Settings')).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    
    // Check General section values
    expect(screen.getByDisplayValue('Default Theme')).toBeInTheDocument(); // Name is populated from currentTheme.name
    expect(screen.getByDisplayValue('20')).toBeInTheDocument(); // AI Rate Limit
  });

  it('renders the route-selected retention section', () => {
    render(<ServerSettingsPage {...defaultProps} section="retention" />);

    expect(screen.getByText('Audit Log Retention Policy')).toBeInTheDocument();
    expect(screen.getByText('Trash Bin Pruning Policy')).toBeInTheDocument();
  });

  it('submits correctly when Save Changes is clicked', async () => {
    render(<ServerSettingsPage {...defaultProps} />);
    
    // Modify a value
    const nameInput = screen.getByDisplayValue('Default Theme');
    fireEvent.change(nameInput, { target: { value: 'New Branding Name' } });
    
    // Click Save
    fireEvent.click(screen.getByText('Save Changes'));
    
    await waitFor(() => {
      expect(mockOnSave).toHaveBeenCalledWith(
        'New Branding Name',
        'http://example.com/logo.png', // from LogoSelector default mock prop, wait, the mock doesn't update it, but the state holds it
        expect.any(Object),
        expect.any(Object)
      );
      
      expect(mockOnSaveSettings).not.toHaveBeenCalled();
      expect(mockShowToast).toHaveBeenCalledWith('Server settings saved successfully', 'success');
    });
  });

  it("saves space overrides separately from provider credentials and respects parent blocks", async () => {
    render(<ServerSettingsPage {...defaultProps} section="ai"
      teams={[{id:"eng",name:"Engineering"}]}
      projects={[{id:"run",name:"Runbooks",teamId:"eng",abbreviation:"RB",logoUrl:"",description:""}]} />);
    const scope=screen.getByLabelText("Settings scope");
    const choices = () => Array.from((screen.getByLabelText("Writing assistant") as HTMLSelectElement).options, o => o.text);
    expect(choices()).toEqual(["On", "Off", "Blocked"]);
    fireEvent.change(screen.getByLabelText("Writing assistant"),{target:{value:"block"}});
    fireEvent.change(scope,{target:{value:"team:eng"}});
    expect(choices()).toEqual(["Inherit (blocked)", "On", "Off", "Blocked"]);
    expect(screen.getByLabelText("Writing assistant")).toBeDisabled();
    expect(screen.getByLabelText("Writing assistant")).toHaveDisplayValue("Blocked");
    fireEvent.change(screen.getByLabelText("Page and bulk reviews"),{target:{value:"on"}});
    fireEvent.change(scope,{target:{value:"project:run"}});
    expect(screen.getByLabelText("Page and bulk reviews")).toHaveDisplayValue("Inherit (on)");
    fireEvent.change(screen.getByLabelText("Page and bulk reviews"),{target:{value:"off"}});
    fireEvent.click(screen.getByText("Save Changes"));
    await waitFor(()=>expect(mockOnSaveSettings).toHaveBeenCalledWith({aiCapabilities:{
      server:{assistant:"block"},"team:eng":{reviews:"on"},"project:run":{reviews:"off"}
    }}));
  });

  it('submits a replacement OpenAI key without rendering a saved key', async () => {
    render(<ServerSettingsPage {...defaultProps} section="ai" systemSettings={{ ...defaultProps.systemSettings, openaiApiKeyConfigured: true, openaiBaseUrl: 'https://gateway.example/v1', openaiModel: 'gateway-model' }} />);

    expect(screen.queryByDisplayValue('sk-saved-secret')).not.toBeInTheDocument();
    const keyInput = screen.getByLabelText('Replace OpenAI API key');
    expect(keyInput).toHaveAttribute('type', 'password');
    fireEvent.change(keyInput, { target: { value: 'sk-new-secret' } });
    fireEvent.click(screen.getByText('Save Changes'));

    await waitFor(() => expect(mockOnSaveSettings).toHaveBeenCalledWith({ openaiApiKey: 'sk-new-secret' }));
    expect(mockOnSave).not.toHaveBeenCalled();
  });

  it('calls downloadBackup when Export Full Server Backup ZIP is clicked', async () => {
    render(<ServerSettingsPage {...defaultProps} section="backups" />);
    expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();

    const exportBtn = screen.getByText('Export Full Server Backup ZIP');
    
    await act(async () => {
      fireEvent.click(exportBtn);
    });
    
    expect(api.downloadBackup).toHaveBeenCalled();
  });

  it('identifies saved branding if the settings patch fails', async () => {
    mockOnSaveSettings.mockRejectedValueOnce(new Error('Offline'));
    render(<ServerSettingsPage {...defaultProps} />);
    fireEvent.change(screen.getByDisplayValue('Default Theme'), {target: {value: 'New name'}});
    fireEvent.change(screen.getByDisplayValue('20'), {target: {value: '24'}});
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.stringContaining('Branding saved.'), 'error'));
    expect(mockOnSaveSettings).toHaveBeenCalledWith({ aiRateLimit: 24 });
  });

  it('prevents duplicate saves while the current save is pending', async () => {
    let finishSave!: () => void;
    mockOnSave.mockReturnValueOnce(new Promise<void>((resolve) => { finishSave = resolve; }));
    render(<ServerSettingsPage {...defaultProps} />);
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue('Default Theme'), { target: { value: 'Changed name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Saving…' }));
    expect(mockOnSave).toHaveBeenCalledTimes(1);
    await act(async () => finishSave());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled());
  });
});
