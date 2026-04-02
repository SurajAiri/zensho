export const brandColors = {
  darkest: '#0D1F23',
  darker: '#132E35',
  dark: '#2D4A53',
  medium: '#69818D',
  light: '#AFB3B7',
  mediumDark: '#5A636A'
} as const

export const semanticColors = {
  background: 'var(--z-bg-base)',
  surface: 'var(--z-bg-surface)',
  elevated: 'var(--z-bg-elevated)',
  border: 'var(--z-border)',
  textPrimary: 'var(--z-text-primary)',
  textMuted: 'var(--z-text-muted)',
  success: 'var(--z-status-success)',
  warning: 'var(--z-status-warning)',
  danger: 'var(--z-status-danger)',
  info: 'var(--z-status-info)'
} as const

export type ProjectStatusTone = 'success' | 'warning' | 'danger' | 'info'

const statusToneMap: Record<string, ProjectStatusTone> = {
  // Project statuses
  created: 'info',
  processing_videos: 'warning',
  in_progress: 'warning',
  failed_assets: 'danger',   // display-only: project has failed video assets

  // Video statuses
  unprocessed: 'info',      // Never been through the pipeline — neutral
  queued: 'warning',        // In the processing queue — amber attention
  pre_processing: 'warning',
  transcribing: 'warning',
  rough_cutting: 'warning',
  completed: 'success',
  failed: 'danger'
}

export function getStatusTone(status: string): ProjectStatusTone {
  return statusToneMap[status] ?? 'info'
}
