import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ServerSettingsPage } from './ServerSettingsPage';
import * as api from '../services/api';

// Mock the API calls
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual as any,
    request: vi.fn(),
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

  it('shows saved status separately from unsaved input and guards the OpenAI test', async () => {
    const settings = defaultProps.systemSettings;
    const view = render(<ServerSettingsPage {...defaultProps} section="ai" />);
    const testButton = () => screen.getByRole('button', { name: 'Test OpenAI connection' });
    expect(screen.getByText('No OpenAI key')).toBeInTheDocument();
    expect(testButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText('OpenAI API key'), { target: { value: 'synthetic' } });
    expect(screen.getByText('No OpenAI key')).toBeInTheDocument();
    expect(screen.getByText(/New key entered/)).toBeInTheDocument();
    expect(testButton()).toBeDisabled();
    fireEvent.click(screen.getByText('Save Changes'));
    await waitFor(() => expect(mockOnSaveSettings).toHaveBeenCalledWith({ openaiApiKey: 'synthetic' }));
    view.rerender(<ServerSettingsPage {...defaultProps} section="ai" systemSettings={{
      ...settings, openaiApiKeyConfigured: true, openaiKeySource: 'saved',
    }} />);
    expect(screen.getByText('OpenAI key configured · Saved')).toBeInTheDocument();
    expect(screen.getByLabelText('Replace OpenAI API key')).toHaveValue('');
    vi.mocked(api.request).mockResolvedValueOnce({ interactive: 'OpenAI', usage: {} });
    fireEvent.click(testButton());
    expect(await screen.findByText('OpenAI connection successful.')).toBeInTheDocument();
    expect(api.request).toHaveBeenCalledWith('/api/admin/ai/test?provider=openai', { method: 'POST' });
    fireEvent.click(screen.getByLabelText(/Remove saved key/));
    expect(testButton()).toBeDisabled();
    expect(screen.queryByText('OpenAI connection successful.')).not.toBeInTheDocument();
    expect(screen.getByText(/Removal pending/)).toBeInTheDocument();
    view.rerender(<ServerSettingsPage {...defaultProps} section="ai" systemSettings={{
      ...settings, openaiApiKeyConfigured: true, openaiKeySource: 'environment',
    }} />);
    expect(screen.getByText('OpenAI key configured · Environment')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Remove saved key/)).not.toBeInTheDocument();
  });

  it('keeps a configured key visible while local policy blocks OpenAI tests', () => {
    render(<ServerSettingsPage {...defaultProps} section="ai" systemSettings={{
      ...defaultProps.systemSettings, openaiApiKeyConfigured: true, openaiKeySource: 'saved', aiPolicy: 'local',
    }} />);
    expect(screen.getByText('OpenAI key configured · Saved')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Test OpenAI connection' })).toBeDisabled();
    expect(screen.getByText(/OpenAI is inactive/)).toBeInTheDocument();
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
