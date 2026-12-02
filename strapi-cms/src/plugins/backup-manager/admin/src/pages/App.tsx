import React, { useState } from 'react';
import { Box, Button, Divider, Main, Typography } from '@strapi/design-system';
import { Archive, Database, Download, Folder } from '@strapi/icons';
import { useIntl } from 'react-intl';
import { useTheme } from 'styled-components';
import '../styles.css';

type BackupType = 'database' | 'full' | 'uploads';
type DownloadState = { stage: 'preparing' | 'downloading'; progress: number | null };

const getAdminToken = () => {
  const persistedToken = window.localStorage.getItem('jwtToken');
  if (persistedToken) {
    try {
      return JSON.parse(persistedToken) as string;
    } catch {
      return persistedToken;
    }
  }

  return document.cookie
    .split('; ')
    .find((cookie) => cookie.startsWith('jwtToken='))
    ?.slice('jwtToken='.length) || '';
};

const downloadBackup = async (type: BackupType, onProgress: (state: DownloadState) => void) => {
  const token = getAdminToken();
  const response = await fetch(`/backup-manager/download/${type}`, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    const status = response.status;
    await response.json().catch(() => null);
    if (status === 401) throw new Error('backup-manager.error.auth');
    if (status === 403) throw new Error('backup-manager.error.permission');
    if (status === 409) throw new Error('backup-manager.error.busy');
    throw new Error('backup-manager.error.create');
  }

  const total = Number(response.headers.get('content-length'));
  const reader = response.body?.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;
  onProgress({ stage: 'downloading', progress: total > 0 ? 0 : null });

  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        onProgress({ stage: 'downloading', progress: total > 0 ? Math.min(100, Math.round((received / total) * 100)) : null });
      }
    }
  } else {
    chunks.push(await response.blob());
  }

  onProgress({ stage: 'downloading', progress: 100 });
  const blob = new Blob(chunks, { type: response.headers.get('content-type') || 'application/gzip' });
  const disposition = response.headers.get('content-disposition') || '';
  const fileName = disposition.match(/filename="?([^";]+)"?/i)?.[1] || `strapi-${type}-backup.tar.gz`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const App = () => {
  const { formatMessage } = useIntl();
  const theme = useTheme() as { colors: Record<string, string> };
  const themeStyle = {
    '--backup-manager-page-background': theme.colors.neutral100,
    '--backup-manager-surface': theme.colors.neutral0,
    '--backup-manager-border': theme.colors.neutral200,
    '--backup-manager-muted': theme.colors.neutral600,
    '--backup-manager-accent': theme.colors.primary600,
    '--backup-manager-accent-soft': theme.colors.primary100,
  } as React.CSSProperties;
  const [loading, setLoading] = useState<BackupType | null>(null);
  const [downloadState, setDownloadState] = useState<DownloadState | null>(null);
  const [error, setError] = useState('');

  const handleDownload = async (type: BackupType) => {
    setError('');
    setLoading(type);
    setDownloadState({ stage: 'preparing', progress: null });
    try {
      await downloadBackup(type, setDownloadState);
    } catch (reason) {
      console.error('[backup-manager] backup download failed', reason);
      setError(reason instanceof Error && reason.message.startsWith('backup-manager.error.') ? reason.message : 'backup-manager.error.create');
    } finally {
      setLoading(null);
      setDownloadState(null);
    }
  };

  return (
    <Main className="backup-manager-page" style={themeStyle}>
      <Box padding={8} className="backup-manager-hero">
        <Typography variant="beta" tag="h1">
          {formatMessage({ id: 'backup-manager.page.title', defaultMessage: 'Backup Management' })}
        </Typography>
        <Typography variant="epsilon" textColor="neutral600" marginTop={2}>
          {formatMessage({ id: 'backup-manager.page.description', defaultMessage: 'Create and download a backup of the current Strapi CMS.' })}
        </Typography>
      </Box>
      {error ? (
        <Box marginTop={4} padding={4} background="danger100">
          <Typography textColor="danger700">
            {error.startsWith('backup-manager.')
              ? formatMessage({ id: error, defaultMessage: 'Unable to create the backup.' })
              : error}
          </Typography>
        </Box>
      ) : null}
      {loading ? (
        <Box marginTop={4} padding={6} background="neutral0" className="backup-manager-progress" role="status" aria-live="polite">
          <Box className="backup-manager-progress__header">
            <Typography variant="delta">
              {formatMessage({ id: downloadState?.stage === 'preparing' ? 'backup-manager.progress.preparingTitle' : 'backup-manager.progress.title', defaultMessage: downloadState?.stage === 'preparing' ? 'Creating backup' : 'Downloading backup' })}
            </Typography>
            <Typography textColor="neutral600">
              {downloadState?.stage === 'preparing'
                ? formatMessage({ id: 'backup-manager.progress.preparing', defaultMessage: 'The server is creating the archive. This may take a few minutes…' })
                : formatMessage({ id: 'backup-manager.progress.downloadingUnknown', defaultMessage: 'Downloading backup…' })}
            </Typography>
          </Box>
          <Box marginTop={4} className="backup-manager-progress__bar">
            <div
              className={`backup-manager-progress__track${downloadState?.stage === 'preparing' || downloadState?.progress === null ? ' is-indeterminate' : ''}`}
              role="progressbar"
              aria-label={formatMessage({ id: 'backup-manager.progress.label', defaultMessage: 'Backup download progress' })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={downloadState?.stage === 'downloading' && downloadState.progress !== null ? downloadState.progress : undefined}
              aria-valuetext={downloadState?.stage === 'downloading' && downloadState.progress !== null ? `${downloadState.progress}%` : undefined}
            >
              <span style={{ width: downloadState?.stage === 'downloading' && downloadState.progress !== null ? `${downloadState.progress}%` : undefined }} />
            </div>
            {downloadState?.stage === 'downloading' && downloadState.progress !== null ? (
              <Typography variant="delta" className="backup-manager-progress__percentage">{downloadState.progress}%</Typography>
            ) : null}
          </Box>
        </Box>
      ) : null}
      <Box className="backup-manager-grid" marginTop={6}>
        {([
          { type: 'database' as const, Icon: Database, title: 'backup-manager.card.database.title', description: 'backup-manager.card.database.description', action: 'backup-manager.card.database.action' },
          { type: 'full' as const, Icon: Archive, title: 'backup-manager.card.full.title', description: 'backup-manager.card.full.description', action: 'backup-manager.card.full.action' },
          { type: 'uploads' as const, Icon: Folder, title: 'backup-manager.card.uploads.title', description: 'backup-manager.card.uploads.description', action: 'backup-manager.card.uploads.action' },
        ] as const).map((card) => (
          <Box key={card.type} padding={6} background="neutral0" className={`backup-manager-card backup-manager-card--${card.type}`}>
            <Box className="backup-manager-card__icon" aria-hidden="true"><card.Icon /></Box>
            <Typography variant="delta" tag="h2">{formatMessage({ id: card.title })}</Typography>
            <Typography textColor="neutral600" marginTop={2}>{formatMessage({ id: card.description })}</Typography>
            <Box marginTop={6} className="backup-manager-card__action">
              <Button startIcon={<Download />} loading={loading === card.type} disabled={Boolean(loading)} onClick={() => handleDownload(card.type)}>
                {formatMessage({ id: card.action })}
              </Button>
            </Box>
          </Box>
        ))}
      </Box>
      <Divider marginTop={6} />
    </Main>
  );
};

export default App;
