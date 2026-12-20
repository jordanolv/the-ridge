import { customEmoji } from '../shared/discord/custom-emojis';

export const emojis = {
  get levelUp(): string {
    return customEmoji('lvlUp', '⬆️');
  },
  
  // Statuts des suggestions
  pending: '⏳',
  approved: '✅',
  rejected: '❌',
  implemented: '🎉',
  
  // Réactions communes
  thumbsUp: '👍',
  thumbsDown: '👎',
  heart: '❤️',
  fire: '🔥',
  star: '⭐',
  
  // Interface
  success: '✅',
  error: '❌',
  warning: '⚠️',
  info: 'ℹ️',
  
  // Navigation
  next: '➡️',
  previous: '⬅️',
  refresh: '🔄',
  settings: '⚙️',
  
  // Fonctionnalités
  birthday: '🎂',
  gaming: '🎮',
  voice: '🔊',
  suggestion: '💡',
  form: '📝',
  channel: '#️⃣',
  category: '📁',
  
  // User profile
  party: '🎉',
  user: '👤',
  level: '⭐',
  exp: '✨',
  money: '💰'
};