import type { AndroidBuildConfig, BuilderFile, BuilderPromptSpec } from './builderTypes.ts';

export function sanitizeProjectPath(rawPath: string): string {
  const normalized = rawPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');
  return normalized || 'index.html';
}

export function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return base || 'mafia-app';
}

export function buildAppIconSvg(appName: string, bgHex: string, symbol: string): string {
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(bgHex) ? bgHex : '#10A37F';
  const glyph = (symbol || appName || 'MA').trim().slice(0, 2).toUpperCase();
  const safeGlyph = glyph.replace(/[<>&"']/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="appBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${safeColor}" />
      <stop offset="55%" stop-color="#0F766E" />
      <stop offset="100%" stop-color="#090D16" />
    </linearGradient>
    <radialGradient id="appGlow" cx="28%" cy="22%" r="65%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.34" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="emblemStroke" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.95" />
      <stop offset="100%" stop-color="#A7F3D0" stop-opacity="0.85" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#appBg)" />
  <rect width="512" height="512" rx="116" fill="url(#appGlow)" />
  <rect x="26" y="26" width="460" height="460" rx="94" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="5" />
  <circle cx="256" cy="256" r="154" fill="rgba(5,8,15,0.26)" stroke="url(#emblemStroke)" stroke-width="4" stroke-opacity="0.45" />
  <polygon points="256,88 394,168 394,344 256,424 118,344 118,168" fill="none" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="5" stroke-linejoin="round" />
  <text x="256" y="290" text-anchor="middle" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="154" font-weight="800" fill="#FFFFFF" letter-spacing="-3">${safeGlyph}</text>
  <circle cx="384" cy="128" r="22" fill="#34D399" stroke="#FFFFFF" stroke-width="4" />
</svg>`;
}

export function ensureAndroidScaffolding(
  files: BuilderFile[],
  spec: BuilderPromptSpec,
  androidConfig: AndroidBuildConfig
): BuilderFile[] {
  const map = new Map<string, BuilderFile>();
  for (const f of files) {
    const clean = sanitizeProjectPath(f.path);
    map.set(clean, { ...f, path: clean });
  }

  const pkg = androidConfig.packageName || 'com.mafiaai.app';
  const appName = androidConfig.appName || spec.projectName || 'MafiaApp';
  const fw = androidConfig.framework || 'flutter';

  if (!map.has('assets/icon/app_icon.svg')) {
    map.set('assets/icon/app_icon.svg', {
      path: 'assets/icon/app_icon.svg',
      language: 'xml',
      summary: 'Real SVG brand & launcher vector icon',
      content: buildAppIconSvg(appName, androidConfig.iconColor, androidConfig.iconSymbol),
    });
  }

  if (!map.has('android/app/src/main/AndroidManifest.xml')) {
    const permissionsXml = (androidConfig.permissions || ['android.permission.INTERNET'])
      .map((p) => `    <uses-permission android:name="${p}" />`)
      .join('\n');
    map.set('android/app/src/main/AndroidManifest.xml', {
      path: 'android/app/src/main/AndroidManifest.xml',
      language: 'xml',
      summary: 'Android application manifest with package ID and permissions',
      content: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${pkg}">
${permissionsXml}

    <application
        android:label="${appName.replace(/"/g, '')}"
        android:name="\${applicationName}"
        android:icon="@mipmap/ic_launcher"
        android:usesCleartextTraffic="false">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTop"
            android:theme="@style/LaunchTheme"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|smallestScreenSize|locale|layoutDirection|fontScale|screenLayout|density|uiMode"
            android:hardwareAccelerated="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    });
  }

  if (!map.has('android/app/build.gradle')) {
    map.set('android/app/build.gradle', {
      path: 'android/app/build.gradle',
      language: 'groovy',
      summary: 'Android Gradle application configuration for APK & AAB builds',
      content: `plugins {
    id "com.android.application"
    id "kotlin-android"
}

android {
    namespace "${pkg}"
    compileSdk ${androidConfig.targetSdk || 35}

    defaultConfig {
        applicationId "${pkg}"
        minSdk ${androidConfig.minSdk || 24}
        targetSdk ${androidConfig.targetSdk || 35}
        versionCode ${androidConfig.versionCode || 1}
        versionName "${androidConfig.versionName || '1.0.0'}"
    }

    buildTypes {
        release {
            minifyEnabled true
            shrinkResources true
            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'
        }
    }
}
`,
    });
  }

  if (fw === 'flutter') {
    if (!map.has('pubspec.yaml')) {
      const slug = slugifyName(appName).replace(/-/g, '_');
      map.set('pubspec.yaml', {
        path: 'pubspec.yaml',
        language: 'yaml',
        summary: 'Flutter dependencies and assets specification',
        content: `name: ${slug}
description: ${spec.description.slice(0, 140).replace(/\n/g, ' ')}
publish_to: 'none'
version: ${androidConfig.versionName || '1.0.0'}+${androidConfig.versionCode || 1}

environment:
  sdk: ">=3.3.0 <4.0.0"

dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.2
  shared_preferences: ^2.3.2
  cupertino_icons: ^1.0.8

dev_dependencies:
  flutter_test:
    sdk: flutter
  flutter_lints: ^4.0.0

flutter:
  uses-material-design: true
  assets:
    - assets/icon/app_icon.svg
`,
      });
    }

    if (!map.has('.github/workflows/build-apk.yml')) {
      map.set('.github/workflows/build-apk.yml', {
        path: '.github/workflows/build-apk.yml',
        language: 'yaml',
        summary: 'Cloud CI workflow to compile release APK & AAB via GitHub Actions',
        content: `name: Build Android APK & AAB
on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: subosito/flutter-action@v2
        with:
          channel: 'stable'
      - run: flutter pub get
      - run: flutter build apk --release
      - run: flutter build appbundle --release
      - uses: actions/upload-artifact@v4
        with:
          name: ${slugifyName(appName)}-android-release
          path: |
            build/app/outputs/flutter-apk/app-release.apk
            build/app/outputs/bundle/release/app-release.aab
`,
      });
    }

    if (!map.has('codemagic.yaml')) {
      map.set('codemagic.yaml', {
        path: 'codemagic.yaml',
        language: 'yaml',
        summary: 'Codemagic Cloud Build configuration for instant APK/AAB export',
        content: `workflows:
  android-release:
    name: ${appName} Release Build
    instance_type: mac_mini_m2
    scripts:
      - flutter packages pub get
      - flutter build apk --release
      - flutter build appbundle --release
    artifacts:
      - build/**/outputs/**/*.apk
      - build/**/outputs/**/*.aab
`,
      });
    }
  } else {
    if (!map.has('.github/workflows/build-apk.yml')) {
      map.set('.github/workflows/build-apk.yml', {
        path: '.github/workflows/build-apk.yml',
        language: 'yaml',
        summary: 'Cloud CI workflow to compile React Native release APK & AAB',
        content: `name: Build React Native Android APK
on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - run: npm ci
      - run: cd android && chmod +x gradlew && ./gradlew assembleRelease bundleRelease
      - uses: actions/upload-artifact@v4
        with:
          name: ${slugifyName(appName)}-rn-apk
          path: |
            android/app/build/outputs/apk/release/*.apk
            android/app/build/outputs/bundle/release/*.aab
`,
      });
    }
  }

  // Ensure runnable Flutter / React Native entry source exists if omitted
  if (fw === 'flutter' && !Array.from(map.keys()).some((p) => p.endsWith('.dart'))) {
    const safeColorHex = (androidConfig.iconColor || '#10A37F').replace('#', '');
    map.set('lib/main.dart', {
      path: 'lib/main.dart',
      language: 'dart',
      summary: 'Flutter Material 3 application entry point',
      content: `import 'package:flutter/material.dart';

void main() => runApp(const MafiaGeneratedApp());

class MafiaGeneratedApp extends StatelessWidget {
  const MafiaGeneratedApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: '${appName.replace(/'/g, '')}',
      theme: ThemeData(
        colorSchemeSeed: const Color(0xFF${/^[0-9a-fA-F]{6}$/.test(safeColorHex) ? safeColorHex : '10A37F'}),
        useMaterial3: true,
      ),
      home: const HomeScreen(),
    );
  }
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _tabIndex = 0;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('${appName.replace(/'/g, '')}')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            '${appName.replace(/'/g, '')} — Tab \${_tabIndex + 1}',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (i) => setState(() => _tabIndex = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.explore_outlined), label: 'Explore'),
          NavigationDestination(icon: Icon(Icons.person_outline), label: 'Profile'),
        ],
      ),
    );
  }
}
`,
    });
  } else if (fw === 'react-native' && !Array.from(map.keys()).some((p) => p.endsWith('.tsx') || p.endsWith('.jsx'))) {
    map.set('App.tsx', {
      path: 'App.tsx',
      language: 'tsx',
      summary: 'React Native TypeScript application entry',
      content: `import React, { useState } from 'react';
import { SafeAreaView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export default function App() {
  const [tab, setTab] = useState<'home' | 'profile'>('home');
  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.title}>${appName.replace(/'/g, '')}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.subtitle}>{tab === 'home' ? 'Home Feed' : 'User Profile'}</Text>
      </View>
      <View style={styles.nav}>
        <TouchableOpacity onPress={() => setTab('home')}><Text>Home</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setTab('profile')}><Text>Profile</Text></TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { padding: 16, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  title: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  subtitle: { fontSize: 16, color: '#334155' },
  nav: { flexDirection: 'row', justifyContent: 'space-around', padding: 14, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E2E8F0' },
});
`,
    });
  }

  return Array.from(map.values());
}

export function enrichGeneratedProjectFiles(
  rawFiles: BuilderFile[],
  spec: BuilderPromptSpec,
  androidConfig: AndroidBuildConfig
): BuilderFile[] {
  const map = new Map<string, BuilderFile>();
  for (const f of rawFiles) {
    const clean = sanitizeProjectPath(f.path);
    if (!clean || typeof f.content !== 'string') continue;
    map.set(clean, {
      path: clean,
      language: f.language || inferLanguageFromPath(clean),
      content: f.content,
      summary: f.summary || '',
    });
  }

  const slug = slugifyName(spec.projectName);
  const includesWeb = spec.targetType === 'website' || spec.targetType === 'both';
  const includesAndroid = spec.targetType === 'android' || spec.targetType === 'both';

  if (includesWeb && !map.has('package.json')) {
    const hasBackend = map.has('server/server.js') || map.has('server.js');
    map.set('package.json', {
      path: 'package.json',
      language: 'json',
      summary: 'Project scripts & dependencies',
      content: JSON.stringify(
        {
          name: slug,
          version: '1.0.0',
          private: true,
          description: spec.description.slice(0, 180),
          scripts: {
            dev: hasBackend ? 'node server/server.js' : 'npx serve .',
            start: hasBackend ? 'node server/server.js' : 'npx serve .',
            build: 'echo "Static production bundle ready"',
          },
          dependencies: hasBackend
            ? {
                express: '^4.21.2',
                cors: '^2.8.5',
              }
            : {},
        },
        null,
        2
      ),
    });
  }

  if (includesWeb) {
    if (!map.has('database/schema.sql')) {
      map.set('database/schema.sql', {
        path: 'database/schema.sql',
        language: 'sql',
        summary: 'SQLite relational database schema',
        content: `-- Database schema for ${spec.projectName}
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS records (
  id TEXT PRIMARY KEY,
  collection TEXT NOT NULL DEFAULT 'items',
  title TEXT NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  user_id TEXT,
  created_at TEXT NOT NULL
);
`,
      });
    }

    if (!map.has('server/db.js')) {
      map.set('server/db.js', {
        path: 'server/db.js',
        language: 'javascript',
        summary: 'SQLite database connection and schema initializer',
        content: `import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const db = new DatabaseSync(path.join(dataDir, 'app.db'));
db.exec('PRAGMA journal_mode = WAL;');

const schemaPath = path.resolve(process.cwd(), 'database/schema.sql');
if (fs.existsSync(schemaPath)) {
  db.exec(fs.readFileSync(schemaPath, 'utf8'));
}
`,
      });
    }

    if (!map.has('server/server.js') && !map.has('server.js')) {
      map.set('server/server.js', {
        path: 'server/server.js',
        language: 'javascript',
        summary: 'Node.js Express backend server with SQLite REST API',
        content: `import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import { db } from './db.js';

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.resolve(process.cwd())));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: ${JSON.stringify(spec.projectName)} });
});

app.get('/api/records/:collection', (req, res) => {
  const collection = String(req.params.collection || 'items').slice(0, 60);
  const rows = db
    .prepare('SELECT id, collection, title, data_json, created_at FROM records WHERE collection = ? ORDER BY created_at DESC LIMIT 200')
    .all(collection);
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      collection: r.collection,
      title: r.title,
      data: JSON.parse(r.data_json || '{}'),
      createdAt: r.created_at,
    })),
  });
});

app.post('/api/records/:collection', (req, res) => {
  const collection = String(req.params.collection || 'items').slice(0, 60);
  const title = String(req.body?.title || '').trim().slice(0, 200);
  if (!title) {
    res.status(400).json({ error: 'Title is required' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const dataJson = JSON.stringify(req.body?.data || {});
  db.prepare(
    'INSERT INTO records (id, collection, title, data_json, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, collection, title, dataJson, now);
  res.status(201).json({ id, collection, title, data: req.body?.data || {}, createdAt: now });
});

app.delete('/api/records/:collection/:id', (req, res) => {
  const collection = String(req.params.collection || 'items').slice(0, 60);
  const id = String(req.params.id || '');
  db.prepare('DELETE FROM records WHERE id = ? AND collection = ?').run(id, collection);
  res.json({ deleted: true });
});

app.listen(PORT, () => {
  console.log(\`Server running at http://localhost:\${PORT}\`);
});
`,
      });
    }

    if (!map.has('.env.example')) {
      map.set('.env.example', {
        path: '.env.example',
        language: 'plaintext',
        summary: 'Environment configuration template',
        content: `PORT=3000\nSESSION_SECRET=change_this_before_production\n`,
      });
    }

    if (!map.has('vercel.json')) {
      map.set('vercel.json', {
        path: 'vercel.json',
        language: 'json',
        summary: 'Vercel deployment routing config',
        content: JSON.stringify(
          {
            cleanUrls: true,
            rewrites: [{ source: '/(.*)', destination: '/index.html' }],
          },
          null,
          2
        ),
      });
    }
    if (!map.has('netlify.toml')) {
      map.set('netlify.toml', {
        path: 'netlify.toml',
        language: 'toml',
        summary: 'Netlify deployment settings',
        content: `[build]\n  publish = "."\n\n[[redirects]]\n  from = "/*"\n  to = "/index.html"\n  status = 200\n`,
      });
    }
  }

  let files = Array.from(map.values());
  if (includesAndroid) {
    files = ensureAndroidScaffolding(files, spec, androidConfig);
    if (spec.targetType === 'both' && !files.some((f) => f.path === 'android_preview.html')) {
      const safeApp = (androidConfig.appName || spec.projectName).replace(/[<>&]/g, '');
      const safeColor = /^#[0-9a-fA-F]{6}$/.test(androidConfig.iconColor) ? androidConfig.iconColor : '#10A37F';
      files.push({
        path: 'android_preview.html',
        language: 'html',
        summary: 'Interactive Android mobile simulator preview',
        content: `<!doctype html>
<html lang="bn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeApp}</title>
<link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0;font-family:'Hind Siliguri',system-ui,sans-serif;}
body{background:#f8fafc;color:#0f172a;min-height:100vh;display:flex;flex-direction:column;padding-bottom:70px;}
header{position:sticky;top:0;z-index:20;background:${safeColor};color:#fff;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;box-shadow:0 2px 8px rgba(0,0,0,.12);}
header h1{font-size:17px;font-weight:700;}
main{flex:1;padding:14px;display:flex;flex-direction:column;gap:12px;}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:14px;}
.btn{background:${safeColor};color:#fff;border:none;border-radius:12px;padding:10px 14px;font-weight:600;cursor:pointer;width:100%;}
input,textarea{width:100%;border:1px solid #cbd5e1;border-radius:12px;padding:10px 12px;font-size:14px;margin-top:6px;}
.item{display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #f1f5f9;}
.item:last-child{border-bottom:none;}
nav{position:fixed;bottom:0;left:0;right:0;height:64px;background:#fff;border-top:1px solid #e2e8f0;display:grid;grid-template-columns:repeat(3,1fr);z-index:30;}
nav button{border:none;background:none;font-size:12px;font-weight:600;color:#64748b;cursor:pointer;}
nav button.active{color:${safeColor};}
</style>
</head>
<body>
<header><h1>${safeApp}</h1><span style="font-size:12px;opacity:.9;">Android App</span></header>
<main id="screen"></main>
<nav>
  <button class="active" onclick="go('home',this)">হোম</button>
  <button onclick="go('add',this)">নতুন যোগ</button>
  <button onclick="go('profile',this)">প্রোফাইল</button>
</nav>
<script>
const KEY='mafia_mobile_${slug.replace(/[^a-z0-9_]/g, '_')}';
let state=JSON.parse(localStorage.getItem(KEY)||'null')||{items:[{id:1,title:'${safeApp} চালু হয়েছে',note:'নিজের ডাটা যোগ করে সরাসরি পরীক্ষা করুন'}],user:'ব্যবহারকারী'};
let tab='home';
function save(){localStorage.setItem(KEY,JSON.stringify(state));}
function go(t,el){tab=t;document.querySelectorAll('nav button').forEach(b=>b.classList.remove('active'));if(el)el.classList.add('active');render();}
function addItem(){const v=document.getElementById('inp').value.trim();if(!v)return;state.items.unshift({id:Date.now(),title:v,note:new Date().toLocaleTimeString()});save();go('home',document.querySelector('nav button'));}
function delItem(id){state.items=state.items.filter(i=>i.id!==id);save();render();}
function render(){
  const s=document.getElementById('screen');
  if(tab==='home'){
    s.innerHTML='<div class="card"><div style="font-weight:700;margin-bottom:6px;">সক্রিয় আইটেম ('+state.items.length+')</div>'+state.items.map(i=>'<div class="item"><div><div style="font-weight:600;">'+i.title.replace(/</g,'&lt;')+'</div><div style="font-size:12px;color:#64748b;">'+i.note+'</div></div><button onclick="delItem('+i.id+')" style="border:none;background:#fee2e2;color:#b91c1c;border-radius:8px;padding:4px 8px;cursor:pointer;">মুছুন</button></div>').join('')+'</div>';
  } else if(tab==='add'){
    s.innerHTML='<div class="card"><div style="font-weight:700;">নতুন তথ্য সংরক্ষণ করুন</div><input id="inp" placeholder="এখানে লিখুন..."><button class="btn" style="margin-top:10px;" onclick="addItem()">সংরক্ষণ করুন</button></div>';
  } else {
    s.innerHTML='<div class="card"><div style="font-weight:700;">প্রোফাইল সেটিংস</div><p style="font-size:13px;color:#64748b;margin-top:6px;">অ্যাপের সব তথ্য ফোনের স্টোরেজে সংরক্ষিত হচ্ছে।</p></div>';
  }
}
render();
</script>
</body>
</html>`,
      });
    }
  }

  const fileMap = new Map(files.map((f) => [f.path, f]));
  if (!fileMap.has('assets/icon/app_icon.svg')) {
    fileMap.set('assets/icon/app_icon.svg', {
      path: 'assets/icon/app_icon.svg',
      language: 'xml',
      summary: 'Real SVG brand & launcher icon',
      content: buildAppIconSvg(
        androidConfig.appName || spec.projectName,
        androidConfig.iconColor || '#10A37F',
        androidConfig.iconSymbol || spec.projectName.slice(0, 2)
      ),
    });
  }
  if (!fileMap.has('manifest.webmanifest')) {
    fileMap.set('manifest.webmanifest', {
      path: 'manifest.webmanifest',
      language: 'json',
      summary: 'Installable Mobile Web App Manifest with real app icon',
      content: JSON.stringify(
        {
          name: androidConfig.appName || spec.projectName,
          short_name: (androidConfig.appName || spec.projectName).slice(0, 16),
          description: (spec.description || '').slice(0, 140),
          start_url: './index.html',
          display: 'standalone',
          background_color: '#050608',
          theme_color: androidConfig.iconColor || '#10A37F',
          icons: [
            {
              src: './assets/icon/app_icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any maskable',
            },
          ],
        },
        null,
        2
      ),
    });
  }
  if (!fileMap.has('README.md')) {
    const lines = [
      `# ${spec.projectName}`,
      ``,
      `${spec.description}`,
      ``,
      `Generated by **Mafia AI — AI Website & App Developer**`,
      ``,
      `## Project Files`,
      ...files.map((f) => `- \`${f.path}\`${f.summary ? ` — ${f.summary}` : ''}`),
      ``,
      `## Quick Start (Website)`,
      `1. Open \`index.html\` directly or serve locally with \`npx serve .\``,
      fileMap.has('server/server.js')
        ? `2. For backend API: run \`npm install && npm start\``
        : `2. Deploy instantly to Vercel (\`npx vercel --prod\`) or Netlify (\`npx netlify deploy --prod\`)`,
      ``,
    ];
    if (includesAndroid) {
      lines.push(
        `## Android App Build (${androidConfig.framework})`,
        `- App Name: **${androidConfig.appName}**`,
        `- Package ID: \`${androidConfig.packageName}\``,
        androidConfig.framework === 'flutter'
          ? `1. Install Flutter SDK 3.x & Android Studio\n2. Run \`flutter pub get\`\n3. Build APK: \`flutter build apk --release\`\n4. Build Play Store AAB: \`flutter build appbundle --release\`\n5. Or push to GitHub to trigger \`.github/workflows/build-apk.yml\` for automatic Cloud APK compilation.`
          : `1. Install Node.js 20+ & Android SDK\n2. Run \`npm install\`\n3. Run \`cd android && ./gradlew assembleRelease\`\n4. Or push to GitHub to run \`.github/workflows/build-apk.yml\`.`,
        ``
      );
    }
    fileMap.set('README.md', {
      path: 'README.md',
      language: 'markdown',
      summary: 'Setup, run, and deployment documentation',
      content: lines.join('\n'),
    });
  }

  return Array.from(fileMap.values());
}

export function inferLanguageFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'javascript';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.ts')) return 'typescript';
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.dart')) return 'dart';
  if (lower.endsWith('.xml')) return 'xml';
  if (lower.endsWith('.gradle')) return 'groovy';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'yaml';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.toml')) return 'toml';
  return 'plaintext';
}

export function bundleProjectForPreview(
  files: BuilderFile[],
  preferredEntry = 'index.html',
  options?: {
    includeErrorReporter?: boolean;
    standalone?: boolean;
    initialRuntimeData?: Record<string, string>;
  }
): string {
  const byPath = new Map<string, BuilderFile>();
  for (const f of files) {
    byPath.set(sanitizeProjectPath(f.path), f);
  }

  const entryFile =
    byPath.get(sanitizeProjectPath(preferredEntry)) ||
    byPath.get('index.html') ||
    byPath.get('preview/index.html') ||
    byPath.get('public/index.html') ||
    files.find((f) => f.path.toLowerCase().endsWith('.html'));

  if (!entryFile) {
    return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Preview</title></head>
<body style="font-family:system-ui,sans-serif;padding:32px;background:#f8fafc;color:#0f172a;">
  <div style="max-width:540px;margin:40px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
    <h2 style="margin:0 0 8px;">No HTML Entry Found</h2>
    <p style="margin:0;color:#475569;font-size:14px;">Switch to the Code Editor to view generated source files or ask AI to create an interactive web preview.</p>
  </div>
</body></html>`;
  }

  let html = entryFile.content;
  const entryDir = entryFile.path.includes('/') ? entryFile.path.slice(0, entryFile.path.lastIndexOf('/') + 1) : '';

  const findLinkedFile = (href: string): BuilderFile | undefined => {
    const clean = href.replace(/^\.\//, '').replace(/^\//, '').split('?')[0].split('#')[0];
    return byPath.get(clean) || byPath.get(`${entryDir}${clean}`) || files.find((f) => f.path.endsWith(`/${clean}`));
  };

  const inlinedCssPaths = new Set<string>();
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi, (full, href) => {
    if (/^https?:\/\//i.test(href)) return full;
    const match = findLinkedFile(href);
    if (!match) return full;
    inlinedCssPaths.add(match.path);
    return `<style data-source="${match.path}">\n${match.content}\n</style>`;
  });

  html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*>/gi, (full, href) => {
    if (/^https?:\/\//i.test(href)) return full;
    const match = findLinkedFile(href);
    if (!match) return full;
    inlinedCssPaths.add(match.path);
    return `<style data-source="${match.path}">\n${match.content}\n</style>`;
  });

  const inlinedJsPaths = new Set<string>();
  html = html.replace(/<script\b([^>]*)src=["']([^"']+)["']([^>]*)><\/script>/gi, (full, pre, src, post) => {
    if (/^https?:\/\//i.test(src)) return full;
    const match = findLinkedFile(src);
    if (!match) return full;
    inlinedJsPaths.add(match.path);
    const attrs = `${pre} ${post}`.replace(/\btype=["']module["']/gi, '').trim();
    return `<script ${attrs} data-source="${match.path}">\n${match.content.replace(/<\/script>/gi, '<\\/script>')}\n</script>`;
  });

  const isAndroidPreview = entryFile.path === 'android_preview.html';
  const extraCss = files
    .filter(
      (f) =>
        f.path.endsWith('.css') &&
        !inlinedCssPaths.has(f.path) &&
        !f.path.startsWith('android/') &&
        (!isAndroidPreview || f.path.startsWith('android'))
    )
    .map((f) => `<style data-source="${f.path}">\n${f.content}\n</style>`)
    .join('\n');

  const extraJs = files
    .filter(
      (f) =>
        !inlinedJsPaths.has(f.path) &&
        (isAndroidPreview
          ? f.path === 'android_preview.js'
          : f.path === 'app.js' || f.path === 'main.js' || f.path === 'script.js' || f.path === 'preview/app.js')
    )
    .map((f) => `<script data-source="${f.path}">\n${f.content.replace(/<\/script>/gi, '<\\/script>')}\n</script>`)
    .join('\n');

  if (extraCss) {
    html = html.includes('</head>') ? html.replace('</head>', `${extraCss}\n</head>`) : `${extraCss}\n${html}`;
  }
  if (extraJs) {
    html = html.includes('</body>') ? html.replace('</body>', `${extraJs}\n</body>`) : `${html}\n${extraJs}`;
  }

  const seedJson = JSON.stringify(options?.initialRuntimeData || {}).replace(/</g, '\\u003c');
  const storageShim = `<script>
(function(){
  var __seed = ${seedJson};
  var __wnPrefix = '__MAFIA_APP_STATE__:';
  try {
    var _t = window.localStorage;
    _t.setItem('__sb_test','1');
    _t.removeItem('__sb_test');
    if (__seed && typeof __seed === 'object') {
      Object.keys(__seed).forEach(function(k){
        if (typeof __seed[k] === 'string' && _t.getItem(k) === null) _t.setItem(k, __seed[k]);
      });
    }
  } catch (_err) {
    var mkStore = function(persist){
      var data = Object.create(null);
      if (__seed && typeof __seed === 'object') {
        Object.keys(__seed).forEach(function(k){
          if (typeof __seed[k] === 'string') data[k] = __seed[k];
        });
      }
      if (persist) {
        try {
          if (typeof window.name === 'string' && window.name.indexOf(__wnPrefix) === 0) {
            var restored = JSON.parse(window.name.slice(__wnPrefix.length));
            if (restored && typeof restored === 'object') {
              Object.keys(restored).forEach(function(k){ if (typeof restored[k] === 'string') data[k] = restored[k]; });
            }
          }
        } catch(_){}
      }
      var saveWn = function(){
        if (!persist) return;
        try {
          var copy = {};
          Object.keys(data).forEach(function(k){ copy[k] = data[k]; });
          window.name = __wnPrefix + JSON.stringify(copy);
        } catch(_){}
      };
      return {
        get length(){ return Object.keys(data).length; },
        key: function(i){ return Object.keys(data)[i] || null; },
        getItem: function(k){ return Object.prototype.hasOwnProperty.call(data, String(k)) ? data[String(k)] : null; },
        setItem: function(k, v){ data[String(k)] = String(v); saveWn(); },
        removeItem: function(k){ delete data[String(k)]; saveWn(); },
        clear: function(){ data = Object.create(null); saveWn(); }
      };
    };
    try {
      Object.defineProperty(window, 'localStorage', { value: mkStore(true), configurable: true });
      Object.defineProperty(window, 'sessionStorage', { value: mkStore(false), configurable: true });
    } catch (_e2) {}
  }
  window.alert = function(msg){
    try {
      var box = document.getElementById('__mafia_toast');
      if (!box) {
        box = document.createElement('div');
        box.id = '__mafia_toast';
        box.style.cssText = 'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#0f172a;color:#fff;padding:10px 18px;border-radius:12px;font:600 13px/1.4 system-ui,sans-serif;z-index:2147483647;box-shadow:0 8px 24px rgba(0,0,0,.22);max-width:90vw;text-align:center;';
        document.body && document.body.appendChild(box);
      }
      box.textContent = String(msg || '');
      box.style.display = 'block';
      clearTimeout(box.__t);
      box.__t = setTimeout(function(){ box.style.display = 'none'; }, 2800);
    } catch(_){}
  };
})();
</script>`;
  html = html.includes('<head>')
    ? html.replace('<head>', `<head>\n${storageShim}`)
    : `${storageShim}\n${html}`;

  if (options?.standalone) {
    const svgFile = byPath.get('assets/icon/app_icon.svg');
    const iconSvg =
      svgFile?.content && svgFile.content.includes('<svg')
        ? svgFile.content
        : buildAppIconSvg('Mafia App', '#10A37F', 'MA');
    const iconDataUri = `data:image/svg+xml;utf8,${encodeURIComponent(iconSvg)}`;
    const manifestJson = JSON.stringify({
      name: entryFile.path === 'android_preview.html' ? 'Mobile App' : 'Web App',
      short_name: 'App',
      display: 'standalone',
      background_color: '#050608',
      theme_color: '#10A37F',
      icons: [{ src: iconDataUri, sizes: 'any', type: 'image/svg+xml' }],
    });
    const pwaTags = [
      `<meta name="mobile-web-app-capable" content="yes">`,
      `<meta name="apple-mobile-web-app-capable" content="yes">`,
      `<meta name="theme-color" content="#10A37F">`,
      `<link rel="icon" type="image/svg+xml" href="${iconDataUri}">`,
      `<link rel="apple-touch-icon" href="${iconDataUri}">`,
      `<link rel="manifest" href="data:application/manifest+json;charset=utf-8,${encodeURIComponent(manifestJson)}">`,
    ].join('\n');
    html = html.includes('</head>') ? html.replace('</head>', `${pwaTags}\n</head>`) : `${pwaTags}\n${html}`;
  }

  if (options?.includeErrorReporter && !options?.standalone) {
    const errorBridge = `<script>
(function(){
  window.addEventListener('error', function(e){
    try { window.parent.postMessage({ type: 'mafia-preview-error', message: e.message || 'Runtime error' }, '*'); } catch(_){}
  });
  window.addEventListener('unhandledrejection', function(e){
    try { window.parent.postMessage({ type: 'mafia-preview-error', message: String(e.reason && e.reason.message || e.reason || 'Promise error') }, '*'); } catch(_){}
  });
})();
</script>`;
    html = html.includes('</head>') ? html.replace('</head>', `${errorBridge}\n</head>`) : `${errorBridge}\n${html}`;
  }

  return html;
}

export function validateAndroidProject(
  files: BuilderFile[],
  config: AndroidBuildConfig
): { ready: boolean; report: string[]; missing: string[] } {
  const paths = new Set(files.map((f) => sanitizeProjectPath(f.path)));
  const report: string[] = [];
  const missing: string[] = [];

  const pkgValid = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,}$/.test(config.packageName || '');
  if (pkgValid) {
    report.push(`Package Name verified: ${config.packageName}`);
  } else {
    missing.push('Valid Android Package Name (e.g. com.company.app)');
  }

  if (paths.has('android/app/src/main/AndroidManifest.xml')) {
    report.push('AndroidManifest.xml verified');
  } else {
    missing.push('android/app/src/main/AndroidManifest.xml');
  }

  if (paths.has('android/app/build.gradle')) {
    report.push('Gradle build configuration (build.gradle) verified');
  } else {
    missing.push('android/app/build.gradle');
  }

  if (config.framework === 'flutter') {
    if (paths.has('pubspec.yaml')) report.push('Flutter pubspec.yaml verified');
    else missing.push('pubspec.yaml');

    if (Array.from(paths).some((p) => p.endsWith('.dart'))) {
      report.push('Dart UI & business logic source files verified');
    } else {
      missing.push('lib/main.dart');
    }
  } else {
    if (paths.has('package.json')) report.push('React Native package.json verified');
    else missing.push('package.json');

    if (Array.from(paths).some((p) => p.endsWith('.tsx') || p.endsWith('.jsx') || p === 'App.js')) {
      report.push('React Native screen components verified');
    } else {
      missing.push('App.tsx');
    }
  }

  if (paths.has('.github/workflows/build-apk.yml') || paths.has('codemagic.yaml')) {
    report.push('Cloud APK/AAB CI pipeline (.github/workflows/build-apk.yml & codemagic.yaml) ready');
  }

  return {
    ready: missing.length === 0,
    report,
    missing,
  };
}
