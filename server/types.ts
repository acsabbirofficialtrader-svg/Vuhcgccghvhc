export type ThemeMode = 'light' | 'dark' | 'system';
export type FontSizeOption = 'small' | 'medium' | 'large';
export type MessageDensity = 'comfortable' | 'compact';
export type ResponseTone = 'balanced' | 'concise' | 'detailed' | 'technical';
export type VoiceName = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
export type UserGender = 'auto' | 'male' | 'female';
export type HonorificStyle = 'friendly' | 'formal';

export interface UserSettings {
  general: {
    language: 'auto' | 'en' | 'bn';
    defaultModel: string;
    timeZone: string;
    dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'relative';
    responsePreference: ResponseTone;
    customInstructions: string;
    userGender: UserGender;
    honorificStyle: HonorificStyle;
  };
  appearance: {
    theme: ThemeMode;
    fontSize: FontSizeOption;
    compactSidebar: boolean;
    showAvatars: boolean;
    showTimestamps: boolean;
  };
  chat: {
    enterToSend: boolean;
    saveHistory: boolean;
    memoryEnabled: boolean;
    streamingEnabled: boolean;
    messageDensity: MessageDensity;
    showCodeLineNumbers: boolean;
  };
  voice: {
    voiceName: VoiceName;
    speechSpeed: number;
    voiceVolume: number;
    microphoneId: string;
    audioOutputId: string;
    speechLanguage: 'auto' | 'bn' | 'en';
    liveTranscript: boolean;
    interruptionEnabled: boolean;
  };
  image: {
    defaultModel: 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1';
    quality: 'standard' | '1K' | '2K' | '4K';
    aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    autoSaveToLibrary: boolean;
  };
  video: {
    quality: '480p' | '720p' | '1080p';
    exportFormat: 'mp4' | 'webm' | 'mov';
    autoSubtitles: boolean;
    subtitleStyle: 'bottom-bar' | 'minimal' | 'bold';
  };
  privacy: {
    improveModelOptOut: boolean;
    sessionTimeoutDays: number;
    twoFactorNotice: boolean;
  };
  notifications: {
    desktopAlerts: boolean;
    soundEffects: boolean;
    usageAlerts: boolean;
    securityAlerts: boolean;
  };
}

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  avatar_url: string;
  is_guest: number;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  isGuest: boolean;
  createdAt: string;
}

export interface ConversationRecord {
  id: string;
  user_id: string;
  title: string;
  model: string;
  pinned: number;
  archived: number;
  deleted_at: string | null;
  share_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  kind: 'image' | 'video' | 'audio' | 'document';
}

export interface MessageRecord {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments_json: string;
  model: string | null;
  created_at: string;
}

export interface FileRecord {
  id: string;
  user_id: string;
  original_name: string;
  stored_name: string;
  mime_type: string;
  size_bytes: number;
  category: string;
  metadata_json: string;
  created_at: string;
}
