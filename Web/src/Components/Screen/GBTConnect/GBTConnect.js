import React, { useState, useEffect, useRef, useContext, useMemo, useCallback } from 'react';
import Backend from '../../Backend/Backend';
import SocketContext from '../../context/SocketContext';
import { useToast } from '../../context/ToastContext';
import { playNotif } from '../../Sound/SoundManager';
import { chatStorage } from './utils/chatStorage';
import { copyToClipboard } from './utils/chatHelpers';
import { Lock } from 'lucide-react';

// Subcomponents
import ChatSidebar from './components/Sidebar/ChatSidebar';
import ChatHeader from './components/ChatArea/ChatHeader';
import MessageList from './components/ChatArea/MessageList';
import MessageInput from './components/ChatArea/MessageInput';
import MessageContextMenu from './components/ChatArea/MessageContextMenu';
import PinnedMessageBanner from './components/ChatArea/PinnedMessageBanner';
import ChatInfoDrawer from './components/Drawers/ChatInfoDrawer';

// Modals
import DirectChatModal from './components/Modals/DirectChatModal';
import GroupChatModal from './components/Modals/GroupChatModal';
import AddMemberModal from './components/Modals/AddMemberModal';
import BroadcastModal from './components/Modals/BroadcastModal';
import ImageLightboxModal from './components/Modals/ImageLightboxModal';
import MemberProfileModal from './components/Modals/MemberProfileModal';
import MessageInfoModal from './components/Modals/MessageInfoModal';
import ForwardMessageModal from './components/Modals/ForwardMessageModal';
import DeleteMessageModal from './components/Modals/DeleteMessageModal';
import TranslateModal from './components/Modals/TranslateModal';

