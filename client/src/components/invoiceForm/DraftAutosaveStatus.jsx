import React from 'react';
import { Alert, Box, Button, CircularProgress, Tooltip, Typography } from '@mui/material';
import {
    CloudDone as SavedIcon,
    CloudOff as OfflineIcon,
    EditNote as PendingIcon,
    ErrorOutlineOutlined as ErrorIcon
} from '@mui/icons-material';
import { AUTOSAVE_STATUS } from '../../hooks/useDraftAutosave';

const formatTime = (value) => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

const STATUS_VIEW = {
    [AUTOSAVE_STATUS.PENDING]: { icon: <PendingIcon sx={{ fontSize: 16 }} />, color: '#6b7280', text: () => 'Unsaved changes', tip: 'Your changes are saved as a draft a few seconds after you stop typing.' },
    [AUTOSAVE_STATUS.SAVING]: { icon: <CircularProgress size={12} thickness={5} sx={{ color: '#6b7280' }} />, color: '#6b7280', text: () => 'Saving…', tip: 'Saving your changes as a draft.' },
    [AUTOSAVE_STATUS.SAVED]: { icon: <SavedIcon sx={{ fontSize: 16 }} />, color: '#107c41', text: (status) => (status.at ? `Saved as draft · ${formatTime(status.at)}` : 'Saved as draft'), tip: 'Your entry is kept as a draft. It is also kept if you refresh, leave the page or close the browser.' },
    [AUTOSAVE_STATUS.OFFLINE]: { icon: <OfflineIcon sx={{ fontSize: 16 }} />, color: '#b45309', text: () => 'Not saved – offline', tip: 'No connection. Your entry is kept in this browser and saved as a draft when the connection is back.' },
    [AUTOSAVE_STATUS.ERROR]: { icon: <ErrorIcon sx={{ fontSize: 16 }} />, color: '#b91c1c', text: () => 'Not saved – will retry', tip: 'The draft could not be saved. Your entry is kept in this browser and saving is tried again.' },
    [AUTOSAVE_STATUS.CONFLICT]: { icon: <ErrorIcon sx={{ fontSize: 16 }} />, color: '#b91c1c', text: () => 'Not saved – draft changed by someone else', tip: 'Choose how to continue in the message below the header.' }
};

/** Small "Saved as draft · 10:42" / "Saving…" / "Not saved – offline" line for the page header. */
export function DraftAutosaveIndicator({ status }) {
    const view = STATUS_VIEW[status?.state];
    if (!view) return null;
    return (
        <Tooltip title={status.message || view.tip}>
            <Box role="status" aria-live="polite" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: view.color, px: 1, py: 0.25, whiteSpace: 'nowrap' }}>
                {view.icon}
                <Typography variant="caption" sx={{ fontWeight: 600, color: 'inherit' }}>{view.text(status)}</Typography>
            </Box>
        </Tooltip>
    );
}

/** "Your unfinished … was restored" with Discard. */
export function DraftRestoreNotice({ notice, onDiscard, onClose, discarding }) {
    if (!notice) return null;
    return (
        <Alert
            severity={notice.severity || 'info'}
            onClose={onClose}
            sx={{ mb: 1.5 }}
            action={notice.canDiscard ? (
                <Button color="inherit" size="small" onClick={onDiscard} disabled={discarding} sx={{ textTransform: 'none', fontWeight: 700 }}>
                    {discarding ? 'Discarding…' : 'Discard'}
                </Button>
            ) : null}
        >
            {notice.message}
        </Alert>
    );
}

/** A shared draft was saved by someone else since this page loaded it. */
export function DraftConflictNotice({ conflict, onReload, onKeepCopy, onOverwrite }) {
    if (!conflict) return null;
    const who = conflict.LastEditedByName || 'Another user';
    const when = conflict.UpdatedAt ? ` (${new Date(conflict.UpdatedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })})` : '';
    return (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>{who} changed this shared draft{when} while you were editing it.</Typography>
            <Typography variant="body2" sx={{ mb: 1 }}>Auto-save is paused so their changes are not overwritten. Your entry on this page is kept.</Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <Button size="small" variant="contained" onClick={onKeepCopy} sx={{ textTransform: 'none' }}>Keep mine as a new draft</Button>
                <Button size="small" variant="outlined" onClick={onReload} sx={{ textTransform: 'none' }}>Open their version</Button>
                <Button size="small" color="error" onClick={onOverwrite} sx={{ textTransform: 'none' }}>Overwrite with mine</Button>
            </Box>
        </Alert>
    );
}
