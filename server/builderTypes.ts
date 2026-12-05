export type BuilderTargetType = 'website' | 'android' | 'both';

export type BuilderFramework =
  | 'web-multi'
  | 'react-vite'
  | 'fullstack-node'
  | 'flutter'
  | 'react-native';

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

export interface BuilderProjectRecord {
  id: string;
  user_id: string;
  name: string;
  target_type: BuilderTargetType;
  framework: string;
  app_type: string;
  description: string;
  prompt_spec_json: string;
  plan_markdown: string;
  files_json: string;
  entry_html: string;
  android_config_json: string;
  publish_slug: string | null;
  publish_status: string;
  publish_url: string;
  publish_provider: string;
  publish_log: string;
  status: string;
  current_version: number;
  runtime_data_json?: string;
  created_at: string;
  updated_at: string;
}

export interface BuilderProjectVersionRecord {
  id: string;
  project_id: string;
  user_id: string;
  version_number: number;
  label: string;
  prompt_used: string;
  plan_markdown: string;
  files_json: string;
  android_config_json: string;
  created_at: string;
}

export interface BuilderChatRecord {
  id: string;
  project_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  message: string;
  changed_files_json: string;
  created_at: string;
}
