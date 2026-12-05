import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Code2,
  FolderOpen,
  Image as ImageIcon,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Search,
  Settings,
  Share2,
  SquarePen,
  Trash2,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import type { ActiveView, Conversation, PublicUser, UserSettings } from '../types';
import { BrandLogo } from './BrandLogo';

interface SidebarProps {
  user: PublicUser;
  settings: UserSettings;
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  historyFilter: 'active' | 'pinned' | 'archived' | 'trash';
  onChangeHistoryFilter: (f: 'active' | 'pinned' | 'archived' | 'trash') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onTogglePin: (id: string, pinned: boolean) => Promise<void>;
  onToggleArchive: (id: string, archived: boolean) => Promise<void>;
  onDeleteConversation: (id: string, permanent?: boolean) => Promise<void>;
  onRestoreConversation: (id: string) => Promise<void>;
  onShareConversation: (id: string) => Promise<void>;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  user,
  settings,
  activeView,
  onSelectView,
  conversations,
  activeConversationId,
  historyFilter,
  onChangeHistoryFilter,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onTogglePin,
  onToggleArchive,
  onDeleteConversation,
  onRestoreConversation,
  onShareConversation,
  isMobileOpen,
  onCloseMobile,
  isCollapsed,
  onToggleCollapse,
}) => {
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const isBn = settings.general.language !== 'en';
  const compact = settings.appearance.compactSidebar;

  const grouped = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;
    const startOfWeek = startOfToday - 7 * 86400000;

    const groups: Array<{ label: string; items: Conversation[] }> = [
      { label: isBn ? 'পিন করা' : 'Pinned', items: [] },
      { label: isBn ? 'আজ' : 'Today', items: [] },
      { label: isBn ? 'গতকাল' : 'Yesterday', items: [] },
      { label: isBn ? 'গত ৭ দিন' : 'Previous 7 Days', items: [] },
      { label: isBn ? 'পুরানো' : 'Older', items: [] },
    ];

    for (const c of conversations) {
      if (c.pinned && historyFilter === 'active') {
        groups[0].items.push(c);
        continue;
      }
      const t = new Date(c.updatedAt).getTime();
      if (t >= startOfToday) groups[1].items.push(c);
      else if (t >= startOfYesterday) groups[2].items.push(c);
      else if (t >= startOfWeek) groups[3].items.push(c);
      else groups[4].items.push(c);
    }

    return groups.filter((g) => g.items.length > 0);
  }, [conversations, historyFilter, isBn]);

  const startRename = (c: Conversation) => {
    setEditingId(c.id);
    setEditingTitle(c.title);
    setMenuOpenId(null);
  };

  const commitRename = async () => {
    if (editingId && editingTitle.trim()) {
      await onRenameConversation(editingId, editingTitle.trim());
    }
    setEditingId(null);
  };

  const navItems: Array<{ id: ActiveView; label: string; icon: React.ReactNode }> = [
    {
      id: 'builder',
      label: isBn ? 'ওয়েব ও অ্যাপ ডেভেলপার' : 'Web & App Developer',
      icon: <Code2 className="h-4.5 w-4.5 shrink-0 icon-bold" />,
    },
    {
      id: 'images',
      label: isBn ? 'ইমেজ স্টুডিও' : 'Image Studio',
      icon: <ImageIcon className="h-4.5 w-4.5 shrink-0 icon-bold" />,
    },
    {
      id: 'videos',
      label: isBn ? 'ভিডিও স্টুডিও' : 'Video Studio',
      icon: <Video className="h-4.5 w-4.5 shrink-0 icon-bold" />,
    },
    {
      id: 'files',
      label: isBn ? 'ফাইলসমূহ' : 'Files',
      icon: <FolderOpen className="h-4.5 w-4.5 shrink-0 icon-bold" />,
    },
  ];

  const sidebarContent = (
    <aside
      className={`flex h-full flex-col border-r border-black/8 bg-[#F9F9F9] text-[#0D0D0D] transition-all duration-200 dark:border-white/8 dark:bg-[#171717] dark:text-[#ECECEC] ${
        isCollapsed ? 'md:w-[68px]' : 'w-[272px]'
      }`}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition hover:bg-black/5 dark:hover:bg-white/6"
          title="Mafia AI"
        >
          <BrandLogo size={26} />
          {!isCollapsed && (
            <span className="font-display text-sm font-semibold tracking-tight whitespace-nowrap">
              Mafia AI
            </span>
          )}
        </button>

        <div className="flex items-center gap-1">
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onCloseMobile();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-neutral-700 transition hover:bg-black/6 hover:text-neutral-900 active:scale-95 dark:text-neutral-200 dark:hover:bg-white/10 dark:hover:text-white"
              title={isBn ? 'নতুন চ্যাট' : 'New chat'}
              aria-label="New chat"
            >
              <SquarePen className="h-4.5 w-4.5 icon-bold" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden h-10 w-10 items-center justify-center rounded-xl text-neutral-700 transition hover:bg-black/6 hover:text-neutral-900 md:flex dark:text-neutral-200 dark:hover:bg-white/10 dark:hover:text-white"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label="Toggle sidebar"
          >
            <PanelLeftClose className={`h-4.5 w-4.5 icon-bold transition-transform ${isCollapsed ? 'rotate-180' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-neutral-700 transition hover:bg-black/6 active:scale-95 md:hidden dark:text-neutral-200"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5 icon-bold" />
          </button>
        </div>
      </div>

      {/* Primary Actions */}
      <div className="space-y-1 px-2.5 py-1">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition active:scale-[0.98] ${
            compact ? 'py-1.5' : 'py-2'
          } ${
            activeView === 'chat' && !activeConversationId
              ? 'bg-black/8 text-[#0D0D0D] dark:bg-white/12 dark:text-white'
              : 'text-neutral-700 hover:bg-black/5 dark:text-neutral-200 dark:hover:bg-white/6'
          }`}
        >
          <MessageSquare className="h-4.5 w-4.5 shrink-0 icon-bold" />
          {!isCollapsed && <span className="truncate">{isBn ? 'নতুন চ্যাট' : 'New Chat'}</span>}
        </button>

        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectView(item.id);
              onCloseMobile();
            }}
            className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition active:scale-[0.98] ${
              compact ? 'py-1.5' : 'py-2'
            } ${
              activeView === item.id
                ? 'bg-black/8 text-[#0D0D0D] dark:bg-white/12 dark:text-white'
                : 'text-neutral-700 hover:bg-black/5 dark:text-neutral-200 dark:hover:bg-white/6'
            }`}
          >
            {item.icon}
            {!isCollapsed && <span className="truncate">{item.label}</span>}
          </button>
        ))}
      </div>

      {/* Search & History Filters */}
      {!isCollapsed && (
        <>
          <div className="px-2.5 pt-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={isBn ? 'চ্যাট খুঁজুন...' : 'Search chats...'}
                className="w-full rounded-xl border border-black/10 bg-white py-1.5 pl-8 pr-7 text-xs outline-none transition focus:border-[#10A37F] dark:border-white/10 dark:bg-[#212121]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg bg-black/5 p-0.5 text-[11px] font-medium dark:bg-white/5">
              {(['active', 'pinned', 'archived', 'trash'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onChangeHistoryFilter(tab)}
                  className={`rounded-md py-1 capitalize transition ${
                    historyFilter === tab
                      ? 'bg-white text-[#0D0D0D] shadow-xs dark:bg-[#2F2F2F] dark:text-white'
                      : 'text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200'
                  }`}
                >
                  {tab === 'active'
                    ? isBn
                      ? 'সব'
                      : 'All'
                    : tab === 'pinned'
                      ? isBn
                        ? 'পিন'
                        : 'Pinned'
                      : tab === 'archived'
                        ? isBn
                          ? 'আর্কাইভ'
                          : 'Archive'
                        : isBn
                          ? 'ট্র্যাশ'
                          : 'Trash'}
                </button>
              ))}
            </div>
          </div>

          {/* Conversation History */}
          <div className="mt-2 flex-1 overflow-y-auto px-2 pb-4">
            {grouped.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-neutral-400">
                {searchQuery
                  ? isBn
                    ? 'কোনো মিল পাওয়া যায়নি।'
                    : 'No matching conversations found.'
                  : historyFilter === 'trash'
                    ? isBn
                      ? 'ট্র্যাশ খালি।'
                      : 'Trash is empty.'
                    : historyFilter === 'archived'
                      ? isBn
                        ? 'আর্কাইভে কোনো চ্যাট নেই।'
                        : 'No archived conversations.'
                      : isBn
                        ? 'নতুন কথা বলা শুরু করুন।'
                        : 'Start a conversation to build your history.'}
              </div>
            ) : (
              grouped.map((group) => (
                <div key={group.label} className="mt-3 first:mt-1">
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-neutral-400">
                    {group.label}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((conv) => {
                      const isActive = activeView === 'chat' && activeConversationId === conv.id;
                      const isEditing = editingId === conv.id;
                      const menuOpen = menuOpenId === conv.id;

                      return (
                        <div key={conv.id} className="group relative">
                          {isEditing ? (
                            <div className="flex items-center gap-1 rounded-xl bg-white px-2 py-1 dark:bg-[#2F2F2F]">
                              <input
                                type="text"
                                autoFocus
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitRename();
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                onBlur={() => void commitRename()}
                                className="w-full bg-transparent text-xs outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void commitRename()}
                                className="text-[#10A37F]"
                                aria-label="Save title"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div
                              className={`flex items-center justify-between rounded-xl px-2.5 transition ${
                                compact ? 'py-1.5' : 'py-2'
                              } ${
                                isActive
                                  ? 'bg-black/8 font-medium text-[#0D0D0D] dark:bg-white/10 dark:text-white'
                                  : 'text-neutral-700 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/6'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectConversation(conv.id);
                                  onCloseMobile();
                                }}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left text-[13px]"
                              >
                                {conv.pinned && <Pin className="h-3 w-3 shrink-0 text-[#10A37F]" />}
                                <span className="truncate">{conv.title}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMenuOpenId(menuOpen ? null : conv.id);
                                }}
                                className="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-neutral-400 opacity-100 transition hover:bg-black/8 hover:text-neutral-900 md:opacity-0 md:group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-white"
                                aria-label="Conversation options"
                              >
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}

                          {menuOpen && (
                            <div
                              className="absolute right-1 top-9 z-30 w-44 rounded-xl border border-black/10 bg-white p-1 shadow-lg dark:border-white/12 dark:bg-[#2A2A2A]"
                              onMouseLeave={() => setMenuOpenId(null)}
                            >
                              {historyFilter !== 'trash' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMenuOpenId(null);
                                      void onTogglePin(conv.id, !conv.pinned);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/8"
                                  >
                                    {conv.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                                    <span>
                                      {conv.pinned
                                        ? isBn
                                          ? 'পিন সরান'
                                          : 'Unpin'
                                        : isBn
                                          ? 'পিন করুন'
                                          : 'Pin'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startRename(conv)}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/8"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>{isBn ? 'নাম বদলান' : 'Rename'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMenuOpenId(null);
                                      void onShareConversation(conv.id);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/8"
                                  >
                                    <Share2 className="h-3.5 w-3.5" />
                                    <span>{isBn ? 'লিংক শেয়ার' : 'Share link'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMenuOpenId(null);
                                      void onToggleArchive(conv.id, !conv.archived);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/8"
                                  >
                                    <Archive className="h-3.5 w-3.5" />
                                    <span>
                                      {conv.archived
                                        ? isBn
                                          ? 'আর্কাইভ থেকে সরান'
                                          : 'Unarchive'
                                        : isBn
                                          ? 'আর্কাইভ করুন'
                                          : 'Archive'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMenuOpenId(null);
                                      void onDeleteConversation(conv.id, false);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>{isBn ? 'ট্র্যাশে পাঠান' : 'Move to Trash'}</span>
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMenuOpenId(null);
                                      void onRestoreConversation(conv.id);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-[#10A37F] hover:bg-black/5 dark:hover:bg-white/8"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    <span>{isBn ? 'ফিরিয়ে আনুন' : 'Restore'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMenuOpenId(null);
                                      void onDeleteConversation(conv.id, true);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-500/10 dark:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>{isBn ? 'স্থায়ীভাবে মুছুন' : 'Delete forever'}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {isCollapsed && <div className="flex-1" />}

      {/* Bottom Profile & Settings Footer */}
      <div className="border-t border-black/8 p-2 dark:border-white/8">
        <div className={`flex items-center gap-1 ${isCollapsed ? 'flex-col' : 'justify-between'}`}>
          <button
            type="button"
            onClick={() => {
              onSelectView('profile');
              onCloseMobile();
            }}
            className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-black/5 dark:hover:bg-white/6 ${
              activeView === 'profile' ? 'bg-black/7 dark:bg-white/10' : ''
            }`}
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="h-7 w-7 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0D0D0D] text-xs font-semibold text-white dark:bg-[#ECECEC] dark:text-[#0D0D0D]">
                {user.name.slice(0, 1).toUpperCase() || <UserIcon className="h-3.5 w-3.5" />}
              </div>
            )}
            {!isCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">{user.name}</div>
                <div className="truncate text-[11px] text-neutral-500 dark:text-neutral-400">
                  {user.email}
                </div>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView('settings');
              onCloseMobile();
            }}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition hover:bg-black/6 active:scale-95 dark:hover:bg-white/8 ${
              activeView === 'settings'
                ? 'bg-black/8 text-[#0D0D0D] dark:bg-white/12 dark:text-white'
                : 'text-neutral-700 dark:text-neutral-200'
            }`}
            title={isBn ? 'সেটিংস' : 'Settings'}
            aria-label="Settings"
          >
            <Settings className="h-5 w-5 icon-bold" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full md:block">{sidebarContent}</div>
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
