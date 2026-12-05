import React, { useCallback, useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { AuthScreen, SharedConversationView } from './components/AuthScreen';
import { BrandLogo } from './components/BrandLogo';
import { ChatView } from './components/ChatView';
import { DeveloperStudioView } from './components/DeveloperStudioView';
import { FilesView } from './components/FilesView';
import { LiveVoiceModal, type CallStatus } from './components/LiveVoiceModal';
import { ImageStudioView } from './components/ImageStudioView';
import { OfflineIndicator } from './components/PWAControls';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { VideoStudioView } from './components/VideoStudioView';
import { apiFetch, setMemoryAuthToken, UnauthorizedError } from './lib/api';
import { signOutGoogle } from './lib/googleAuth';
import type {
  ActiveView,
  ChatMessage,
  Conversation,
  PublicUser,
  UserSettings,
} from './types';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [sharedId, setSharedId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });

  const [activeView, setActiveView] = useState<ActiveView>('chat');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'active' | 'pinned' | 'archived' | 'trash'>('active');
  const [searchQuery, setSearchQuery] = useState('');

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [liveVoiceMinimized, setLiveVoiceMinimized] = useState(false);
  const [liveCallInfo, setLiveCallInfo] = useState<{
    active: boolean;
    status: CallStatus;
    isMuted: boolean;
    durationSec: number;
  }>({
    active: false,
    status: 'closed',
    isMuted: false,
    durationSec: 0,
  });
  const [studioImageId, setStudioImageId] = useState<string | null>(null);
  const [studioVideoId, setStudioVideoId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  }, []);

  const resetSessionState = useCallback(() => {
    setMemoryAuthToken(null);
    setUser(null);
    setSettings(null);
    setConversations([]);
    setActiveConversation(null);
    setMessages([]);
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage?: string) => {
      if (err instanceof UnauthorizedError) {
        resetSessionState();
        showToast('Session expired. Please sign in again.');
        return;
      }
      if (fallbackMessage) {
        showToast(err instanceof Error ? err.message : fallbackMessage);
      }
    },
    [resetSessionState, showToast]
  );

  // Sync theme, language & font size to <html> whenever settings change
  useEffect(() => {
    const root = document.documentElement;
    const theme = settings?.appearance.theme || 'dark';
    const fontSize = settings?.appearance.fontSize || 'medium';
    const lang = settings?.general.language === 'en' ? 'en' : 'bn';
    root.dataset.fontSize = fontSize;
    root.lang = lang;

    const applyTheme = () => {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark = theme === 'dark' || (theme === 'system' && prefersDark);
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    if (theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
  }, [settings?.appearance.theme, settings?.appearance.fontSize, settings?.general.language]);

  const loadConversations = useCallback(
    async (filter = historyFilter, search = searchQuery) => {
      if (!user) return;
      try {
        const params = new URLSearchParams({ filter });
        if (search.trim()) params.set('search', search.trim());
        const res = await apiFetch<{ conversations: Conversation[] }>(
          `/api/conversations?${params.toString()}`
        );
        setConversations(res.conversations);
      } catch (err) {
        handleApiError(err);
      }
    },
    [user, historyFilter, searchQuery, handleApiError]
  );

  // Initial auth check
  useEffect(() => {
    apiFetch<{ user: PublicUser | null; settings: UserSettings | null }>('/api/auth/me')
      .then((res) => {
        if (res.user && res.settings) {
          setUser(res.user);
          setSettings(res.settings);
        }
      })
      .catch(() => {})
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    if (user) {
      void loadConversations(historyFilter, searchQuery);
    }
  }, [user, historyFilter, searchQuery, loadConversations]);

  const handleAuthenticated = (
    nextUser: PublicUser,
    nextSettings: UserSettings,
    _sessionId: string | null,
    token?: string
  ) => {
    setMemoryAuthToken(token ?? null);
    setUser(nextUser);
    setSettings(nextSettings);
    setActiveView('chat');
    setActiveConversation(null);
    setMessages([]);
  };

  const handleSelectConversation = async (id: string) => {
    try {
      const res = await apiFetch<{ conversation: Conversation; messages: ChatMessage[] }>(
        `/api/conversations/${id}`
      );
      setActiveConversation(res.conversation);
      setMessages(res.messages);
      setActiveView('chat');
    } catch (err) {
      handleApiError(err, 'Unable to load conversation.');
    }
  };

  const handleNewChat = () => {
    setActiveConversation(null);
    setMessages([]);
    setActiveView('chat');
  };

  const handleRenameConversation = async (id: string, title: string) => {
    try {
      const res = await apiFetch<{ conversation: Conversation }>(`/api/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title }),
      });
      if (activeConversation?.id === id) {
        setActiveConversation(res.conversation);
      }
      await loadConversations();
    } catch (err) {
      handleApiError(err, 'Unable to rename conversation.');
    }
  };

  const handleTogglePin = async (id: string, pinned: boolean) => {
    try {
      await apiFetch(`/api/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned }),
      });
      await loadConversations();
    } catch (err) {
      handleApiError(err, 'Unable to update conversation.');
    }
  };

  const handleToggleArchive = async (id: string, archived: boolean) => {
    try {
      await apiFetch(`/api/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived }),
      });
      if (activeConversation?.id === id && archived) {
        setActiveConversation(null);
        setMessages([]);
      }
      await loadConversations();
    } catch (err) {
      handleApiError(err, 'Unable to archive conversation.');
    }
  };

  const handleDeleteConversation = async (id: string, permanent = false) => {
    try {
      await apiFetch(`/api/conversations/${id}${permanent ? '?permanent=1' : ''}`, {
        method: 'DELETE',
      });
      if (activeConversation?.id === id) {
        setActiveConversation(null);
        setMessages([]);
      }
      await loadConversations();
    } catch (err) {
      handleApiError(err, 'Unable to delete conversation.');
    }
  };

  const handleRestoreConversation = async (id: string) => {
    try {
      await apiFetch(`/api/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ restore: true }),
      });
      await loadConversations();
    } catch (err) {
      handleApiError(err, 'Unable to restore conversation.');
    }
  };

  const handleShareConversation = async (id: string) => {
    try {
      const res = await apiFetch<{ conversation: Conversation }>(`/api/conversations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ share: true }),
      });
      if (res.conversation.shareId) {
        const shareUrl = `${window.location.origin}/?share=${res.conversation.shareId}`;
        try {
          await navigator.clipboard.writeText(shareUrl);
          showToast('Share link copied to clipboard');
        } catch {
          showToast(`Share link ready: ?share=${res.conversation.shareId}`);
        }
      }
    } catch (err) {
      handleApiError(err, 'Unable to share conversation.');
    }
  };

  const handleUpdateSettings = async (next: UserSettings) => {
    setSettings(next);
    try {
      const res = await apiFetch<{ settings: UserSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      setSettings(res.settings);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        resetSessionState();
      }
      throw err;
    }
  };

  const activeVoiceConvIdRef = React.useRef<string | null>(null);

  useEffect(() => {
    activeVoiceConvIdRef.current = activeConversation?.id ?? null;
  }, [activeConversation?.id]);

  const handleSaveVoiceTurn = useCallback(
    async (
      userText: string,
      assistantText: string,
      voiceName?: string,
      userTimestamp?: string,
      assistantTimestamp?: string
    ) => {
      try {
        const targetConvId = activeVoiceConvIdRef.current ?? activeConversation?.id ?? undefined;
        const res = await apiFetch<{
          conversationId: string;
          conversation?: Conversation;
          saved: boolean;
          messages?: ChatMessage[];
        }>('/api/chat/voice-log', {
          method: 'POST',
          body: JSON.stringify({
            conversationId: targetConvId,
            userText,
            assistantText,
            voiceName,
            userTimestamp,
            assistantTimestamp,
          }),
        });
        if (res.conversationId) {
          activeVoiceConvIdRef.current = res.conversationId;
          if (res.conversation && (!activeConversation || activeConversation.id !== res.conversationId)) {
            setActiveConversation(res.conversation);
          }
          if (res.messages && res.messages.length > 0) {
            setMessages((prev) => {
              const existing = new Set(prev.map((m) => m.id));
              const fresh = res.messages!.filter((m) => !existing.has(m.id));
              return fresh.length > 0 ? [...prev, ...fresh] : prev;
            });
          }
          await loadConversations();
        }
      } catch (err) {
        handleApiError(err);
      }
    },
    [activeConversation, handleApiError, loadConversations]
  );

  const handleLogout = async () => {
    try {
      await Promise.allSettled([
        apiFetch('/api/auth/logout', { method: 'POST' }),
        signOutGoogle(),
      ]);
    } catch {
      // ignore expired session during logout
    } finally {
      resetSessionState();
    }
  };

  const handleAccountDeleted = () => {
    resetSessionState();
  };

  const handleOpenLiveVoice = useCallback(() => {
    setLiveVoiceOpen(true);
    setLiveVoiceMinimized(false);
  }, []);

  const handleCloseLiveVoice = useCallback(() => {
    setLiveVoiceOpen(false);
    setLiveVoiceMinimized(false);
  }, []);

  const handleExpandLiveCall = useCallback(() => {
    setLiveVoiceMinimized(false);
  }, []);

  if (sharedId) {
    return (
      <SharedConversationView
        shareId={sharedId}
        onExit={() => {
          window.history.replaceState({}, '', '/');
          setSharedId(null);
        }}
      />
    );
  }

  if (booting) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#0D0D0D] text-[#ECECEC]">
        <div className="flex flex-col items-center gap-3">
          <BrandLogo size={48} />
          <div className="flex items-center gap-2 text-xs text-neutral-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#10A37F]" />
            <span>Mafia AI চালু হচ্ছে...</span>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !settings) {
    return (
      <>
        <AuthScreen onAuthenticated={handleAuthenticated} />
        <OfflineIndicator isBn={true} />
      </>
    );
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-white text-[#0D0D0D] dark:bg-[#212121] dark:text-[#ECECEC]">
      <Sidebar
        user={user}
        settings={settings}
        activeView={activeView}
        onSelectView={setActiveView}
        conversations={conversations}
        activeConversationId={activeConversation?.id ?? null}
        historyFilter={historyFilter}
        onChangeHistoryFilter={setHistoryFilter}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewChat={handleNewChat}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onRenameConversation={handleRenameConversation}
        onTogglePin={handleTogglePin}
        onToggleArchive={handleToggleArchive}
        onDeleteConversation={handleDeleteConversation}
        onRestoreConversation={handleRestoreConversation}
        onShareConversation={handleShareConversation}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((c) => !c)}
      />

      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        {activeView === 'chat' && (
          <ChatView
            user={user}
            settings={settings}
            conversation={activeConversation}
            messages={messages}
            onMessagesChange={setMessages}
            onConversationCreatedOrUpdated={async (convId) => {
              try {
                await loadConversations();
                const res = await apiFetch<{ conversation: Conversation; messages: ChatMessage[] }>(
                  `/api/conversations/${convId}`
                );
                setActiveConversation(res.conversation);
                setMessages(res.messages);
              } catch (err) {
                handleApiError(err);
              }
            }}
            onNewChat={handleNewChat}
            onShareConversation={handleShareConversation}
            onUnauthorized={resetSessionState}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            onOpenLiveVoice={handleOpenLiveVoice}
            liveCallInfo={liveCallInfo}
            isCallMinimized={liveVoiceMinimized}
            onExpandLiveCall={handleExpandLiveCall}
            onOpenBuilder={() => setActiveView('builder')}
          />
        )}

        {activeView === 'builder' && (
          <DeveloperStudioView
            settings={settings}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          />
        )}

        {activeView === 'images' && (
          <ImageStudioView
            settings={settings}
            initialFileId={studioImageId}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          />
        )}

        {activeView === 'videos' && (
          <VideoStudioView
            settings={settings}
            initialFileId={studioVideoId}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          />
        )}

        {activeView === 'files' && (
          <FilesView
            settings={settings}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            onOpenInImageStudio={(id) => {
              setStudioImageId(id);
              setActiveView('images');
            }}
            onOpenInVideoStudio={(id) => {
              setStudioVideoId(id);
              setActiveView('videos');
            }}
          />
        )}

        {activeView === 'settings' && (
          <SettingsView
            user={user}
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onConversationsCleared={async () => {
              setActiveConversation(null);
              setMessages([]);
              await loadConversations();
            }}
            onAccountDeleted={handleAccountDeleted}
            onGoToProfile={() => setActiveView('profile')}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          />
        )}

        {activeView === 'profile' && (
          <ProfileView
            user={user}
            settings={settings}
            onUserUpdated={setUser}
            onUpdateSettings={handleUpdateSettings}
            onLogout={handleLogout}
            onAccountDeleted={handleAccountDeleted}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          />
        )}

        {toast && (
          <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#0D0D0D] px-4 py-2 text-xs font-medium text-white shadow-lg dark:bg-[#ECECEC] dark:text-[#0D0D0D]">
            <Check className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{toast}</span>
          </div>
        )}
      </main>

      <LiveVoiceModal
        isOpen={liveVoiceOpen}
        isMinimized={liveVoiceMinimized}
        onMinimizeChange={setLiveVoiceMinimized}
        onClose={handleCloseLiveVoice}
        user={user}
        settings={settings}
        onStatusChange={setLiveCallInfo}
        onSaveTranscriptToChat={handleSaveVoiceTurn}
      />

      <OfflineIndicator isBn={settings.general.language !== 'en'} />
    </div>
  );
}
