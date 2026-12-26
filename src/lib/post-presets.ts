export interface PostBackgroundPreset {
  id: string;
  label: string;
  background: string;
  textColor: string;
}

export const POST_BACKGROUND_PRESETS: PostBackgroundPreset[] = [
  {
    id: 'sunset',
    label: 'Sunset',
    background: 'linear-gradient(135deg, #f97316 0%, #ec4899 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'ocean',
    label: 'Ocean',
    background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    background: 'linear-gradient(135deg, #10b981 0%, #0f766e 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    background: 'linear-gradient(135deg, #111827 0%, #374151 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'royal',
    label: 'Royal',
    background: 'linear-gradient(135deg, #7c3aed 0%, #4338ca 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'rose',
    label: 'Rose',
    background: 'linear-gradient(135deg, #e11d48 0%, #9f1239 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'amber',
    label: 'Amber',
    background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'slate',
    label: 'Warm Slate',
    background: 'linear-gradient(135deg, #334155 0%, #0f172a 100%)',
    textColor: '#ffffff',
  },
];

export function getPostBackgroundPreset(id?: string | null): PostBackgroundPreset | null {
  if (!id) return null;
  return POST_BACKGROUND_PRESETS.find((p) => p.id === id) || null;
}

export interface PostFeelingOption {
  type: 'feeling' | 'activity';
  label: string;
  emoji: string;
}

export const POST_FEELING_OPTIONS: PostFeelingOption[] = [
  { type: 'feeling', label: 'excited', emoji: '😄' },
  { type: 'feeling', label: 'grateful', emoji: '🙏' },
  { type: 'feeling', label: 'happy', emoji: '😊' },
  { type: 'feeling', label: 'motivated', emoji: '🔥' },
  { type: 'feeling', label: 'celebrating', emoji: '🎉' },
  { type: 'feeling', label: 'relaxed', emoji: '😌' },
  { type: 'feeling', label: 'thoughtful', emoji: '🤔' },
  { type: 'feeling', label: 'proud', emoji: '🏆' },
  { type: 'activity', label: 'Working on a project', emoji: '💻' },
  { type: 'activity', label: 'Listening to music', emoji: '🎧' },
  { type: 'activity', label: 'Watching a movie', emoji: '🎬' },
  { type: 'activity', label: 'Traveling', emoji: '✈️' },
  { type: 'activity', label: 'Reading', emoji: '📖' },
  { type: 'activity', label: 'Working out', emoji: '💪' },
];
