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

export interface FeelingActionItem {
  action: string;
  text: string;
  emoji: string;
  placeholder: string;
  isFeeling?: boolean;
}

export interface FeelingTypeItem {
  key: string;
  text: string;
  emoji: string;
}

/**
 * Exact Social-Node Nova publisher action list (`_publisher.ejs` -> `#feelings-menu`).
 */
export const POST_FEELING_ACTIONS: FeelingActionItem[] = [
  {
    action: 'Feeling',
    text: 'Feeling',
    emoji: '😊',
    placeholder: 'How are you feeling?',
    isFeeling: true,
  },
  {
    action: 'Watching',
    text: 'Watching',
    emoji: '🎬',
    placeholder: 'What are you watching?',
  },
  {
    action: 'Playing',
    text: 'Playing',
    emoji: '🎮',
    placeholder: 'What are you playing?',
  },
  {
    action: 'Listening to',
    text: 'Listening to',
    emoji: '🎧',
    placeholder: 'What are you listening to?',
  },
  {
    action: 'Reading',
    text: 'Reading',
    emoji: '📖',
    placeholder: 'What are you reading?',
  },
  {
    action: 'Traveling to',
    text: 'Traveling to',
    emoji: '✈️',
    placeholder: 'Where are you traveling?',
  },
  {
    action: 'Attending',
    text: 'Attending',
    emoji: '📅',
    placeholder: 'What are you attending?',
  },
  {
    action: 'Celebrating',
    text: 'Celebrating',
    emoji: '🎉',
    placeholder: 'What are you celebrating?',
  },
  {
    action: 'Drinking',
    text: 'Drinking',
    emoji: '☕',
    placeholder: 'What are you drinking?',
  },
  {
    action: 'Eating',
    text: 'Eating',
    emoji: '🍽️',
    placeholder: 'What are you eating?',
  },
  {
    action: 'Working on',
    text: 'Working on',
    emoji: '💻',
    placeholder: 'What are you working on?',
  },
  {
    action: 'Looking for',
    text: 'Looking for',
    emoji: '🔎',
    placeholder: 'What are you looking for?',
  },
];

/**
 * Exact Social-Node Nova feeling moods (`_publisher.ejs` -> `#feelings-types`).
 */
export const POST_FEELING_TYPES: FeelingTypeItem[] = [
  { key: 'happy', text: 'Happy', emoji: '😊' },
  { key: 'loved', text: 'Loved', emoji: '🥰' },
  { key: 'excited', text: 'Excited', emoji: '🤩' },
  { key: 'blessed', text: 'Blessed', emoji: '😇' },
  { key: 'grateful', text: 'Grateful', emoji: '🙏' },
  { key: 'motivated', text: 'Motivated', emoji: '🔥' },
  { key: 'proud', text: 'Proud', emoji: '🏆' },
  { key: 'celebrating', text: 'Celebrating', emoji: '🎉' },
  { key: 'strong', text: 'Strong', emoji: '💪' },
  { key: 'relaxed', text: 'Relaxed', emoji: '😌' },
  { key: 'thoughtful', text: 'Thoughtful', emoji: '🤔' },
  { key: 'confident', text: 'Confident', emoji: '😎' },
  { key: 'crazy', text: 'Crazy', emoji: '🤪' },
  { key: 'surprised', text: 'Surprised', emoji: '😮' },
  { key: 'sad', text: 'Sad', emoji: '😢' },
  { key: 'tired', text: 'Tired', emoji: '😴' },
];

export const POST_FEELING_OPTIONS: PostFeelingOption[] = [
  ...POST_FEELING_TYPES.map((f) => ({
    type: 'feeling' as const,
    label: f.text.toLowerCase(),
    emoji: f.emoji,
  })),
  ...POST_FEELING_ACTIONS.filter((a) => !a.isFeeling).map((a) => ({
    type: 'activity' as const,
    label: a.text,
    emoji: a.emoji,
  })),
];
