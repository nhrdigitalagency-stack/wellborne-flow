export type MotionAspectRatio = '16:9' | '9:16';

export type EpisodeScope = 'employee' | 'admin';

export type EpisodeCategory =
  | 'demarrage'
  | 'taches'
  | 'missions'
  | 'routine'
  | 'communication'
  | 'admin_users'
  | 'admin_supervision'
  | 'admin_systeme';

export type SceneVisualType =
  | 'title_intro'
  | 'sidebar_overview'
  | 'pwa_install_flow'
  | 'task_creation_flow'
  | 'task_progress_board'
  | 'mission_color_states'
  | 'mission_accept_split'
  | 'daily_rhythm_timeline'
  | 'notification_stack'
  | 'messenger_flow'
  | 'attachment_share'
  | 'admin_users_panel'
  | 'validation_2step_flow'
  | 'calendar_grid_view'
  | 'reports_export_panel'
  | 'outro_checklist';

export interface MotionScene {
  id: string;
  label: string;
  durationSec: number;
  visualType: SceneVisualType;
  kicker: string;
  headline: string;
  body: string;
  voiceOver: string;
  accentHex: string;
  bullets?: string[];
}

export interface MotionEpisode {
  id: string;
  number: string;
  scope: EpisodeScope;
  title: string;
  shortTitle: string;
  summary: string;
  category: EpisodeCategory;
  audience: string;
  accentHex: string;
  thumbnailSceneIndex: number;
  thumbnailProgress: number;
  scenes: MotionScene[];
}

export interface ResolvedSceneAtTime {
  scene: MotionScene;
  sceneIndex: number;
  sceneStartSec: number;
  sceneElapsedSec: number;
  /** Progress between 0 and 1 inside the active scene */
  progress: number;
  totalDurationSec: number;
}
