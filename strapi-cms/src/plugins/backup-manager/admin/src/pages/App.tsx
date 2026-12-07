import React, { useEffect, useState } from 'react';
import { Box, Button, Main, Typography } from '@strapi/design-system';
import { useIntl } from 'react-intl';
import { useTheme } from 'styled-components';
import '../styles.css';

type BackupType = 'database' | 'full' | 'uploads';
type DownloadState = { type: BackupType; stage: 'preparing' | 'started' };
type IconName = 'database' | 'archive' | 'uploads' | 'download' | 'backup';

const iconPaths: Record<IconName, React.ReactNode> = {
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  archive: <><path d="M4 4h16v5H4z" /><path d="M6 9v11h12V9M10 13h4" /><path d="M4 4l1-2h14l1 2" /></>,
  uploads: <><path d="M3 7h7l2 2h9v10H3z" /><path d="M12 17V11m-3 3 3-3 3 3" /></>,
  download: <><path d="M12 3v12m-4-4 4 4 4-4" /><path d="M4 17v4h16v-4" /></>,
  backup: <><path d="M20 7v5h-5" /><path d="M4.9 9A8 8 0 0 1 19 6l1 1M4 17v-5h5" /><path d="M19.1 15A8 8 0 0 1 5 18l-1-1" /></>,
};

const Icon = ({ name, className = '' }: { name: IconName; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {iconPaths[name]}
  </svg>
);

const getAdminToken = () => {
  const persistedToken = window.localStorage.getItem('jwtToken');
  if (persistedToken) {
    try { return JSON.parse(persistedToken) as string; } catch { return persistedToken; }
  }
  return document.cookie.split('; ').find((cookie) => cookie.startsWith('jwtToken='))?.slice('jwtToken='.length) || '';
};

const prepareBackup = async (type: BackupType) => {
  const token = getAdminToken();
  const response = await fetch(`/backup-manager/prepare/${type}`, {
    method: 'POST',
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error('backup-manager.error.auth');
    if (response.status === 403) throw new Error('backup-manager.error.permission');
    if (response.status === 409) throw new Error('backup-manager.error.busy');
    throw new Error('backup-manager.error.create');
  }
  const payload = await response.json() as { ticket?: string };
  if (!payload.ticket) throw new Error('backup-manager.error.create');
  return payload.ticket;
};

export const App = () => {
  const { formatMessage } = useIntl();
  const theme = useTheme() as { colors: Record<string, string> };
  const themeStyle = {
    '--backup-manager-page-background': theme.colors.neutral100,
    '--backup-manager-surface': theme.colors.neutral0,
    '--backup-manager-border': theme.colors.neutral200,
    '--backup-manager-muted': theme.colors.neutral600,
    '--backup-manager-accent': '#0f766e',
    '--backup-manager-accent-soft': '#e6f4f1',
    '--backup-manager-accent-strong': '#115e59',
  } as React.CSSProperties;
  const [loading, setLoading] = useState<BackupType | null>(null);
  const [downloadState, setDownloadState] = useState<DownloadState | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (downloadState?.stage !== 'started') return undefined;
    const timer = window.setTimeout(() => {
      setDownloadState(null);
      setLoading(null);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [downloadState]);

  const handleDownload = async (type: BackupType) => {
    setError('');
    setLoading(type);
    setDownloadState({ type, stage: 'preparing' });
    try {
      const ticket = await prepareBackup(type);
      const link = document.createElement('a');
      link.href = `/backup-manager/download-ticket/${encodeURIComponent(ticket)}`;
      link.rel = 'noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setDownloadState({ type, stage: 'started' });
    } catch (reason) {
      console.error('[backup-manager] backup download failed', reason);
      setError(reason instanceof Error && reason.message.startsWith('backup-manager.error.') ? reason.message : 'backup-manager.error.create');
      setLoading(null);
      setDownloadState(null);
    }
  };

  const cards = [
    { type: 'database' as const, icon: 'database' as const, title: 'backup-manager.card.database.title', description: 'backup-manager.card.database.description', action: 'backup-manager.card.database.action' },
    { type: 'full' as const, icon: 'archive' as const, title: 'backup-manager.card.full.title', description: 'backup-manager.card.full.description', action: 'backup-manager.card.full.action' },
    { type: 'uploads' as const, icon: 'uploads' as const, title: 'backup-manager.card.uploads.title', description: 'backup-manager.card.uploads.description', action: 'backup-manager.card.uploads.action' },
  ];

  return (
    <Main className="backup-manager-page" style={themeStyle}>
      <Box className="backup-manager-hero">
        <Box className="backup-manager-hero__icon"><Icon name="backup" /></Box>
        <Box className="backup-manager-hero__copy">
          <Typography variant="beta" tag="h1">{formatMessage({ id: 'backup-manager.page.title', defaultMessage: 'Backup Management' })}</Typography>
          <Typography variant="epsilon" textColor="neutral600">{formatMessage({ id: 'backup-manager.page.description', defaultMessage: 'Create and download a backup of the current Strapi CMS.' })}</Typography>
        </Box>
      </Box>

      {error ? (
        <Box marginTop={4} padding={4} className="backup-manager-error" role="alert">
          <Typography textColor="danger700">{formatMessage({ id: error, defaultMessage: 'Unable to create the backup. Please try again.' })}</Typography>
        </Box>
      ) : null}

      {downloadState ? (
        <Box marginTop={4} padding={4} className={`backup-manager-progress backup-manager-progress--${downloadState.stage}`} role="status" aria-live="polite">
          <Box className="backup-manager-progress__icon"><Icon name={downloadState.stage === 'started' ? 'download' : 'archive'} /></Box>
          <Box className="backup-manager-progress__content">
            <Typography variant="delta">{formatMessage({ id: downloadState.stage === 'preparing' ? 'backup-manager.progress.preparingTitle' : 'backup-manager.progress.startedTitle' })}</Typography>
            <Typography variant="pi" textColor="neutral600">{formatMessage({ id: downloadState.stage === 'preparing' ? 'backup-manager.progress.preparing' : 'backup-manager.progress.started' })}</Typography>
            {downloadState.stage === 'preparing' ? <div className="backup-manager-progress__track" role="progressbar" aria-label={formatMessage({ id: 'backup-manager.progress.label' })}><span /></div> : null}
          </Box>
        </Box>
      ) : null}

      <Box className="backup-manager-grid">
        {cards.map((card) => (
          <Box key={card.type} padding={4} className={`backup-manager-card backup-manager-card--${card.type}`}>
            <Box className="backup-manager-card__heading">
              <Box className="backup-manager-card__icon"><Icon name={card.icon} /></Box>
              <Typography variant="delta" tag="h2">{formatMessage({ id: card.title })}</Typography>
            </Box>
            <Typography variant="pi" textColor="neutral600" className="backup-manager-card__description">{formatMessage({ id: card.description })}</Typography>
            <Box className="backup-manager-card__action">
              <Button variant="secondary" size="M" startIcon={<Icon name="download" />} loading={loading === card.type && downloadState?.stage === 'preparing'} disabled={Boolean(loading)} onClick={() => void handleDownload(card.type)}>
                {formatMessage({ id: card.action })}
              </Button>
            </Box>
          </Box>
        ))}
      </Box>
    </Main>
  );
};

export default App;
