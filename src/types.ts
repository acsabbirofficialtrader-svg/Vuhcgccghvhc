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

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  isGuest: boolean;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  pinned: boolean;
  archived: boolean;
  deletedAt: string | null;
  shareId: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount?: number;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  kind: 'image' | 'video' | 'audio' | 'document';
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  attachments: AttachmentMeta[];
  model: string | null;
  createdAt: string;
}

export interface FileItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  url: string;
  createdAt: string;
}

export interface MediaHistoryItem {
  id: string;
  action: string;
  prompt: string;
  inputUrl: string | null;
  outputUrl: string | null;
  inputFileId?: string | null;
  outputFileId?: string | null;
  params?: Record<string, unknown>;
  createdAt: string;
}

export interface SessionItem {
  id: string;
  userAgent: string;
  ipAddress: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export type ActiveView = 'chat' | 'builder' | 'images' | 'videos' | 'files' | 'settings' | 'profile';

export type BuilderTargetType = 'website' | 'android' | 'both';

export interface BuilderPromptSpec {
  projectName: string;
  targetType: BuilderTargetType;
  description: string;
  appType: string;
  designTheme: string;
  features: string;
  authRequired: boolean;
  databaseRequirement: string;
  backendRequirement: string;
  apiIntegration: string;
  additionalInstructions: string;
  androidAppName: string;
  androidPackageName: string;
  androidFramework: 'flutter' | 'react-native';
  androidIconColor: string;
  androidIconSymbol: string;
  quickMode?: boolean;
}

export interface BuilderFile {
  path: string;
  language: string;
  content: string;
  summary?: string;
}

export interface AndroidBuildConfig {
  appName: string;
  packageName: string;
  framework: 'flutter' | 'react-native';
  minSdk: number;
  targetSdk: number;
  versionName: string;
  versionCode: number;
  iconColor: string;
  iconSymbol: string;
  permissions: string[];
  dependencies: string[];
  buildInstructions: string;
  cloudBuildReady: boolean;
  lastValidatedAt?: string;
  validationReport?: string[];
}

export interface BuilderProject {
  id: string;
  name: string;
  targetType: BuilderTargetType;
  framework: string;
  appType: string;
  description: string;
  promptSpec: BuilderPromptSpec;
  planMarkdown: string;
  files: BuilderFile[];
  entryHtml: string;
  androidConfig: AndroidBuildConfig;
  publishSlug: string | null;
  publishStatus: 'draft' | 'building' | 'published' | 'failed';
  publishUrl: string;
  publishProvider: 'mafia-cloud' | 'vercel' | 'netlify';
  publishLog: string;
  status: 'planning' | 'generating' | 'ready' | 'error';
  currentVersion: number;
  runtimeData?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface BuilderProjectVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  label: string;
  promptUsed: string;
  planMarkdown: string;
  fileCount: number;
  createdAt: string;
}

export interface BuilderChatMessage {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  message: string;
  changedFiles: string[];
  createdAt: string;
}

export const CHAT_MODELS = [
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Mafia AI দ্রুত',
    labelEn: 'Mafia AI Fast',
    subtitleBn: 'দৈনন্দিন চ্যাট ও তাৎক্ষণিক দ্রুত উত্তর',
    subtitleEn: 'Everyday chat & instant replies',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Mafia AI স্মার্ট',
    labelEn: 'Mafia AI Smart',
    subtitleBn: 'সুষম বিশ্লেষণ ও স্পষ্ট সমাধান',
    subtitleEn: 'Balanced reasoning & clarity',
  },
  {
    id: 'gemini-4-neon',
    label: 'Mafia AI প্রজ্ঞা',
    labelEn: 'Mafia AI Deep',
    subtitleBn: 'গভীর চিন্তা ও জটিল বিশ্লেষণ',
    subtitleEn: 'Deep reasoning & analysis',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Mafia AI রিসার্চ',
    labelEn: 'Mafia AI Research',
    subtitleBn: 'বিস্তারিত গবেষণা ও প্রোগ্রামিং',
    subtitleEn: 'Detailed research & coding',
  },
] as const;