export default function GBTConnect() {
  const socket = useContext(SocketContext);
  const toast = useToast();
  const backend = useMemo(() => new Backend(), []);

  // Current Logged-in User Info
  const currentUserId = parseInt(localStorage.getItem('id') || '1', 10);
  const currentUsername = localStorage.getItem('username') || 'User';
  const currentName = localStorage.getItem('name') || currentUsername;
  const currentUserType = parseInt(localStorage.getItem('userType') || localStorage.getItem('user_type') || '4', 10);

  // Role permissions
  const canCreateGroup = currentUserType === 1 || currentUserType === 2 || currentUserType === 3;
  const canBroadcast = currentUserType === 1;

  // Conversations & Active State
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);

  // Filtering & Tabs
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'direct' | 'group' | 'broadcast'
  const [searchQuery, setSearchQuery] = useState('');
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [showSearchInChat, setShowSearchInChat] = useState(false);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);

  // Typing & Attachments
  const [typingUsers, setTypingUsers] = useState({});
  const typingTimeoutRef = useRef(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [selectedAttachment, setSelectedAttachment] = useState(null);
  const [attachmentPreview, setAttachmentPreview] = useState(null);
  const [broadcastPriority, setBroadcastPriority] = useState('important');
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Directory users
  const [userDirectory, setUserDirectory] = useState([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);

  // Advanced Message Action States
  const [replyingTo, setReplyingTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [contextMenuState, setContextMenuState] = useState(null); // { message, position: {x, y} }
  const [infoModalMessage, setInfoModalMessage] = useState(null);
  const [forwardModalMessage, setForwardModalMessage] = useState(null);
  const [deleteModalMessage, setDeleteModalMessage] = useState(null);
  const [translateModalMessage, setTranslateModalMessage] = useState(null);
  const [imageLightboxUrl, setImageLightboxUrl] = useState(null);
  const [selectedMemberProfile, setSelectedMemberProfile] = useState(null);

  // Creation Modals
  const [showDirectModal, setShowDirectModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);

  // Local Storage state (Pins, Stars, Deleted for me, Translations)
  const [starredIds, setStarredIds] = useState(() => chatStorage.getStarredIds());
  const [deletedForMeIds, setDeletedForMeIds] = useState(() => chatStorage.getDeletedForMeIds());
  const [pinnedIds, setPinnedIds] = useState(() => new Set(chatStorage.getPinsByConv(activeConvId)));
  const [translations, setTranslations] = useState({});

  useEffect(() => {
    if (activeConvId) {
      setPinnedIds(new Set(chatStorage.getPinsByConv(activeConvId)));
    }
  }, [activeConvId]);

  // ---------------- Load Conversations ----------------
  const loadConversations = useCallback(async (autoSelectFirst = false) => {
    try {
      setLoadingConvs(true);
      await backend.init();
      const res = await backend.getChatConversations();
      const convs = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.conversations)
          ? res.conversations
          : Array.isArray(res)
            ? res
            : [];
      setConversations(convs);

      if (convs.length > 0) {
        setActiveConvId((prev) => {
          if (prev && convs.some((c) => String(c.id) === String(prev))) {
            return prev;
          }
          return autoSelectFirst ? convs[0].id : prev || convs[0].id;
        });
      }
      return convs;
    } catch (err) {
      console.error('[GBTConnect] Error loading conversations:', err);
      return [];
    } finally {
      setLoadingConvs(false);
    }
  }, [backend]);

  // ---------------- Load Messages ----------------
  const loadMessages = useCallback(async (convId) => {
    if (!convId) return;
    try {
      setLoadingMessages(true);
      await backend.init();
      const res = await backend.getChatMessages({ conversation_id: convId });
      const loadedMsgs = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.messages)
          ? res.messages
          : Array.isArray(res)
            ? res
            : [];
      setMessages(loadedMsgs);

      // Server is the source of truth for pins (shared) and stars (per user)
      loadedMsgs.forEach((m) => {
        if (m.is_pinned !== undefined) chatStorage.setPinState(convId, m.id, Number(m.is_pinned) === 1);
        if (m.is_starred !== undefined) chatStorage.setStarState(m.id, Number(m.is_starred) === 1);
      });
      setPinnedIds(new Set(chatStorage.getPinsByConv(convId)));
      setStarredIds(chatStorage.getStarredIds());

      // Mark as read in conversation list
      setConversations((prev) =>
        prev.map((c) => (String(c.id) === String(convId) ? { ...c, unread_count: 0 } : c))
      );
    } catch (err) {
      console.error('[GBTConnect] Error loading messages:', err);
    } finally {
      setLoadingMessages(false);
    }
  }, [backend]);

  // ---------------- Load User Directory ----------------
  const loadUserDirectory = useCallback(async () => {
    try {
      setLoadingDirectory(true);
      await backend.init();
      let users = [];
      try {
        const res = await backend.getChatUsers();
        users = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.users)
            ? res.users
            : Array.isArray(res)
              ? res
              : [];
      } catch (e) {
        console.warn('getChatUsers failed, trying getUsers fallback:', e);
      }

      if (users.length === 0) {
        try {
          const res = await backend.getUsers();
          users = Array.isArray(res?.data)
            ? res.data
            : Array.isArray(res?.users)
              ? res.users
              : Array.isArray(res)
                ? res
                : [];
        } catch (e) {
          console.warn('getUsers fallback failed:', e);
        }
      }

      setUserDirectory(users);
    } catch (err) {
      console.error('[GBTConnect] Error loading directory:', err);
    } finally {
      setLoadingDirectory(false);
    }
  }, [backend]);

  // Initial fetch
  useEffect(() => {
    loadConversations(true);
    loadUserDirectory();
  }, [loadConversations, loadUserDirectory]);

  // When active conversation changes, load messages & join room
  useEffect(() => {
    if (activeConvId) {
      loadMessages(activeConvId);
      setReplyingTo(null);
      setEditingMessage(null);
      setTypingUsers({});

      if (socket && socket.connected) {
        socket.emit('chat_join_room', { conversation_id: activeConvId });
      }

      return () => {
        if (socket && socket.connected) {
          socket.emit('chat_leave_room', { conversation_id: activeConvId });
        }
      };
    }
  }, [activeConvId, loadMessages, socket]);

  // ---------------- Socket Event Handlers ----------------
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg) => {
      if (parseInt(msg.conversation_id, 10) === parseInt(activeConvId, 10)) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id || (msg.temp_id && m.temp_id === msg.temp_id))) {
            return prev.map((m) => (m.temp_id === msg.temp_id ? msg : m));
          }
          return [...prev, msg];
        });

        if (parseInt(msg.sender_id, 10) !== currentUserId) {
          playNotif();
        }
      }

      // Update sidebar snippet
      setConversations((prev) => {
        const found = prev.find((c) => c.id === msg.conversation_id);
        if (found) {
          return prev.map((c) =>
            c.id === msg.conversation_id
              ? {
                ...c,
                last_message: msg.attachment_url ? '📎 Attachment' : msg.message,
                last_message_time: msg.created_at || new Date().toISOString(),
                unread_count:
                  c.id === activeConvId
                    ? 0
                    : (parseInt(c.unread_count || 0, 10) + 1)
              }
              : c
          );
        } else {
          loadConversations();
          return prev;
        }
      });
    };

    const handleBroadcastMessage = (bcast) => {
      playNotif();
      if (activeConvId === bcast.conversation_id) {
        setMessages((prev) => [...prev, bcast]);
      }
      loadConversations();
    };

    const handleUserTyping = ({ conversation_id, user_id, username, name }) => {
      if (parseInt(conversation_id, 10) === parseInt(activeConvId, 10) && parseInt(user_id, 10) !== currentUserId) {
        setTypingUsers((prev) => ({ ...prev, [user_id]: name || username }));
      }
    };

    const handleUserStopTyping = ({ conversation_id, user_id }) => {
      if (parseInt(conversation_id, 10) === parseInt(activeConvId, 10)) {
        setTypingUsers((prev) => {
          const updated = { ...prev };
          delete updated[user_id];
          return updated;
        });
      }
    };

    const handleMessageDeleted = ({ message_id, deleted_by, deleted_by_type }) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === message_id
            ? {
              ...m,
              is_deleted: 1,
              deleted_by: deleted_by || m.deleted_by,
              deleted_by_type: deleted_by_type || m.deleted_by_type
            }
            : m
        )
      );
    };

    const handleMessageEdited = ({ message_id, message }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === message_id ? { ...m, message, is_edited: 1 } : m))
      );
    };

    const handleGroupInvited = () => {
      loadConversations();
    };

    const handleParticipantsUpdated = ({ conversation_id, participants }) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversation_id ? { ...c, participants, participant_count: participants.length } : c
        )
      );
    };

    const handleMessagePinned = ({ conversation_id, message_id, is_pinned }) => {
      chatStorage.setPinState(conversation_id, message_id, is_pinned);
      if (String(conversation_id) === String(activeConvId)) {
        setPinnedIds(new Set(chatStorage.getPinsByConv(activeConvId)));
      }
    };

    socket.on('chat_new_message', handleNewMessage);
    socket.on('chat_broadcast_message', handleBroadcastMessage);
    socket.on('chat_user_typing', handleUserTyping);
    socket.on('chat_user_stop_typing', handleUserStopTyping);
    socket.on('chat_message_deleted', handleMessageDeleted);
    socket.on('chat_message_edited', handleMessageEdited);
    socket.on('chat_message_pinned', handleMessagePinned);
    socket.on('chat_group_invited', handleGroupInvited);
    socket.on('chat_participants_updated', handleParticipantsUpdated);

    return () => {
      socket.off('chat_new_message', handleNewMessage);
      socket.off('chat_broadcast_message', handleBroadcastMessage);
      socket.off('chat_user_typing', handleUserTyping);
      socket.off('chat_user_stop_typing', handleUserStopTyping);
      socket.off('chat_message_deleted', handleMessageDeleted);
      socket.off('chat_message_edited', handleMessageEdited);
      socket.off('chat_message_pinned', handleMessagePinned);
      socket.off('chat_group_invited', handleGroupInvited);
      socket.off('chat_participants_updated', handleParticipantsUpdated);
    };
  }, [socket, activeConvId, currentUserId, loadConversations]);

  // ---------------- Typing Broadcast ----------------
  const handleTypingEmit = () => {
    if (!socket || !socket.connected || !activeConvId) return;
    socket.emit('chat_typing', {
      conversation_id: activeConvId,
      user_id: currentUserId,
      username: currentUsername,
      name: currentName
    });

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (socket && socket.connected && activeConvId) {
        socket.emit('chat_stop_typing', {
          conversation_id: activeConvId,
          user_id: currentUserId
        });
      }
    }, 2000);
  };

  // ---------------- Active Conversation Object ----------------
  const activeConversation = conversations.find((c) => String(c.id) === String(activeConvId));
  const isActiveConvBroadcast = activeConversation?.type === 'broadcast';
  const isActiveConvGroup = activeConversation?.type === 'group';

  const canManageActiveGroup =
    isActiveConvGroup &&
    (currentUserType === 1 ||
      currentUserType === 2 ||
      currentUserType === 3 ||
      activeConversation?.created_by === currentUserId);

  // ---------------- Send Message ----------------
  const handleSendMessage = async () => {
    if ((!inputText.trim() && !selectedAttachment) || !activeConvId || sendingMessage) return;

    if (isActiveConvBroadcast && currentUserType !== 1) {
      toast.error('Only Super Admins (Type 1) can post messages in broadcast channels');
      return;
    }

    const messageText = inputText.trim();
    const tempId = `temp_${Date.now()}`;
    setSendingMessage(true);

    let uploadedAttachment = null;
    if (selectedAttachment) {
      try {
        await backend.init();
        const formData = new FormData();
        formData.append('file', selectedAttachment);
        const uploadRes = await backend.uploadChatAttachment(formData);
        if (uploadRes && (uploadRes.success || uploadRes.url || uploadRes.data?.url)) {
          uploadedAttachment = uploadRes.data || uploadRes;
        }
      } catch (err) {
        console.error('[GBTConnect] Error uploading attachment:', err);
      }

      // If server upload did not return a URL, fallback to base64 Data URL
      if (!uploadedAttachment?.url) {
        const fileDataUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve(e.target?.result);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(selectedAttachment);
        });
        if (fileDataUrl) {
          uploadedAttachment = {
            url: fileDataUrl,
            name: selectedAttachment.name,
            type: selectedAttachment.type,
            size: `${(selectedAttachment.size / 1024).toFixed(1)} KB`
          };
        }
      }
    }

    const payload = {
      conversation_id: activeConvId,
      message: messageText,
      temp_id: tempId,
      reply_to_id: replyingTo?.id || null,
      reply_to_sender: replyingTo?.sender_name || null,
      reply_to_text: replyingTo ? (replyingTo.attachment_url ? '📎 Attachment' : replyingTo.message) : null,
      attachment_url: uploadedAttachment?.url || null,
      attachment_name: uploadedAttachment?.name || selectedAttachment?.name || null,
      attachment_type: uploadedAttachment?.type || selectedAttachment?.type || null,
      attachment_size: uploadedAttachment?.size || (selectedAttachment ? `${(selectedAttachment.size / 1024).toFixed(1)} KB` : null),
      priority: isActiveConvBroadcast ? broadcastPriority : 'normal'
    };

    // Optimistic UI update
    const optimisticMsg = {
      ...payload,
      id: tempId,
      sender_id: currentUserId,
      sender_name: currentName,
      sender_type: currentUserType,
      created_at: new Date().toISOString(),
      status: 'sending'
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    setInputText('');
    setSelectedAttachment(null);
    setAttachmentPreview(null);
    setReplyingTo(null);

    try {
      await backend.init();
      const res = await backend.sendChatMessage(payload);
      if (res && res.success) {
        setMessages((prev) =>
          prev.map((m) => (m.temp_id === tempId ? { ...res.data, temp_id: tempId, status: 'sent' } : m))
        );
        if (socket && socket.connected) {
          socket.emit('chat_stop_typing', {
            conversation_id: activeConvId,
            user_id: currentUserId
          });
        }
      }
    } catch (err) {
      console.error('[GBTConnect] Error sending message:', err);
    } finally {
      setSendingMessage(false);
    }
  };

  // ---------------- Message Context Menu Trigger ----------------
  const handleOpenContextMenu = (position, message) => {
    setContextMenuState({
      message,
      position
    });
  };

  // ---------------- Actions: Reply, Copy, Edit, Delete, Pin, Star, Translate, Forward ----------------
  const handleReply = (message) => {
    setReplyingTo(message);
    setEditingMessage(null);
  };

  const handleCopy = (text) => {
    copyToClipboard(text);
    toast.success('Message copied to clipboard!');
  };

  const handleStartEdit = (message) => {
    setEditingMessage(message);
    setReplyingTo(null);
    setInputText(message.message || '');
  };

  const handleSaveEdit = async () => {
    if (!editingMessage || !inputText.trim()) return;
    const msgId = editingMessage.id;
    const updatedText = inputText.trim();

    // Optimistic update
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, message: updatedText, is_edited: 1 } : m))
    );
    setEditingMessage(null);
    setInputText('');

    try {
      await backend.init();
      const res = await backend.editChatMessage({
        message_id: msgId,
        conversation_id: activeConvId,
        message: updatedText
      });
      // The server pushes the edit to everyone in the conversation
      if (!res || res.error !== 'False') {
        toast.error(res?.message || 'Could not edit message');
        loadMessages(activeConvId);
      }
    } catch (err) {
      console.error('[GBTConnect] Error editing message:', err);
      toast.error('Could not edit message');
      loadMessages(activeConvId);
    }
  };

  const handleDeleteForMe = (message) => {
    chatStorage.addDeletedForMe(message.id);
    setDeletedForMeIds((prev) => new Set([...prev, message.id, String(message.id)]));
  };

  const handleDeleteForEveryone = async (message) => {
    const msgId = message.id;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
            ...m,
            is_deleted: 1,
            deleted_by: currentName,
            deleted_by_type: currentUserType
          }
          : m
      )
    );

    try {
      await backend.init();
      const res = await backend.deleteChatMessage({
        message_id: msgId,
        delete_for_everyone: true,
        deleted_by: currentName,
        deleted_by_type: currentUserType
      });
      // The server pushes the deletion to everyone in the conversation
      if (!res || res.error !== 'False') {
        toast.error(res?.message || 'Could not delete message');
        loadMessages(activeConvId);
      }
    } catch (err) {
      console.error('[GBTConnect] Error deleting message:', err);
    }
  };

  const handleTogglePin = async (message) => {
    const convId = activeConvId;
    const isNowPinned = chatStorage.togglePin(convId, message.id);
    setPinnedIds(new Set(chatStorage.getPinsByConv(convId)));
    const revert = (msg) => {
      chatStorage.setPinState(convId, message.id, !isNowPinned);
      setPinnedIds(new Set(chatStorage.getPinsByConv(convId)));
      toast.error(msg || 'Could not update pin');
    };
    try {
      await backend.init();
      const res = await backend.pinChatMessage({
        conversation_id: convId,
        message_id: message.id,
        is_pinned: isNowPinned
      });
      if (!res || res.error !== 'False') revert(res?.message);
    } catch (err) {
      console.warn('[GBTConnect] Error syncing pin to backend:', err);
      revert();
    }
  };

  const handleToggleStar = async (message) => {
    const isNowStarred = chatStorage.toggleStar(message.id);
    setStarredIds(chatStorage.getStarredIds());
    const revert = (msg) => {
      chatStorage.setStarState(message.id, !isNowStarred);
      setStarredIds(chatStorage.getStarredIds());
      toast.error(msg || 'Could not update star');
    };
    try {
      await backend.init();
      const res = await backend.starChatMessage({
        message_id: message.id,
        is_starred: isNowStarred
      });
      if (!res || res.error !== 'False') revert(res?.message);
    } catch (err) {
      console.warn('[GBTConnect] Error syncing star to backend:', err);
      revert();
    }
  };

  const handleApplyTranslation = (msgId, translatedText, lang) => {
    chatStorage.setCachedTranslation(msgId, lang, translatedText);
    setTranslations((prev) => ({ ...prev, [msgId]: translatedText }));
  };

  const handleForwardMessage = async (message, selectedItems) => {
    try {
      await backend.init();

      for (const item of selectedItems) {
        let convId = item.id;
        if (item.type === 'user') {
          const resDirect = await backend.createDirectChat({ recipient_id: item.id });
          const newConv = resDirect?.data || resDirect;
          if (newConv && newConv.id) {
            convId = newConv.id;
          }
        }

        if (convId) {
          const payload = {
            conversation_id: convId,
            message: message.message || '',
            attachment_url: message.attachment_url || null,
            attachment_name: message.attachment_name || null,
            attachment_type: message.attachment_type || null,
            attachment_size: message.attachment_size || null,
            is_forwarded: 1
          };
          const res = await backend.sendChatMessage(payload);

          if (String(convId) === String(activeConvId)) {
            const newMsg = res?.data || {
              ...payload,
              id: Date.now(),
              sender_id: currentUserId,
              sender_name: currentName,
              sender_type: currentUserType,
              created_at: new Date().toISOString()
            };
            setMessages((prev) => [...prev, newMsg]);
          }
        }
      }

      loadConversations();
    } catch (err) {
      console.error('[GBTConnect] Error forwarding message:', err);
    }
  };

  const handleReaction = (message, emoji) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== message.id) return m;
        const currentReactions = { ...(m.reactions || {}) };
        currentReactions[emoji] = (currentReactions[emoji] || 0) + 1;
        return { ...m, reactions: currentReactions };
      })
    );
  };

  const handleJumpToMessage = (msgId) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-blue-500', 'rounded-2xl', 'transition-all');
      setTimeout(() => {
        el.classList.remove('ring-2', 'ring-blue-500');
      }, 2000);
    }
  };

  // ---------------- Modals Actions ----------------
  const handleSelectDirectUser = async (targetUserId) => {
    try {
      setShowDirectModal(false);
      setSelectedMemberProfile(null);
      if (!targetUserId) return;

      // 1. Check if direct chat already exists in conversation list
      const existingConv = conversations.find(
        (c) =>
          c.type === 'direct' &&
          (String(c.other_user?.id) === String(targetUserId) ||
            String(c.other_user_id) === String(targetUserId) ||
            String(c.recipient_id) === String(targetUserId) ||
            String(c.user_id) === String(targetUserId) ||
            (Array.isArray(c.participants) &&
              c.participants.some(
                (p) => String(p.user_id || p.id) === String(targetUserId)
              )))
      );

      if (existingConv && existingConv.id) {
        setActiveConvId(existingConv.id);
        return;
      }

      // 2. Create direct chat via backend
      await backend.init();
      const res = await backend.createDirectChat({
        recipient_id: targetUserId,
        target_user_id: targetUserId,
        user_id: targetUserId,
        other_user_id: targetUserId
      });
      const newConv = res?.data || res?.conversation || res;
      const convId = newConv?.id || res?.conversation_id || res?.id || res?.data?.id;

      const loadedList = await loadConversations();
      if (convId) {
        setActiveConvId(convId);
      } else if (Array.isArray(loadedList)) {
        const found = loadedList.find(
          (c) =>
            c.type === 'direct' &&
            (String(c.other_user?.id) === String(targetUserId) ||
              String(c.other_user_id) === String(targetUserId) ||
              String(c.recipient_id) === String(targetUserId) ||
              String(c.user_id) === String(targetUserId) ||
              (Array.isArray(c.participants) &&
                c.participants.some(
                  (p) => String(p.user_id || p.id) === String(targetUserId)
                )))
        );
        if (found?.id) {
          setActiveConvId(found.id);
        }
      }
    } catch (err) {
      console.error('[GBTConnect] Error starting direct chat:', err);
    }
  };

  const handleCreateGroup = async (groupData) => {
    try {
      await backend.init();
      const res = await backend.createGroupChat(groupData);
      if (res && (res.success || res.error === 'False' || res.data)) {
        await loadConversations();
        if (res.data?.id) setActiveConvId(res.data.id);
      }
    } catch (err) {
      console.error('[GBTConnect] Error creating group:', err);
    }
  };

  const handleAddMembersToGroup = async (userIds) => {
    try {
      await backend.init();
      const res = await backend.updateGroupParticipants({
        conversation_id: activeConvId,
        add_user_ids: userIds
      });
      if (res && (res.success || res.error === 'False')) {
        await loadConversations();
      }
    } catch (err) {
      console.error('[GBTConnect] Error adding members:', err);
    }
  };

  const handleRemoveMember = async (userId) => {
    try {
      await backend.init();
      const res = await backend.updateGroupParticipants({
        conversation_id: activeConvId,
        remove_user_ids: [userId]
      });
      if (res && (res.success || res.error === 'False')) {
        await loadConversations();
      }
    } catch (err) {
      console.error('[GBTConnect] Error removing member:', err);
    }
  };

  const handleCreateBroadcast = async (broadcastData) => {
    try {
      await backend.init();
      const res = await backend.createBroadcastMessage(broadcastData);
      if (res && (res.success || res.error === 'False')) {
        await loadConversations();
      }
    } catch (err) {
      console.error('[GBTConnect] Error creating broadcast:', err);
    }
  };

  // ---------------- Filtered Data ----------------
  const pinnedMessagesList = useMemo(() => {
    return messages.filter((m) => {
      const isP = pinnedIds.has(m.id) || pinnedIds.has(String(m.id)) || (m.id && pinnedIds.has(Number(m.id)));
      return isP && m.is_deleted !== 1;
    });
  }, [messages, pinnedIds]);

  const visibleMessages = useMemo(() => {
    return messages.filter((m) => {
      if (currentUserType !== 1 && (deletedForMeIds.has(m.id) || deletedForMeIds.has(String(m.id)))) return false;
      if (!messageSearchQuery.trim()) return true;
      const q = messageSearchQuery.toLowerCase();
      return (
        (m.message || '').toLowerCase().includes(q) ||
        (m.sender_name || '').toLowerCase().includes(q)
      );
    });
  }, [messages, deletedForMeIds, messageSearchQuery, currentUserType]);

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (activeTab === 'direct' && c.type !== 'direct') return false;
      if (activeTab === 'group' && c.type !== 'group') return false;
      if (activeTab === 'broadcast' && c.type !== 'broadcast') return false;

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const titleMatch = (c.display_title || c.title || '').toLowerCase().includes(query);
        const lastMsgMatch = (c.last_message || '').toLowerCase().includes(query);
        const userMatch =
          c.other_user?.username?.toLowerCase().includes(query) ||
          c.other_user?.department?.toLowerCase().includes(query);
        return titleMatch || lastMsgMatch || userMatch;
      }
      return true;
    });
  }, [conversations, activeTab, searchQuery]);

  const sharedMediaFiles = useMemo(() => {
    return messages.filter((m) => m.attachment_url && m.is_deleted !== 1 && !deletedForMeIds.has(m.id));
  }, [messages, deletedForMeIds]);

  const existingParticipantIds = useMemo(() => {
    return (activeConversation?.participants || []).map((p) => p.user_id);
  }, [activeConversation]);

  const nonMemberUsers = useMemo(() => {
    return userDirectory.filter((u) => u.id !== currentUserId && !existingParticipantIds.includes(u.id));
  }, [userDirectory, existingParticipantIds, currentUserId]);

  return (
    <div className="flex flex-1 h-full w-full overflow-hidden rounded-none md:rounded-2xl bg-white dark:bg-slate-900 border-0 md:border border-slate-200/80 dark:border-slate-800 shadow-none md:shadow-xl transition-all">
      {/* ─── LEFT SIDEBAR ─── */}
      <ChatSidebar
        conversations={filteredConversations}
        activeConvId={activeConvId}
        onSelectConversation={(id) => setActiveConvId(id)}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        loadingConvs={loadingConvs}
        canCreateGroup={canCreateGroup}
        canBroadcast={canBroadcast}
        onOpenDirectModal={() => {
          loadUserDirectory();
          setShowDirectModal(true);
        }}
        onOpenGroupModal={() => setShowGroupModal(true)}
        onOpenBroadcastModal={() => setShowBroadcastModal(true)}
        onRefresh={() => loadConversations()}
      />

      {/* ─── MAIN CHAT AREA ─── */}
      <div className={`flex-1 flex-col h-full bg-slate-50/50 dark:bg-slate-950/40 min-w-0 relative w-full ${
        activeConvId ? 'flex' : 'hidden md:flex'
      }`}>
        {activeConversation ? (
          <>
            {/* Header */}
            <ChatHeader
              activeConversation={activeConversation}
              typingUsers={typingUsers}
              showSearch={showSearchInChat}
              setShowSearch={setShowSearchInChat}
              messageSearchQuery={messageSearchQuery}
              setMessageSearchQuery={setMessageSearchQuery}
              showInfoDrawer={showInfoDrawer}
              setShowInfoDrawer={setShowInfoDrawer}
              onBackMobile={() => setActiveConvId(null)}
            />

            {/* Pinned Messages Banner */}
            <PinnedMessageBanner
              pinnedMessages={pinnedMessagesList}
              onJumpToMessage={handleJumpToMessage}
              onUnpin={(msg) => handleTogglePin(msg)}
            />

            {/* Message List */}
            <MessageList
              messages={visibleMessages}
              currentUserId={currentUserId}
              currentUserType={currentUserType}
              isGroup={isActiveConvGroup}
              loadingMessages={loadingMessages}
              pinnedIds={pinnedIds}
              starredIds={starredIds}
              translations={translations}
              typingUsers={typingUsers}
              showScrollBottom={showScrollBottom}
              onScrollToBottom={() => { }}
              onContextMenu={handleOpenContextMenu}
              onImageClick={(url) => setImageLightboxUrl(url)}
              onReply={handleReply}
              onReaction={handleReaction}
              onJumpToQuotedMessage={handleJumpToMessage}
              onToggleStar={handleToggleStar}
            />

            {/* Message Input Footer */}
            {isActiveConvBroadcast && currentUserType !== 1 ? (
              <div className="p-4 bg-slate-50/90 dark:bg-slate-900/90 border-t border-slate-200/80 dark:border-slate-800 text-center flex items-center justify-center select-none animate-in fade-in duration-150">
                <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 text-xs font-bold shadow-2xs">
                  <Lock size={15} className="text-amber-500 shrink-0" />
                  <span>Only Super Admins can send messages in this broadcast channel</span>
                </div>
              </div>
            ) : (
              <MessageInput
                inputText={inputText}
                setInputText={setInputText}
                sendingMessage={sendingMessage}
                onSendMessage={handleSendMessage}
                onTyping={handleTypingEmit}
                replyingTo={replyingTo}
                onCancelReply={() => setReplyingTo(null)}
                editingMessage={editingMessage}
                onCancelEdit={() => {
                  setEditingMessage(null);
                  setInputText('');
                }}
                onSaveEdit={handleSaveEdit}
                selectedAttachment={selectedAttachment}
                setSelectedAttachment={setSelectedAttachment}
                attachmentPreview={attachmentPreview}
                setAttachmentPreview={setAttachmentPreview}
                isBroadcast={isActiveConvBroadcast}
                broadcastPriority={broadcastPriority}
                setBroadcastPriority={setBroadcastPriority}
                showEmojiPicker={showEmojiPicker}
                setShowEmojiPicker={setShowEmojiPicker}
              />
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
            <h3 className="font-bold text-base text-slate-700 dark:text-slate-300">
              Welcome to GBT Connect
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm">
              Select an existing chat from the left or start a new direct or group chat.
            </p>
          </div>
        )}
      </div>

      {/* ─── RIGHT CHAT INFO DRAWER ─── */}
      <ChatInfoDrawer
        isOpen={showInfoDrawer}
        onClose={() => setShowInfoDrawer(false)}
        activeConversation={activeConversation}
        currentUserId={currentUserId}
        canManageActiveGroup={canManageActiveGroup}
        onOpenAddMemberModal={() => setShowAddMemberModal(true)}
        onRemoveMember={handleRemoveMember}
        onOpenMemberProfile={(m) => setSelectedMemberProfile(m)}
        onImageClick={(url) => setImageLightboxUrl(url)}
        sharedMediaFiles={sharedMediaFiles}
      />

      {/* ─── FLOATING CONTEXT MENU (ON LONG PRESS / RIGHT CLICK) ─── */}
      {contextMenuState && (
        <MessageContextMenu
          menuPosition={contextMenuState.position}
          message={contextMenuState.message}
          currentUserId={currentUserId}
          currentUserType={currentUserType}
          isPinned={pinnedIds.has(contextMenuState.message?.id) || pinnedIds.has(String(contextMenuState.message?.id))}
          isStarred={starredIds.has(contextMenuState.message?.id) || starredIds.has(String(contextMenuState.message?.id))}
          onClose={() => setContextMenuState(null)}
          onReply={(msg) => handleReply(msg)}
          onCopy={(text) => handleCopy(text)}
          onForward={(msg) => setForwardModalMessage(msg)}
          onEdit={(msg) => handleStartEdit(msg)}
          onDelete={(msg) => setDeleteModalMessage(msg)}
          onInfo={(msg) => setInfoModalMessage(msg)}
          onTogglePin={(msg) => handleTogglePin(msg)}
          onToggleStar={(msg) => handleToggleStar(msg)}
          onTranslate={(msg) => setTranslateModalMessage(msg)}
          onReaction={(msg, emoji) => handleReaction(msg, emoji)}
        />
      )}

      {/* ─── MODALS ─── */}
      <DirectChatModal
        isOpen={showDirectModal}
        onClose={() => setShowDirectModal(false)}
        users={userDirectory.filter((u) => String(u.id) !== String(currentUserId))}
        loadingUsers={loadingDirectory}
        onSelectUser={handleSelectDirectUser}
      />

      <GroupChatModal
        isOpen={showGroupModal}
        onClose={() => setShowGroupModal(false)}
        users={userDirectory.filter((u) => String(u.id) !== String(currentUserId))}
        onCreateGroup={handleCreateGroup}
      />

      <AddMemberModal
        isOpen={showAddMemberModal}
        onClose={() => setShowAddMemberModal(false)}
        users={nonMemberUsers}
        onAddMembers={handleAddMembersToGroup}
      />

      <BroadcastModal
        isOpen={showBroadcastModal}
        onClose={() => setShowBroadcastModal(false)}
        onCreateBroadcast={handleCreateBroadcast}
      />

      <ImageLightboxModal
        imageUrl={imageLightboxUrl}
        onClose={() => setImageLightboxUrl(null)}
      />

      <MemberProfileModal
        isOpen={!!selectedMemberProfile}
        member={selectedMemberProfile}
        onClose={() => setSelectedMemberProfile(null)}
        onStartDirectChat={handleSelectDirectUser}
        onCopySuccess={(label) => toast.success(`${label} copied!`)}
      />

      <MessageInfoModal
        isOpen={!!infoModalMessage}
        message={infoModalMessage}
        onClose={() => setInfoModalMessage(null)}
      />

      <ForwardMessageModal
        isOpen={!!forwardModalMessage}
        message={forwardModalMessage}
        conversations={conversations}
        users={userDirectory.filter((u) => String(u.id) !== String(currentUserId))}
        onClose={() => setForwardModalMessage(null)}
        onForward={handleForwardMessage}
      />

      <DeleteMessageModal
        isOpen={!!deleteModalMessage}
        message={deleteModalMessage}
        currentUserId={currentUserId}
        currentUserType={currentUserType}
        onClose={() => setDeleteModalMessage(null)}
        onDeleteForMe={handleDeleteForMe}
        onDeleteForEveryone={handleDeleteForEveryone}
      />

      <TranslateModal
        isOpen={!!translateModalMessage}
        message={translateModalMessage}
        onClose={() => setTranslateModalMessage(null)}
        onApplyTranslation={handleApplyTranslation}
      />
    </div>
  );
}
