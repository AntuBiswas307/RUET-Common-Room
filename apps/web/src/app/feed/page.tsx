'use client';

import { useEffect, useState, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ThumbsUp,
  Lightbulb,
  Handshake,
  MessageSquare,
  Pencil,
  Trash2,
  Flag,
  X,
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Smile,
  Meh,
  Frown,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  BookOpen,
  FolderOpen,
  Search,
  GraduationCap,
  Calendar,
  Briefcase,
  ShoppingBag,
  Home,
  Sparkles,
  AlertCircle,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
} from 'lucide-react';
import { POST_CATEGORIES, UserProfile } from '@ruet/shared';
import { useAuth } from '../../context/AuthContext';
import { ReportModal } from '../../components/ReportModal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { resolveMediaUrl } from '../../lib/media';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

function renderCategoryIcon(slug: string, size = 16) {
  switch (slug) {
    case 'all':
      return <LayoutGrid size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'academic-help':
      return <BookOpen size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'course-materials':
      return <FolderOpen size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'lost-and-found':
      return <Search size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'teacher-reviews':
      return <GraduationCap size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'events-announcements':
      return <Calendar size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'career-internships':
      return <Briefcase size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'buy-sell-exchange':
      return <ShoppingBag size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'housing-roommates':
      return <Home size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'clubs-activities':
      return <Sparkles size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'complaints-suggestions':
      return <AlertCircle size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    case 'anonymous-confessions':
      return <Lock size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
    default:
      return <MessageSquare size={size} strokeWidth={2} style={{ flexShrink: 0 }} />;
  }
}

interface PostAuthor {
  id: string;
  displayName: string;
  profilePictureUrl?: string;
  department?: string;
  series?: string;
  role: string;
  isAnonymous: boolean;
}

interface SentimentReport {
  status: 'pending' | 'completed' | 'failed' | 'not_applicable';
  sentiment?: 'positive' | 'neutral' | 'negative' | 'mixed';
  confidence?: number;
  explanation?: string;
  emotions?: string[];
  modelUsed?: string;
  error?: string;
  generatedAt?: string;
}

interface PostItem {
  id: string;
  author: PostAuthor;
  category: string;
  content: string;
  images: Array<{ url: string; pathname: string; contentType?: string; sizeBytes?: number; altText?: string }>;
  isAnonymous: boolean;
  reactionsCount: { like: number; insightful: number; support: number };
  userReactions: string[];
  commentsCount: number;
  moderationStatus: string;
  sentimentReport?: SentimentReport;
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

interface CommentAuthor {
  id: string;
  displayName: string;
  profilePictureUrl?: string;
  department?: string;
  series?: string;
  role: string;
  isAnonymous: boolean;
}

interface CommentItem {
  id: string;
  postId: string;
  author: CommentAuthor;
  content: string;
  isAnonymous: boolean;
  moderationStatus: string;
  isEdited: boolean;
  parentCommentId?: string | null;
  likesCount: number;
  hasLiked?: boolean;
  repliesCount?: number;
  replies?: CommentItem[];
  createdAt: string;
  updatedAt: string;
}

function FeedPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const targetPostId = searchParams?.get('post');
  const targetCommentId = searchParams?.get('comment');
  const targetReplyId = searchParams?.get('reply');
  const categoryQueryParam = searchParams?.get('category');

  const { user: authUser, loading: authLoading, logout, checkAuth } = useAuth();
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(authUser);
  const [loading, setLoading] = useState(authLoading);

  // Derived authorization & reporting permission:
  // Role is strictly verified from server session.
  // Super Admin can NEVER report content (moderators review/resolve reports, ordinary students report).
  // Also protects against briefly displaying report buttons while session/role is resolving.
  const isAuthResolving = authLoading || loading;
  const effectiveUser = currentUser || authUser;
  const isSuperAdmin = effectiveUser?.role === 'superadmin';
  const canReportContent = !isAuthResolving && Boolean(effectiveUser) && !isSuperAdmin;

  // Targeted navigation & highlighting state
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null);
  const targetedNavHandledRef = useRef<string | null>(null);
  const [postsLoading, setPostsLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<string>(() => {
    if (categoryQueryParam && POST_CATEGORIES.some((c) => c.slug === categoryQueryParam)) {
      return categoryQueryParam;
    }
    return 'all';
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileCategoryOpen, setIsMobileCategoryOpen] = useState<boolean>(false);
  const categoryDrawerRef = useRef<HTMLDialogElement | null>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [expandedExplanation, setExpandedExplanation] = useState<Record<string, boolean>>({});
  const [pendingReactions, setPendingReactions] = useState<Record<string, boolean>>({});

  // Post & Comment Deletion state
  const [deletingPosts, setDeletingPosts] = useState<Record<string, boolean>>({});
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<
    | { kind: 'post'; postId: string }
    | { kind: 'comment'; postId: string; commentId: string; isReply: boolean; parentCommentId?: string }
    | null
  >(null);
  const [deleteConfirmError, setDeleteConfirmError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ title: string; description: string } | null>(null);
  const [feedFeedback, setFeedFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [dismissedPasswordBanner, setDismissedPasswordBanner] = useState(false);

  // Content Reporting Modal state
  const [reportingTarget, setReportingTarget] = useState<{
    type: 'post' | 'comment';
    id: string;
    snippet?: string;
  } | null>(null);

  // Post Editing state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostContent, setEditPostContent] = useState<string>('');
  const [editPostCategory, setEditPostCategory] = useState<string>('general');
  const [editPostImages, setEditPostImages] = useState<
    Array<{ url: string; pathname: string; contentType?: string; sizeBytes?: number; altText?: string }>
  >([]);
  const [savingPostEdit, setSavingPostEdit] = useState(false);
  const [editPostError, setEditPostError] = useState<string | null>(null);
  const [uploadingEditImage, setUploadingEditImage] = useState(false);

  // Comments state
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [postComments, setPostComments] = useState<Record<string, CommentItem[]>>({});
  const [loadingComments, setLoadingComments] = useState<Record<string, boolean>>({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [commentAnonymous, setCommentAnonymous] = useState<Record<string, boolean>>({});
  const [submittingComment, setSubmittingComment] = useState<Record<string, boolean>>({});
  const [commentErrors, setCommentErrors] = useState<Record<string, string | null>>({});
  const [deletingComments, setDeletingComments] = useState<Record<string, boolean>>({});

  // Editing comment state (both top-level comments and replies)
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState<string>('');
  const [savingCommentEdit, setSavingCommentEdit] = useState(false);
  const [editingCommentError, setEditingCommentError] = useState<string | null>(null);

  // Comment Likes state
  const [pendingCommentLikes, setPendingCommentLikes] = useState<Record<string, boolean>>({});

  // Replies state
  const [activeReplyParentId, setActiveReplyParentId] = useState<string | null>(null);
  const [replyInputs, setReplyInputs] = useState<Record<string, string>>({});
  const [replyAnonymous, setReplyAnonymous] = useState<Record<string, boolean>>({});
  const [submittingReply, setSubmittingReply] = useState<Record<string, boolean>>({});
  const [replyErrors, setReplyErrors] = useState<Record<string, string | null>>({});
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});

  // Lightbox modal state for viewing images in the same tab
  const [lightboxImage, setLightboxImage] = useState<{ url: string; altText?: string } | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (lightboxImage) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [lightboxImage]);

  // Sync session from AuthContext
  useEffect(() => {
    setCurrentUser(authUser);
    setLoading(authLoading);
  }, [authUser, authLoading]);

  // Hydrate persisted sidebar collapsed state
  useEffect(() => {
    try {
      const saved = localStorage.getItem('ruet_sidebar_collapsed');
      if (saved === 'true') setIsSidebarCollapsed(true);
    } catch {}
  }, []);

  // Sync ?category= URL query param into activeCategory
  useEffect(() => {
    if (categoryQueryParam && POST_CATEGORIES.some((c) => c.slug === categoryQueryParam)) {
      setActiveCategory(categoryQueryParam);
    } else if (!categoryQueryParam && !targetPostId) {
      setActiveCategory((prev) => prev);
    }
  }, [categoryQueryParam, targetPostId]);

  // Manage mobile category <dialog> drawer open/close state
  useEffect(() => {
    const drawer = categoryDrawerRef.current;
    if (!drawer) return;
    if (isMobileCategoryOpen) {
      if (!drawer.open) drawer.showModal();
    } else if (drawer.open) {
      drawer.close();
    }
  }, [isMobileCategoryOpen]);

  function handleSelectCategory(slug: string) {
    setActiveCategory(slug);
    setIsMobileCategoryOpen(false);
    const params = new URLSearchParams(searchParams?.toString() || '');
    params.delete('post');
    params.delete('comment');
    params.delete('reply');
    if (slug === 'all') {
      params.delete('category');
    } else {
      params.set('category', slug);
    }
    const qs = params.toString();
    router.replace(qs ? `/feed?${qs}` : '/feed', { scroll: false });
  }

  function handleToggleSidebar() {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ruet_sidebar_collapsed', String(next));
      } catch {}
      return next;
    });
  }

  // Fetch posts by category with 12 posts per page limit
  const fetchPosts = useCallback(async () => {
    setPostsLoading(true);
    setNextCursor(null);
    setHasMore(false);
    try {
      const baseParam = activeCategory === 'all' ? '' : `category=${encodeURIComponent(activeCategory)}&`;
      const url = `${API_BASE}/posts?${baseParam}limit=12`;

      const res = await fetch(url, { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.posts) {
          setPosts(json.data.posts);
          const cursor = json.meta?.nextCursor || json.data?.nextCursor || null;
          setNextCursor(cursor);
          setHasMore(Boolean(json.meta?.hasMore ?? json.data?.hasMore ?? (cursor !== null)));
        }
      }
    } catch (err) {
      console.error('Failed to load posts', err);
    } finally {
      setPostsLoading(false);
    }
  }, [activeCategory]);

  // Load next page of posts using cursor pagination
  async function loadMorePosts() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const baseParam = activeCategory === 'all' ? '' : `category=${encodeURIComponent(activeCategory)}&`;
      const url = `${API_BASE}/posts?${baseParam}limit=12&cursor=${encodeURIComponent(nextCursor)}`;

      const res = await fetch(url, { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.posts) {
          setPosts((prev) => [...prev, ...json.data.posts]);
          const cursor = json.meta?.nextCursor || json.data?.nextCursor || null;
          setNextCursor(cursor);
          setHasMore(Boolean(json.meta?.hasMore ?? json.data?.hasMore ?? (cursor !== null)));
        }
      }
    } catch (err) {
      console.error('Failed to load more posts', err);
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    fetchPosts();
  }, [fetchPosts]);

  // Automatically handle targeted navigation from notification clicks (?post=...&comment=...&reply=...)
  useEffect(() => {
    if (!targetPostId) return;

    const navKey = `${targetPostId}-${targetCommentId || ''}-${targetReplyId || ''}`;
    if (targetedNavHandledRef.current === navKey) return;

    let isMounted = true;

    async function handleTargetedNavigation() {
      // 1. Check if post is currently loaded in posts list
      let targetPost = posts.find((p) => p.id === targetPostId);

      // If not present in current 12-post page, fetch it directly
      if (!targetPost) {
        try {
          const res = await fetch(`${API_BASE}/posts/${targetPostId}`, {
            credentials: 'include',
          });
          if (!res.ok) {
            targetedNavHandledRef.current = navKey;
            if (res.status === 404) {
              setFeedFeedback({
                type: 'error',
                text: 'The requested post could not be found or has been deleted.',
              });
            } else if (res.status === 410) {
              setFeedFeedback({
                type: 'error',
                text: 'This post was removed by community moderators.',
              });
            } else {
              setFeedFeedback({
                type: 'error',
                text: 'Unable to load the requested post.',
              });
            }
            return;
          }

          const json = await res.json();
          if (json.success && json.data?.post) {
            targetPost = json.data.post;
            if (isMounted) {
              setPosts((prev) => {
                if (prev.some((p) => p.id === targetPost!.id)) return prev;
                return [targetPost!, ...prev];
              });
            }
          }
        } catch (err) {
          console.error('[FeedPage] Error loading targeted post:', err);
          targetedNavHandledRef.current = navKey;
          setFeedFeedback({
            type: 'error',
            text: 'An error occurred while loading the targeted post.',
          });
          return;
        }
      }

      if (!isMounted) return;

      // 2. If target is a comment or reply, ensure comments are loaded and verified
      if (targetCommentId || targetReplyId) {
        setExpandedComments((prev) => ({ ...prev, [targetPostId!]: true }));

        let comments = postComments[targetPostId!];
        if (!comments) {
          try {
            const commentsRes = await fetch(`${API_BASE}/posts/${targetPostId}/comments`, {
              credentials: 'include',
            });
            if (commentsRes.ok) {
              const cJson = await commentsRes.json();
              if (cJson.success && Array.isArray(cJson.data?.comments)) {
                comments = cJson.data.comments;
                if (isMounted) {
                  setPostComments((prev) => ({ ...prev, [targetPostId!]: cJson.data.comments }));
                }
              }
            } else {
              targetedNavHandledRef.current = navKey;
              setFeedFeedback({
                type: 'error',
                text: 'Unable to load comments for this post.',
              });
              return;
            }
          } catch (err) {
            console.error('[FeedPage] Error loading comments for targeted post:', err);
            targetedNavHandledRef.current = navKey;
            return;
          }
        }

        if (!isMounted) return;

        // Verify target existence in loaded comments data
        if (comments) {
          if (targetReplyId) {
            const replyExists = comments.some(
              (c) =>
                c.id === targetReplyId ||
                (c.replies && c.replies.some((r) => r.id === targetReplyId))
            );
            if (!replyExists) {
              targetedNavHandledRef.current = navKey;
              setFeedFeedback({
                type: 'error',
                text: 'The targeted reply could not be found or has been deleted.',
              });
              return;
            }

            // Find parent comment and ensure replies thread is expanded
            const parentComment = comments.find(
              (c) =>
                c.id === targetCommentId ||
                (c.replies && c.replies.some((r) => r.id === targetReplyId))
            );
            if (parentComment && isMounted) {
              setExpandedReplies((prev) => ({ ...prev, [parentComment.id]: true }));
            }
          } else if (targetCommentId) {
            const commentExists = comments.some((c) => c.id === targetCommentId);
            if (!commentExists) {
              targetedNavHandledRef.current = navKey;
              setFeedFeedback({
                type: 'error',
                text: 'The targeted comment could not be found or has been deleted.',
              });
              return;
            }
          }
        }
      }

      // 3. Scroll to target element and highlight it, polling until element mounts
      let attempts = 0;
      const maxAttempts = 30;
      const targetElementId = targetReplyId
        ? `reply-item-${targetReplyId}`
        : targetCommentId
        ? `comment-item-${targetCommentId}`
        : `post-card-${targetPostId}`;
      const highlightId = targetReplyId || targetCommentId || targetPostId;

      function tryScrollAndHighlight() {
        if (!isMounted) return;
        const el = document.getElementById(targetElementId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setHighlightedItemId(highlightId);
          targetedNavHandledRef.current = navKey;
          setTimeout(() => {
            if (isMounted) setHighlightedItemId(null);
          }, 4000);
        } else if (attempts < maxAttempts) {
          attempts++;
          setTimeout(tryScrollAndHighlight, 50);
        } else {
          targetedNavHandledRef.current = navKey;
        }
      }

      tryScrollAndHighlight();
    }

    handleTargetedNavigation();

    return () => {
      isMounted = false;
    };
  }, [targetPostId, targetCommentId, targetReplyId, posts, postComments]);

  // Automatically poll posts undergoing background sentiment analysis until resolved
  useEffect(() => {
    const hasPending = posts.some((p) => p.sentimentReport?.status === 'pending');
    if (!hasPending) return;

    let isSubscribed = true;
    const interval = setInterval(async () => {
      const pendingIds = posts
        .filter((p) => p.sentimentReport?.status === 'pending')
        .map((p) => p.id);

      if (pendingIds.length === 0) return;

      for (const id of pendingIds) {
        try {
          const res = await fetch(`${API_BASE}/posts/${id}`, { credentials: 'include' });
          if (!res.ok) continue;
          const json = await res.json();
          if (json.success && json.data?.post) {
            const freshPost = json.data.post;
            if (freshPost.sentimentReport && freshPost.sentimentReport.status !== 'pending') {
              if (isSubscribed) {
                setPosts((prev) =>
                  prev.map((p) =>
                    p.id === id ? { ...p, sentimentReport: freshPost.sentimentReport } : p
                  )
                );
              }
            }
          }
        } catch {
          // Ignore transient polling network errors
        }
      }
    }, 2000);

    return () => {
      isSubscribed = false;
      clearInterval(interval);
    };
  }, [posts]);

  // Handle reaction toggle
  async function handleReaction(postId: string, type: 'like' | 'insightful' | 'support') {
    if (!currentUser) {
      router.push('/login');
      return;
    }

    const key = `${postId}-${type}`;
    if (pendingReactions[key]) return;

    setPendingReactions((prev) => ({ ...prev, [key]: true }));

    try {
      const res = await fetch(`${API_BASE}/posts/${postId}/reactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ type }),
      });

      if (res.status === 401) {
        setCurrentUser(null);
        router.push('/login');
        return;
      }

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setPosts((prev) =>
            prev.map((p) => {
              if (p.id !== postId) return p;

              let updatedUserReactions: string[];
              if (Array.isArray(json.data.userReactions)) {
                updatedUserReactions = json.data.userReactions;
              } else {
                const current = p.userReactions || [];
                updatedUserReactions = json.data.active
                  ? Array.from(new Set([...current, type]))
                  : current.filter((t) => t !== type);
              }

              return {
                ...p,
                reactionsCount: json.data.reactionsCount || p.reactionsCount || { like: 0, insightful: 0, support: 0 },
                userReactions: updatedUserReactions,
              };
            })
          );
        }
      }
    } catch (err) {
      console.error('Reaction failed', err);
    } finally {
      setPendingReactions((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  // Open Post Deletion Confirmation Card
  function requestDeletePost(postId: string) {
    setDeleteConfirmError(null);
    setDeleteConfirmTarget({ kind: 'post', postId });
  }

  // Execute Post Deletion after Confirmation
  async function executeDeletePost(postId: string) {
    setDeletingPosts((prev) => ({ ...prev, [postId]: true }));
    setDeleteConfirmError(null);
    setFeedFeedback(null);

    try {
      const res = await fetch(`${API_BASE}/posts/${postId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const json = await res.json();

      if (!res.ok) {
        const errorMsg = json.error?.message || json.message || 'Failed to delete post.';
        throw new Error(errorMsg);
      }

      // Immediately remove from feed without page refresh
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setDeleteConfirmTarget(null);
      setStatusNotice({
        title: 'Post deleted successfully.',
        description: 'The post and its associated comments and reactions have been removed.',
      });
    } catch (err: any) {
      // Keep post visible and explain the failure clearly
      const message = err.message || 'Failed to delete post. Please check permissions and try again.';
      setDeleteConfirmError(message);
      setFeedFeedback({
        type: 'error',
        text: message,
      });
    } finally {
      setDeletingPosts((prev) => {
        const next = { ...prev };
        delete next[postId];
        return next;
      });
    }
  }

  // Start Editing a Post
  function handleStartEditPost(post: PostItem) {
    setEditingPostId(post.id);
    setEditPostContent(post.content || '');
    setEditPostCategory(post.category);
    setEditPostImages(post.images ? [...post.images] : []);
    setEditPostError(null);
  }

  // Cancel Editing a Post
  function handleCancelEditPost() {
    setEditingPostId(null);
    setEditPostContent('');
    setEditPostCategory('general');
    setEditPostImages([]);
    setEditPostError(null);
  }

  // Handle Image Upload within Post Editor
  async function handleEditImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (editPostImages.length >= 4) {
      setEditPostError('Maximum 4 images per post.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setEditPostError('Image must be under 5MB.');
      return;
    }

    setUploadingEditImage(true);
    setEditPostError(null);

    const formData = new FormData();
    formData.append('image', file);
    formData.append('folder', 'posts');

    try {
      const res = await fetch(`${API_BASE}/media/upload`, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || data.message || 'Image upload failed.');
      }

      const uploadedPathname = data.data?.pathname || data.data?.image?.pathname;
      const uploadedUrl = resolveMediaUrl(data.data?.url || data.data?.image?.url, uploadedPathname);
      const contentType = data.data?.contentType || data.data?.image?.contentType || file.type || 'image/jpeg';
      const sizeBytes = data.data?.sizeBytes || data.data?.image?.sizeBytes || file.size;

      if (!uploadedUrl || !uploadedPathname) {
        throw new Error('Could not attach the uploaded image. Please try again.');
      }

      setEditPostImages((prev) => [
        ...prev,
        {
          url: uploadedUrl,
          pathname: uploadedPathname,
          contentType,
          sizeBytes,
          altText: file.name,
        },
      ]);
    } catch (err: any) {
      setEditPostError(err.message || 'Image upload failed.');
    } finally {
      setUploadingEditImage(false);
      e.target.value = '';
    }
  }

  // Remove an Attached Image from Post Editor
  function handleRemoveEditImage(index: number) {
    setEditPostImages((prev) => prev.filter((_, i) => i !== index));
  }

  // Save Post Edits
  async function handleSavePostEdit(postId: string) {
    const trimmed = editPostContent.trim();
    if (editPostImages.length === 0 && trimmed.length < 10) {
      setEditPostError('Post text must contain at least 10 characters.');
      return;
    }
    if (trimmed.length > 5000) {
      setEditPostError('Post content cannot exceed 5000 characters.');
      return;
    }

    setSavingPostEdit(true);
    setEditPostError(null);

    try {
      const payloadImages = editPostImages.map((img) => ({
        url: img.url,
        pathname: img.pathname,
        contentType: img.contentType || 'image/jpeg',
        sizeBytes: img.sizeBytes || 1024,
        altText: img.altText,
      }));

      const res = await fetch(`${API_BASE}/posts/${postId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          category: editPostCategory,
          content: trimmed,
          images: payloadImages,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errorMsg = data.error?.message || data.message || 'Failed to update post.';
        throw new Error(errorMsg);
      }

      if (data.success && data.data?.post) {
        const updated = data.data.post;
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  content: updated.content,
                  category: updated.category,
                  images: updated.images,
                  isEdited: true,
                  sentimentReport: updated.sentimentReport || { status: 'pending' },
                  updatedAt: updated.updatedAt || new Date().toISOString(),
                }
              : p
          )
        );
        setExpandedExplanation((prev) => ({ ...prev, [postId]: false }));
        setEditingPostId(null);
        setStatusNotice({
          title: 'Post updated successfully.',
          description: 'Your post edits have been saved to the community feed.',
        });
      }
    } catch (err: any) {
      setEditPostError(err.message || 'Failed to update post.');
    } finally {
      setSavingPostEdit(false);
    }
  }

  // Toggle Comments visibility and fetch if needed
  async function toggleComments(postId: string) {
    const isCurrentlyExpanded = !!expandedComments[postId];
    setExpandedComments((prev) => ({ ...prev, [postId]: !isCurrentlyExpanded }));

    if (!isCurrentlyExpanded && !postComments[postId]) {
      setLoadingComments((prev) => ({ ...prev, [postId]: true }));
      try {
        const res = await fetch(`${API_BASE}/posts/${postId}/comments`, {
          credentials: 'include',
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data?.comments)) {
            setPostComments((prev) => ({ ...prev, [postId]: json.data.comments }));
          }
        }
      } catch (err) {
        console.error('Failed to load comments', err);
      } finally {
        setLoadingComments((prev) => ({ ...prev, [postId]: false }));
      }
    }
  }

  // Create Top-level Comment
  async function handleCreateComment(postId: string) {
    if (!currentUser) {
      router.push('/login');
      return;
    }

    const text = (commentInputs[postId] || '').trim();
    if (!text) {
      setCommentErrors((prev) => ({ ...prev, [postId]: 'Comment text cannot be empty.' }));
      return;
    }
    if (text.length > 1000) {
      setCommentErrors((prev) => ({ ...prev, [postId]: 'Comment text cannot exceed 1000 characters.' }));
      return;
    }

    setSubmittingComment((prev) => ({ ...prev, [postId]: true }));
    setCommentErrors((prev) => ({ ...prev, [postId]: null }));

    try {
      const res = await fetch(`${API_BASE}/posts/${postId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          content: text,
          isAnonymous: Boolean(commentAnonymous[postId]),
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || 'Failed to submit comment.');
      }

      if (json.success && json.data?.comment) {
        const newComment: CommentItem = {
          ...json.data.comment,
          replies: [],
          repliesCount: 0,
          likesCount: 0,
          hasLiked: false,
        };
        setPostComments((prev) => ({
          ...prev,
          [postId]: [...(prev[postId] || []), newComment],
        }));
        // Update comment counts automatically in feed post state
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p))
        );
        // Reset comment input for this post
        setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
      }
    } catch (err: any) {
      setCommentErrors((prev) => ({ ...prev, [postId]: err.message || 'Failed to submit comment.' }));
    } finally {
      setSubmittingComment((prev) => ({ ...prev, [postId]: false }));
    }
  }

  // Create Reply to Top-level Comment (1-level deep)
  async function handleCreateReply(postId: string, parentCommentId: string) {
    if (!currentUser) {
      router.push('/login');
      return;
    }

    const text = (replyInputs[parentCommentId] || '').trim();
    if (!text) {
      setReplyErrors((prev) => ({ ...prev, [parentCommentId]: 'Reply text cannot be empty.' }));
      return;
    }
    if (text.length > 1000) {
      setReplyErrors((prev) => ({ ...prev, [parentCommentId]: 'Reply text cannot exceed 1000 characters.' }));
      return;
    }

    setSubmittingReply((prev) => ({ ...prev, [parentCommentId]: true }));
    setReplyErrors((prev) => ({ ...prev, [parentCommentId]: null }));

    try {
      const res = await fetch(`${API_BASE}/posts/${postId}/comments/${parentCommentId}/replies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          content: text,
          isAnonymous: Boolean(replyAnonymous[parentCommentId]),
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || 'Failed to submit reply.');
      }

      if (json.success && json.data?.comment) {
        const newReply: CommentItem = {
          ...json.data.comment,
          likesCount: 0,
          hasLiked: false,
        };

        // Add reply under parent comment in local state
        setPostComments((prev) => {
          const list = prev[postId] || [];
          return {
            ...prev,
            [postId]: list.map((parent) => {
              if (parent.id !== parentCommentId) return parent;
              const currentReplies = parent.replies || [];
              return {
                ...parent,
                repliesCount: (parent.repliesCount ?? currentReplies.length) + 1,
                replies: [...currentReplies, newReply],
              };
            }),
          };
        });

        // Increment total comments count on post
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, commentsCount: (p.commentsCount || 0) + 1 } : p))
        );

        // Auto-expand replies for this parent so the student sees their new reply
        setExpandedReplies((prev) => ({ ...prev, [parentCommentId]: true }));
        setReplyInputs((prev) => ({ ...prev, [parentCommentId]: '' }));
        setActiveReplyParentId(null);
      }
    } catch (err: any) {
      setReplyErrors((prev) => ({ ...prev, [parentCommentId]: err.message || 'Failed to submit reply.' }));
    } finally {
      setSubmittingReply((prev) => ({ ...prev, [parentCommentId]: false }));
    }
  }

  // Toggle Like on Comment or Reply
  async function handleToggleCommentLike(
    postId: string,
    commentId: string,
    isReply = false,
    parentCommentId?: string
  ) {
    if (!currentUser) {
      router.push('/login');
      return;
    }

    if (pendingCommentLikes[commentId]) return;

    setPendingCommentLikes((prev) => ({ ...prev, [commentId]: true }));

    try {
      const res = await fetch(`${API_BASE}/posts/${postId}/comments/${commentId}/like`, {
        method: 'POST',
        credentials: 'include',
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || 'Failed to toggle like.');
      }

      if (json.success && json.data) {
        const { hasLiked, likesCount } = json.data;

        setPostComments((prev) => {
          const list = prev[postId] || [];
          if (!isReply) {
            return {
              ...prev,
              [postId]: list.map((c) =>
                c.id === commentId ? { ...c, hasLiked, likesCount } : c
              ),
            };
          } else if (parentCommentId) {
            return {
              ...prev,
              [postId]: list.map((parent) => {
                if (parent.id !== parentCommentId) return parent;
                return {
                  ...parent,
                  replies: (parent.replies || []).map((r) =>
                    r.id === commentId ? { ...r, hasLiked, likesCount } : r
                  ),
                };
              }),
            };
          }
          return prev;
        });
      }
    } catch (err: any) {
      alert(err.message || 'Failed to toggle like.');
    } finally {
      setPendingCommentLikes((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
    }
  }

  // Open Comment or Reply Deletion Confirmation Card
  function requestDeleteComment(
    postId: string,
    commentId: string,
    isReply = false,
    parentCommentId?: string
  ) {
    setDeleteConfirmError(null);
    setDeleteConfirmTarget({ kind: 'comment', postId, commentId, isReply, parentCommentId });
  }

  // Delete Comment or Reply (Cascading cleanup) after Confirmation
  async function executeDeleteComment(
    postId: string,
    commentId: string,
    isReply = false,
    parentCommentId?: string
  ) {
    setDeletingComments((prev) => ({ ...prev, [commentId]: true }));
    setDeleteConfirmError(null);
    try {
      const res = await fetch(`${API_BASE}/posts/${postId}/comments/${commentId}`, {
        method: 'DELETE',
        credentials: 'include',
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || 'Failed to delete comment.');
      }

      if (isReply && parentCommentId) {
        // Remove reply from parent's replies list
        setPostComments((prev) => {
          const list = prev[postId] || [];
          return {
            ...prev,
            [postId]: list.map((parent) => {
              if (parent.id !== parentCommentId) return parent;
              const filteredReplies = (parent.replies || []).filter((r) => r.id !== commentId);
              return {
                ...parent,
                repliesCount: Math.max(0, (parent.repliesCount ?? 1) - 1),
                replies: filteredReplies,
              };
            }),
          };
        });

        // Decrement post commentsCount by 1
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId ? { ...p, commentsCount: Math.max(0, (p.commentsCount || 1) - 1) } : p
          )
        );
      } else {
        // Top-level comment deleted: cascading removal of its replies
        let totalRemoved = 1;
        const currentList = postComments[postId] || [];
        const targetComment = currentList.find((c) => c.id === commentId);
        if (targetComment?.replies) {
          totalRemoved += targetComment.replies.length;
        }

        setPostComments((prev) => ({
          ...prev,
          [postId]: (prev[postId] || []).filter((c) => c.id !== commentId),
        }));

        // Decrement post commentsCount by 1 + replies.length
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? { ...p, commentsCount: Math.max(0, (p.commentsCount || 0) - totalRemoved) }
              : p
          )
        );
      }
      setDeleteConfirmTarget(null);
      setStatusNotice({
        title: isReply ? 'Reply deleted successfully.' : 'Comment deleted successfully.',
        description: isReply
          ? 'The reply has been permanently removed.'
          : 'The comment and any replies under it have been removed.',
      });
    } catch (err: any) {
      const message = err.message || `Failed to delete ${isReply ? 'reply' : 'comment'}.`;
      setDeleteConfirmError(message);
      setFeedFeedback({ type: 'error', text: message });
    } finally {
      setDeletingComments((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
    }
  }

  // Save Edited Comment or Reply
  async function handleSaveCommentEdit(
    postId: string,
    commentId: string,
    isReply = false,
    parentCommentId?: string
  ) {
    const text = editingCommentText.trim();
    if (!text) {
      setEditingCommentError('Comment text cannot be empty.');
      return;
    }
    if (text.length > 1000) {
      setEditingCommentError('Comment text cannot exceed 1000 characters.');
      return;
    }

    setSavingCommentEdit(true);
    setEditingCommentError(null);
    try {
      const res = await fetch(`${API_BASE}/posts/${postId}/comments/${commentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ content: text }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || json.message || 'Failed to update comment.');
      }

      if (json.success && json.data?.comment) {
        const updated = json.data.comment;
        setPostComments((prev) => {
          const list = prev[postId] || [];
          if (!isReply) {
            return {
              ...prev,
              [postId]: list.map((c) =>
                c.id === commentId ? { ...c, content: updated.content, isEdited: true } : c
              ),
            };
          } else if (parentCommentId) {
            return {
              ...prev,
              [postId]: list.map((parent) => {
                if (parent.id !== parentCommentId) return parent;
                return {
                  ...parent,
                  replies: (parent.replies || []).map((r) =>
                    r.id === commentId ? { ...r, content: updated.content, isEdited: true } : r
                  ),
                };
              }),
            };
          }
          return prev;
        });
        setEditingCommentId(null);
        setEditingCommentText('');
      }
    } catch (err: any) {
      setEditingCommentError(err.message || 'Failed to update comment.');
    } finally {
      setSavingCommentEdit(false);
    }
  }

  async function handleLogout() {
    try {
      await logout();
    } catch (err) {
      console.error('Logout error', err);
    }
  }

  function renderSentimentBadge(report?: SentimentReport, postId?: string, postContent?: string) {
    if (!report || report.status === 'pending') {
      return (
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            fontSize: '0.75rem',
            padding: '0.2rem 0.55rem',
            borderRadius: '12px',
            background: 'var(--bg-card)',
            color: 'var(--text-muted)',
            border: '1px dashed var(--border-color)',
          }}
          title="Checking overall post tone"
        >
          <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-primary)' }} />
          Checking tone...
        </span>
      );
    }

    if (report.status === 'not_applicable') {
      const isImageOnly = !postContent || postContent.trim().length === 0;
      const label = isImageOnly ? 'Image Post' : 'Short Post';
      return (
        <span
          style={{
            fontSize: '0.75rem',
            padding: '0.2rem 0.55rem',
            borderRadius: '12px',
            background: 'var(--bg-muted)',
            color: 'var(--text-muted)',
            border: '1px solid var(--border-color)',
          }}
          title={report.explanation || (isImageOnly ? 'No text caption included' : 'Too brief for a tone summary')}
        >
          {label}
        </span>
      );
    }

    if (report.status === 'failed') {
      return (
        <span
          style={{
            fontSize: '0.75rem',
            padding: '0.2rem 0.55rem',
            borderRadius: '12px',
            background: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid var(--color-danger-border)',
          }}
          title={report.error || 'Tone summary unavailable'}
        >
          Tone unavailable
        </span>
      );
    }

    const outcomeStyles: Record<string, { bg: string; color: string; border: string; label: string; iconType: string }> = {
      positive: { bg: 'var(--color-success-bg)', color: 'var(--color-success)', border: 'var(--color-success-border)', label: 'Positive', iconType: 'positive' },
      neutral: { bg: 'var(--bg-muted)', color: 'var(--text-secondary)', border: 'var(--border-color)', label: 'Neutral', iconType: 'neutral' },
      negative: { bg: 'var(--color-danger-bg)', color: 'var(--color-danger)', border: 'var(--color-danger-border)', label: 'Critical / Negative', iconType: 'negative' },
      mixed: { bg: 'var(--color-warning-bg)', color: 'var(--color-warning)', border: 'var(--color-warning-border)', label: 'Mixed', iconType: 'mixed' },
    };

    const style = outcomeStyles[report.sentiment || 'neutral'] || outcomeStyles.neutral;
    const isExpanded = postId ? expandedExplanation[postId] : false;

    return (
      <div style={{ display: 'inline-block' }}>
        <button
          type="button"
          onClick={() => {
            if (postId) {
              setExpandedExplanation((prev) => ({ ...prev, [postId]: !prev[postId] }));
            }
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            fontSize: '0.75rem',
            fontWeight: 600,
            padding: '0.2rem 0.6rem',
            borderRadius: 'var(--radius-full)',
            background: style.bg,
            color: style.color,
            border: `1px solid ${style.border}`,
            cursor: 'pointer',
          }}
          title="Click to view tone summary"
        >
          {style.iconType === 'positive' && <Smile size={13} strokeWidth={2} />}
          {style.iconType === 'negative' && <Frown size={13} strokeWidth={2} />}
          {style.iconType === 'neutral' && <Meh size={13} strokeWidth={2} />}
          {style.iconType === 'mixed' && <Meh size={13} strokeWidth={2} />}
          <span>{style.label} Tone</span>
          {report.confidence !== undefined && (
            <span style={{ opacity: 0.85 }}>({Math.round(report.confidence * 100)}%)</span>
          )}
          {isExpanded ? <ChevronUp size={12} strokeWidth={2.2} /> : <ChevronDown size={12} strokeWidth={2.2} />}
        </button>

        {isExpanded && report.explanation && (
          <div
            style={{
              marginTop: '0.4rem',
              padding: '0.5rem 0.75rem',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              maxWidth: '420px',
            }}
          >
            <p style={{ margin: 0 }}>
              <strong>Tone Summary:</strong> {report.explanation}
            </p>
            {report.emotions && report.emotions.length > 0 && (
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Moods: {report.emotions.join(', ')}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  const activeCategoryObj = POST_CATEGORIES.find((c) => c.slug === activeCategory);
  const activeCategoryLabel = activeCategory === 'all' ? 'All Categories' : activeCategoryObj?.name || activeCategory;

  return (
    <div className="feed-page-container">
      {/* User Greeting / Auth Status Bar */}
      <section
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '1.25rem 1.5rem',
          marginBottom: '1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Checking authentication status...</p>
        ) : currentUser ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            {currentUser.profilePictureUrl ? (
              <img
                src={resolveMediaUrl(currentUser.profilePictureUrl)}
                alt={currentUser.displayName}
                id="user-nav-avatar"
                crossOrigin="use-credentials"
                style={{
                  width: '50px',
                  height: '50px',
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '2px solid var(--border-color)',
                  flexShrink: 0,
                }}
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div
                id="user-nav-avatar-placeholder"
                style={{
                  width: '50px',
                  height: '50px',
                  borderRadius: '50%',
                  background: 'var(--color-primary)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.2rem',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {currentUser.displayName ? currentUser.displayName[0].toUpperCase() : 'U'}
              </div>
            )}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
                <h1 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                  Welcome back, {currentUser.displayName}!
                </h1>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '0.2rem 0.5rem',
                    borderRadius: '12px',
                    background: currentUser.role === 'superadmin' ? 'var(--color-warning-bg)' : 'var(--color-primary-light)',
                    color: currentUser.role === 'superadmin' ? 'var(--color-warning)' : 'var(--color-primary-text)',
                    border: currentUser.role === 'superadmin' ? '1px solid var(--color-warning-border)' : '1px solid var(--color-primary-border)',
                    textTransform: 'uppercase',
                  }}
                >
                  {currentUser.role}
                </span>
              </div>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                Verified: <strong>{currentUser.email}</strong>
                {currentUser.department && ` • ${currentUser.department}`}
                {currentUser.series && ` • Series ${currentUser.series}`}
              </p>
            </div>
          </div>
        ) : (
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Guest Student</h1>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              You are viewing the RUET Common Room feed in read-only mode.
            </p>
          </div>
        )}

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          {loading ? null : currentUser ? (
            <>
              <Link href="/create-post" className="btn" id="feed-create-post-btn">
                + New Post
              </Link>
              <Link href="/settings/profile" className="btn btn-secondary" id="feed-profile-btn">
                Edit Profile
              </Link>
              <button onClick={handleLogout} className="btn btn-secondary" id="feed-logout-btn">
                Sign Out
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <Link href="/login" className="btn btn-secondary" id="feed-login-btn">
                Log In
              </Link>
              <Link href="/signup" className="btn" id="feed-signup-btn">
                Sign Up
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Global Feed Feedback */}
      {feedFeedback && (
        <div
          className={feedFeedback.type === 'success' ? 'alert alert-success' : 'alert alert-error'}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.25rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            {feedFeedback.type === 'success' ? (
              <CheckCircle2 size={16} strokeWidth={2.2} style={{ color: '#16a34a', flexShrink: 0 }} />
            ) : (
              <AlertTriangle size={16} strokeWidth={2.2} style={{ color: '#ef4444', flexShrink: 0 }} />
            )}
            <span>{feedFeedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedFeedback(null)}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
              padding: '0.2rem',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            aria-label="Dismiss feedback"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Password Setup Recommendation Banner for Google / OTP Students */}
      {currentUser && currentUser.passwordSetupRequired && !dismissedPasswordBanner && (
        <div
          className="alert alert-warning"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.25rem',
            borderRadius: 'var(--radius-md)',
            padding: '0.85rem 1.25rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <Lightbulb size={16} strokeWidth={2.2} style={{ color: '#d97706', flexShrink: 0 }} />
            <strong>Password Sign-in:</strong> You are currently signed in via Google or an email code. You can set a password to sign in directly with your email and password.{' '}
            <Link
              href="/settings/profile#security"
              style={{ fontWeight: 600, textDecoration: 'underline' }}
            >
              Set up password in Profile Settings
            </Link>
          </span>
          <button
            type="button"
            onClick={() => setDismissedPasswordBanner(true)}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
              padding: '0.2rem',
              display: 'inline-flex',
              alignItems: 'center',
            }}
            aria-label="Dismiss banner"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Profile Incomplete Guidance Banner */}
      {currentUser && !currentUser.isProfileComplete && (
        <div
          className="alert alert-warning"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.5rem',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div>
            <strong>Complete Your Student Profile</strong>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem' }}>
              Your profile is currently using the placeholder &ldquo;{currentUser.displayName}&rdquo;. Please set your actual name, department, and series so fellow RUETians can recognize you.
            </p>
          </div>
          <Link href="/settings/profile" className="btn" style={{ fontSize: '0.85rem', padding: '0.4rem 0.8rem' }}>
            Set My Actual Name
          </Link>
        </div>
      )}

      {/* Mobile Category Bar & Drawer Trigger (< 920px) */}
      <div className="mobile-category-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
          <span style={{ color: 'var(--color-primary-text)', display: 'inline-flex' }}>
            {renderCategoryIcon(activeCategory, 18)}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
              Active Category
            </div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {activeCategoryLabel}
            </div>
          </div>
        </div>
        <button
          type="button"
          id="btn-mobile-categories"
          onClick={() => setIsMobileCategoryOpen(true)}
          aria-expanded={isMobileCategoryOpen}
          aria-controls="mobile-category-drawer"
          className="btn btn-secondary"
          style={{ fontSize: '0.82rem', padding: '0.45rem 0.85rem', flexShrink: 0 }}
        >
          <SlidersHorizontal size={15} strokeWidth={2.1} />
          <span>Categories</span>
        </button>
      </div>

      {/* Mobile Collapsible Category Drawer (<dialog>) */}
      <dialog
        ref={categoryDrawerRef}
        id="mobile-category-drawer"
        className="category-drawer-dialog"
        aria-label="Feed Categories Drawer"
        onClose={() => setIsMobileCategoryOpen(false)}
        onCancel={() => setIsMobileCategoryOpen(false)}
        onClick={(e) => {
          if (e.target === categoryDrawerRef.current) {
            setIsMobileCategoryOpen(false);
          }
        }}
      >
        <div className="category-drawer-sheet" onClick={(e) => e.stopPropagation()}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '1rem 1.1rem',
              borderBottom: '1px solid var(--border-color)',
            }}
          >
            <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>
              Feed Categories
            </div>
            <button
              type="button"
              id="btn-close-mobile-categories"
              onClick={() => setIsMobileCategoryOpen(false)}
              className="btn btn-secondary"
              style={{ width: '34px', height: '34px', padding: 0, borderRadius: '50%' }}
              aria-label="Close categories drawer"
            >
              <X size={16} strokeWidth={2.2} />
            </button>
          </div>
          <nav aria-label="Mobile Feed Categories" style={{ padding: '0.8rem', overflowY: 'auto', flex: 1 }}>
            <ul className="category-nav-list">
              <li>
                <button
                  type="button"
                  onClick={() => handleSelectCategory('all')}
                  className={`category-nav-btn ${activeCategory === 'all' ? 'category-nav-btn--active' : ''}`}
                >
                  {renderCategoryIcon('all', 17)}
                  <span>All Categories</span>
                </button>
              </li>
              {POST_CATEGORIES.map((cat) => (
                <li key={cat.slug}>
                  <button
                    type="button"
                    onClick={() => handleSelectCategory(cat.slug)}
                    className={`category-nav-btn ${activeCategory === cat.slug ? 'category-nav-btn--active' : ''}`}
                  >
                    {renderCategoryIcon(cat.slug, 17)}
                    <span>{cat.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </dialog>

      {/* Desktop 2-Column Layout: Collapsible Left Category Sidebar + Main Posts Feed */}
      <div className={`feed-layout-grid ${isSidebarCollapsed ? 'feed-layout-grid--collapsed' : ''}`}>
        <aside
          id="feed-category-sidebar"
          className={`category-sidebar ${isSidebarCollapsed ? 'category-sidebar--collapsed' : ''}`}
          aria-label="Feed Categories"
        >
          <div className="category-sidebar-header">
            <span className="category-sidebar-title" aria-hidden={isSidebarCollapsed}>
              Categories
            </span>
            <button
              type="button"
              id="btn-toggle-category-sidebar"
              onClick={handleToggleSidebar}
              aria-expanded={!isSidebarCollapsed}
              aria-controls="feed-category-nav-list"
              aria-label={isSidebarCollapsed ? 'Expand category sidebar' : 'Collapse category sidebar'}
              title={isSidebarCollapsed ? 'Expand category sidebar' : 'Collapse category sidebar'}
              className="btn-ghost"
              style={{
                width: '32px',
                height: '32px',
                padding: 0,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-color)',
                flexShrink: 0,
              }}
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen size={16} strokeWidth={2.1} />
              ) : (
                <PanelLeftClose size={16} strokeWidth={2.1} />
              )}
            </button>
          </div>

          <nav aria-label="Category Filter">
            <ul id="feed-category-nav-list" className="category-nav-list">
              <li>
                <button
                  type="button"
                  id="cat-filter-all"
                  onClick={() => handleSelectCategory('all')}
                  className={`category-nav-btn ${activeCategory === 'all' ? 'category-nav-btn--active' : ''}`}
                  title="All Categories"
                >
                  {renderCategoryIcon('all', 17)}
                  <span className="category-nav-label">All Categories</span>
                </button>
              </li>
              {POST_CATEGORIES.map((cat) => (
                <li key={cat.slug}>
                  <button
                    type="button"
                    id={`cat-filter-${cat.slug}`}
                    onClick={() => handleSelectCategory(cat.slug)}
                    className={`category-nav-btn ${activeCategory === cat.slug ? 'category-nav-btn--active' : ''}`}
                    title={cat.name}
                  >
                    {renderCategoryIcon(cat.slug, 17)}
                    <span className="category-nav-label">{cat.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        {/* Main Posts Feed */}
        <section style={{ minWidth: 0 }}>
        {postsLoading ? (
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              padding: '2.5rem 1.5rem',
              textAlign: 'center',
              color: 'var(--text-muted)',
            }}
          >
            Loading community feed...
          </div>
        ) : posts.length === 0 ? (
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              padding: '2.5rem 1.5rem',
              textAlign: 'center',
            }}
          >
            <h2 style={{ fontSize: '1.15rem', color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
              No Posts Yet in this Category
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', maxWidth: '500px', margin: '0 auto 1.5rem' }}>
              Be the first RUETian to start the discussion in this category!
            </p>
            {currentUser && (
              <Link href="/create-post" className="btn">
                Create a Post Now
              </Link>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {posts.map((post) => {
              const categoryDef = POST_CATEGORIES.find((c) => c.slug === post.category);
              const hasLiked = post.userReactions?.includes('like');
              const hasInsightful = post.userReactions?.includes('insightful');
              const hasSupport = post.userReactions?.includes('support');

              // Post author / moderation authorization:
              // Only post authors can edit their posts. Super admins cannot edit posts, they can only delete.
              const isPostAuthor = currentUser && post.author.id === currentUser.id;
              const isModerator = currentUser && currentUser.role === 'superadmin';
              const canDeletePost = Boolean(isPostAuthor || isModerator);
              const canEditPost = Boolean(isPostAuthor);

              const isCommentsOpen = Boolean(expandedComments[post.id]);
              const commentsList = postComments[post.id] || [];
              const isCommentsLoading = Boolean(loadingComments[post.id]);
              const isSubmittingThisComment = Boolean(submittingComment[post.id]);
              const commentErrorThisPost = commentErrors[post.id];

              return (
                <article
                  key={post.id}
                  id={`post-card-${post.id}`}
                  style={{
                    background: 'var(--bg-surface)',
                    border: highlightedItemId === post.id ? '2px solid var(--color-primary)' : '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    padding: '1.25rem 1.5rem',
                    boxShadow: highlightedItemId === post.id ? '0 0 0 2px var(--color-primary), 0 0 22px var(--color-primary-glow)' : 'var(--shadow-card)',
                    transition: 'box-shadow 0.3s ease, border-color 0.3s ease',
                  }}
                >
                  {/* Post Header */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      marginBottom: '0.75rem',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      {/* Post Author Avatar */}
                      {!post.author.isAnonymous && post.author.id ? (
                        <Link href={`/profile/${post.author.id}`} title={`View ${post.author.displayName}'s profile`}>
                          {post.author.profilePictureUrl ? (
                            <img
                              src={resolveMediaUrl(post.author.profilePictureUrl)}
                              alt={post.author.displayName}
                              className="post-author-avatar"
                              crossOrigin="use-credentials"
                              style={{
                                width: '38px',
                                height: '38px',
                                borderRadius: '50%',
                                objectFit: 'cover',
                                border: '1px solid var(--border-color)',
                                flexShrink: 0,
                                cursor: 'pointer',
                              }}
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <div
                              className="post-author-avatar-placeholder"
                              style={{
                                width: '38px',
                                height: '38px',
                                borderRadius: '50%',
                                background: 'var(--color-primary-light)',
                                color: 'var(--color-primary-text)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '0.875rem',
                                fontWeight: 700,
                                border: '1px solid var(--color-primary-border)',
                                flexShrink: 0,
                                cursor: 'pointer',
                              }}
                            >
                              {post.author.displayName ? post.author.displayName[0].toUpperCase() : 'U'}
                            </div>
                          )}
                        </Link>
                      ) : (
                        <div
                          className="post-author-avatar-placeholder"
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '50%',
                            background: post.author.isAnonymous ? 'var(--bg-muted)' : 'var(--color-primary-light)',
                            color: post.author.isAnonymous ? 'var(--text-muted)' : 'var(--color-primary-text)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '0.875rem',
                            fontWeight: 700,
                            border: '1px solid var(--border-color)',
                            flexShrink: 0,
                          }}
                        >
                          {post.author.isAnonymous ? '?' : (post.author.displayName ? post.author.displayName[0].toUpperCase() : 'U')}
                        </div>
                      )}
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          {!post.author.isAnonymous && post.author.id ? (
                            <Link
                              href={`/profile/${post.author.id}`}
                              style={{ fontWeight: 600, fontSize: '0.95rem', color: 'inherit', textDecoration: 'none' }}
                              title={`View ${post.author.displayName}'s profile`}
                            >
                              {post.author.displayName}
                            </Link>
                          ) : (
                            <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                              {post.author.displayName}
                            </span>
                          )}
                          {post.author.isAnonymous && (
                            <span
                              style={{
                                fontSize: '0.7rem',
                                padding: '0.1rem 0.4rem',
                                borderRadius: '8px',
                                background: 'var(--color-warning-bg)',
                                border: '1px solid var(--color-warning-border)',
                                color: 'var(--color-warning)',
                                fontWeight: 600,
                              }}
                            >
                              ANONYMOUS
                            </span>
                          )}
                          {post.author.department && (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              • {post.author.department}
                              {post.author.series ? ` '${post.author.series}` : ''}
                            </span>
                          )}
                        </div>
                      <div style={{ fontSize: '0.775rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                        {categoryDef ? categoryDef.name : post.category} •{' '}
                        {new Date(post.createdAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {post.isEdited && (
                          <span
                            style={{ fontStyle: 'italic', marginLeft: '0.35rem' }}
                            title={`Edited on ${new Date(post.updatedAt).toLocaleString()}`}
                          >
                            (edited)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                    {/* Right side: Sentiment Badge, Edit Post & Delete Post Buttons */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {renderSentimentBadge(post.sentimentReport, post.id, post.content)}

                      {canEditPost && editingPostId !== post.id && (
                        <button
                          type="button"
                          id={`edit-post-${post.id}`}
                          onClick={() => handleStartEditPost(post)}
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--color-primary-light)',
                            color: 'var(--color-primary-text)',
                            border: '1px solid var(--color-primary-border)',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                          title="Edit your post"
                        >
                          <Pencil size={13} strokeWidth={2} />
                          <span>Edit</span>
                        </button>
                      )}

                      {canDeletePost && (
                        <button
                          type="button"
                          id={`delete-post-${post.id}`}
                          disabled={Boolean(deletingPosts[post.id])}
                          onClick={() => requestDeletePost(post.id)}
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--color-danger-bg)',
                            color: 'var(--color-danger)',
                            border: '1px solid var(--color-danger-border)',
                            cursor: deletingPosts[post.id] ? 'wait' : 'pointer',
                            opacity: deletingPosts[post.id] ? 0.6 : 1,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                          title={isPostAuthor ? 'Delete your post' : 'Moderate / Delete post (Admin)'}
                        >
                          <Trash2 size={13} strokeWidth={2} />
                          <span>{deletingPosts[post.id] ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      )}

                      {canReportContent && !isPostAuthor && (
                        <button
                          type="button"
                          id={`report-post-${post.id}`}
                          onClick={() =>
                            setReportingTarget({
                              type: 'post',
                              id: post.id,
                              snippet: post.content ? post.content.slice(0, 100) : 'Post attachment',
                            })
                          }
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'transparent',
                            color: 'var(--text-muted)',
                            border: '1px solid var(--border-color)',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                          title="Report inappropriate post"
                        >
                          <Flag size={13} strokeWidth={2} />
                          <span>Report</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Post Content / Inline Post Editor */}
                  {editingPostId === post.id ? (
                    <div
                      id={`post-edit-form-${post.id}`}
                      style={{
                        background: 'var(--bg-muted)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '1rem',
                        marginBottom: '1rem',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <label
                        htmlFor={`edit-post-category-${post.id}`}
                        style={{ display: 'block', fontSize: '0.825rem', fontWeight: 600, marginBottom: '0.3rem' }}
                      >
                        Category:
                      </label>
                      <select
                        id={`edit-post-category-${post.id}`}
                        value={editPostCategory}
                        onChange={(e) => setEditPostCategory(e.target.value)}
                        style={{
                          padding: '0.35rem 0.6rem',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '0.85rem',
                          marginBottom: '0.75rem',
                          display: 'block',
                        }}
                      >
                        {POST_CATEGORIES.map((cat) => (
                          <option key={cat.slug} value={cat.slug}>
                            {cat.name}
                          </option>
                        ))}
                      </select>

                      <label
                        htmlFor={`edit-post-content-${post.id}`}
                        style={{ display: 'block', fontSize: '0.825rem', fontWeight: 600, marginBottom: '0.3rem' }}
                      >
                        Post Content:
                      </label>
                      <textarea
                        id={`edit-post-content-${post.id}`}
                        rows={4}
                        value={editPostContent}
                        onChange={(e) => setEditPostContent(e.target.value)}
                        placeholder="What's happening in RUET? (minimum 10 characters for text-only posts)"
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '0.9rem',
                          lineHeight: '1.45',
                          resize: 'vertical',
                        }}
                      />

                      {/* Attached Images in Editor */}
                      <div style={{ marginTop: '0.75rem' }}>
                        <label style={{ display: 'block', fontSize: '0.825rem', fontWeight: 600, marginBottom: '0.3rem' }}>
                          Attached Images ({editPostImages.length}/4):
                        </label>
                        {editPostImages.length > 0 && (
                          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                            {editPostImages.map((img, idx) => (
                              <div
                                key={idx}
                                style={{
                                  position: 'relative',
                                  borderRadius: 'var(--radius-sm)',
                                  overflow: 'hidden',
                                  border: '1px solid var(--border-color)',
                                  width: '120px',
                                  height: '90px',
                                }}
                              >
                                <img
                                  src={resolveMediaUrl(img.url, img.pathname)}
                                  alt={img.altText || 'Attached thumbnail'}
                                  crossOrigin="use-credentials"
                                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                />
                                <button
                                  type="button"
                                  id={`remove-edit-image-${idx}`}
                                  onClick={() => handleRemoveEditImage(idx)}
                                  style={{
                                    position: 'absolute',
                                    top: '4px',
                                    right: '4px',
                                    background: 'rgba(0,0,0,0.65)',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: '50%',
                                    width: '20px',
                                    height: '20px',
                                    cursor: 'pointer',
                                    fontSize: '0.7rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                  title="Remove image"
                                >
                                  <X size={14} strokeWidth={2} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {editPostImages.length < 4 && (
                          <div style={{ marginTop: '0.35rem' }}>
                            <label
                              htmlFor={`edit-post-file-input-${post.id}`}
                              className="btn btn-secondary"
                              style={{
                                fontSize: '0.75rem',
                                padding: '0.25rem 0.6rem',
                                cursor: uploadingEditImage ? 'wait' : 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                              }}
                            >
                              <ImagePlus size={14} strokeWidth={2} />
                              <span>{uploadingEditImage ? 'Uploading image...' : '+ Add Image'}</span>
                            </label>
                            <input
                              id={`edit-post-file-input-${post.id}`}
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={uploadingEditImage}
                              onChange={handleEditImageUpload}
                              style={{ display: 'none' }}
                            />
                          </div>
                        )}
                      </div>

                      {editPostError && (
                        <p style={{ color: 'var(--color-danger)', fontSize: '0.8rem', marginTop: '0.5rem', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <AlertTriangle size={14} strokeWidth={2} />
                          <span>{editPostError}</span>
                        </p>
                      )}

                      {/* Save & Cancel Buttons */}
                      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
                        <button
                          type="button"
                          id={`save-post-edit-${post.id}`}
                          disabled={savingPostEdit || uploadingEditImage}
                          onClick={() => handleSavePostEdit(post.id)}
                          className="btn"
                          style={{
                            fontSize: '0.8rem',
                            padding: '0.35rem 0.8rem',
                            opacity: savingPostEdit || uploadingEditImage ? 0.6 : 1,
                            cursor: savingPostEdit ? 'wait' : 'pointer',
                          }}
                        >
                          {savingPostEdit ? 'Saving Changes...' : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          id={`cancel-post-edit-${post.id}`}
                          disabled={savingPostEdit}
                          onClick={handleCancelEditPost}
                          className="btn btn-secondary"
                          style={{ fontSize: '0.8rem', padding: '0.35rem 0.7rem' }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {post.content && (
                        <p
                          style={{
                            fontSize: '0.95rem',
                            lineHeight: '1.55',
                            color: 'var(--text-primary)',
                            whiteSpace: 'pre-wrap',
                            marginBottom: '1rem',
                          }}
                        >
                          {post.content}
                        </p>
                      )}

                      {/* Attached Images */}
                      {post.images && post.images.length > 0 && (
                        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                          {post.images.map((img, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setLightboxImage({ url: resolveMediaUrl(img.url, img.pathname), altText: img.altText })}
                              aria-label={img.altText ? `View image: ${img.altText}` : 'View full-size image'}
                              style={{
                                display: 'block',
                                padding: 0,
                                background: 'none',
                                border: '1px solid var(--border-color)',
                                borderRadius: 'var(--radius-sm)',
                                overflow: 'hidden',
                                maxWidth: '300px',
                                maxHeight: '220px',
                                cursor: 'zoom-in',
                                textAlign: 'left',
                              }}
                            >
                              <img
                                src={resolveMediaUrl(img.url, img.pathname)}
                                alt={img.altText || 'Post image'}
                                crossOrigin="use-credentials"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {/* Modern Social-Media Reactions & Comments Footer */}
                  <div className="reaction-footer">
                    <div className="reaction-group" role="group" aria-label="Post reactions">
                      <button
                        type="button"
                        id={`reaction-like-${post.id}`}
                        aria-pressed={Boolean(hasLiked)}
                        disabled={!!pendingReactions[`${post.id}-like`]}
                        onClick={() => handleReaction(post.id, 'like')}
                        className={`reaction-chip ${hasLiked ? 'reaction-chip--like-active' : ''}`}
                        style={{
                          cursor: pendingReactions[`${post.id}-like`] ? 'wait' : 'pointer',
                          opacity: pendingReactions[`${post.id}-like`] ? 0.72 : 1,
                        }}
                      >
                        <ThumbsUp size={15} strokeWidth={2.1} />
                        <span>Like</span>
                        {(post.reactionsCount?.like ?? 0) > 0 && (
                          <span className="reaction-count-badge">{post.reactionsCount.like}</span>
                        )}
                      </button>

                      <button
                        type="button"
                        id={`reaction-insightful-${post.id}`}
                        aria-pressed={Boolean(hasInsightful)}
                        disabled={!!pendingReactions[`${post.id}-insightful`]}
                        onClick={() => handleReaction(post.id, 'insightful')}
                        className={`reaction-chip ${hasInsightful ? 'reaction-chip--insightful-active' : ''}`}
                        style={{
                          cursor: pendingReactions[`${post.id}-insightful`] ? 'wait' : 'pointer',
                          opacity: pendingReactions[`${post.id}-insightful`] ? 0.72 : 1,
                        }}
                      >
                        <Lightbulb size={15} strokeWidth={2.1} />
                        <span>Insightful</span>
                        {(post.reactionsCount?.insightful ?? 0) > 0 && (
                          <span className="reaction-count-badge">{post.reactionsCount.insightful}</span>
                        )}
                      </button>

                      <button
                        type="button"
                        id={`reaction-support-${post.id}`}
                        aria-pressed={Boolean(hasSupport)}
                        disabled={!!pendingReactions[`${post.id}-support`]}
                        onClick={() => handleReaction(post.id, 'support')}
                        className={`reaction-chip ${hasSupport ? 'reaction-chip--support-active' : ''}`}
                        style={{
                          cursor: pendingReactions[`${post.id}-support`] ? 'wait' : 'pointer',
                          opacity: pendingReactions[`${post.id}-support`] ? 0.72 : 1,
                        }}
                      >
                        <Handshake size={15} strokeWidth={2.1} />
                        <span>Support</span>
                        {(post.reactionsCount?.support ?? 0) > 0 && (
                          <span className="reaction-count-badge">{post.reactionsCount.support}</span>
                        )}
                      </button>
                    </div>

                    {/* Comments Toggle Button */}
                    <button
                      type="button"
                      id={`toggle-comments-${post.id}`}
                      aria-expanded={isCommentsOpen}
                      onClick={() => toggleComments(post.id)}
                      className={`comment-toggle-chip ${isCommentsOpen ? 'comment-toggle-chip--open' : ''}`}
                    >
                      <MessageSquare size={15} strokeWidth={2.1} />
                      <span>
                        {post.commentsCount || 0} {post.commentsCount === 1 ? 'Comment' : 'Comments'}
                      </span>
                      {isCommentsOpen ? <ChevronUp size={14} strokeWidth={2.2} /> : <ChevronDown size={14} strokeWidth={2.2} />}
                    </button>
                  </div>

                  {/* Expandable Comments Section */}
                  {isCommentsOpen && (
                    <div
                      id={`comments-section-${post.id}`}
                      style={{
                        marginTop: '1rem',
                        paddingTop: '1rem',
                        borderTop: '1px dashed var(--border-color)',
                      }}
                    >
                      {/* Top-Level Comment Creation Form */}
                      {currentUser ? (
                        <div
                          style={{
                            background: 'var(--bg-muted)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.85rem 1rem',
                            marginBottom: '1rem',
                          }}
                        >
                          <label
                            htmlFor={`comment-input-${post.id}`}
                            style={{ display: 'block', fontSize: '0.825rem', fontWeight: 600, marginBottom: '0.4rem' }}
                          >
                            Add a comment as {currentUser.displayName}:
                          </label>
                          <textarea
                            id={`comment-input-${post.id}`}
                            rows={2}
                            value={commentInputs[post.id] || ''}
                            onChange={(e) =>
                              setCommentInputs((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            placeholder="Write a helpful, respectful comment for your peers..."
                            style={{
                              width: '100%',
                              fontSize: '0.875rem',
                              padding: '0.5rem',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--border-color)',
                              background: 'var(--bg-surface)',
                              color: 'var(--text-primary)',
                              resize: 'vertical',
                            }}
                          />

                          {commentErrorThisPost && (
                            <p style={{ color: 'var(--color-danger)', fontSize: '0.8rem', margin: '0.35rem 0', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                              <AlertTriangle size={14} strokeWidth={2} />
                              <span>{commentErrorThisPost}</span>
                            </p>
                          )}

                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginTop: '0.5rem',
                              flexWrap: 'wrap',
                              gap: '0.5rem',
                            }}
                          >
                            <label
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                fontSize: '0.8rem',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(commentAnonymous[post.id])}
                                onChange={(e) =>
                                  setCommentAnonymous((prev) => ({
                                    ...prev,
                                    [post.id]: e.target.checked,
                                  }))
                                }
                              />
                              Comment anonymously
                            </label>

                            <button
                              type="button"
                              id={`submit-comment-${post.id}`}
                              disabled={isSubmittingThisComment || !(commentInputs[post.id] || '').trim()}
                              onClick={() => handleCreateComment(post.id)}
                              className="btn"
                              style={{
                                fontSize: '0.8rem',
                                padding: '0.3rem 0.75rem',
                                opacity: isSubmittingThisComment || !(commentInputs[post.id] || '').trim() ? 0.6 : 1,
                                cursor: isSubmittingThisComment ? 'wait' : 'pointer',
                              }}
                            >
                              {isSubmittingThisComment ? 'Posting...' : 'Post Comment'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          style={{
                            background: 'var(--bg-muted)',
                            borderRadius: 'var(--radius-sm)',
                            padding: '0.75rem 1rem',
                            marginBottom: '1rem',
                            fontSize: '0.85rem',
                            color: 'var(--text-muted)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <span>Please log in or sign up to join the discussion.</span>
                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                            <Link href="/login" className="btn btn-secondary" style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}>
                              Log In
                            </Link>
                            <Link href="/signup" className="btn" style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}>
                              Sign Up
                            </Link>
                          </div>
                        </div>
                      )}

                      {/* Comments & Replies List */}
                      {isCommentsLoading ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '1rem 0' }}>
                          Loading comments...
                        </p>
                      ) : commentsList.length === 0 ? (
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center', padding: '0.75rem 0' }}>
                          No comments yet. Be the first to share your thoughts!
                        </p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                          {commentsList.map((comment) => {
                            const isCommentAuthor = currentUser && comment.author.id === currentUser.id;
                            const canDeleteComment = Boolean(
                              isCommentAuthor || (currentUser && currentUser.role === 'superadmin')
                            );
                            const isEditingThis = editingCommentId === comment.id;
                            const isReplyingToThis = activeReplyParentId === comment.id;
                            const hasReplies = Boolean(comment.replies && comment.replies.length > 0);
                            const areRepliesExpanded = Boolean(expandedReplies[comment.id]);
                            const isLiked = Boolean(comment.hasLiked);
                            const isLikingThis = Boolean(pendingCommentLikes[comment.id]);

                            return (
                              <div
                                key={comment.id}
                                id={`comment-item-${comment.id}`}
                                style={{
                                  background: 'var(--bg-muted)',
                                  borderRadius: 'var(--radius-sm)',
                                  padding: '0.75rem 0.9rem',
                                  fontSize: '0.875rem',
                                  border: highlightedItemId === comment.id ? '2px solid var(--color-primary)' : '1px solid var(--border-subtle)',
                                  boxShadow: highlightedItemId === comment.id ? '0 0 0 2px var(--color-primary), 0 0 16px var(--color-primary-glow)' : undefined,
                                  transition: 'box-shadow 0.3s ease, border-color 0.3s ease',
                                }}
                              >
                                {/* Comment Header */}
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    marginBottom: '0.35rem',
                                    flexWrap: 'wrap',
                                    gap: '0.35rem',
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                    {!comment.author.isAnonymous && comment.author.id ? (
                                      <Link href={`/profile/${comment.author.id}`} title={`View ${comment.author.displayName}'s profile`}>
                                        {comment.author.profilePictureUrl ? (
                                          <img
                                            src={resolveMediaUrl(comment.author.profilePictureUrl)}
                                            alt={comment.author.displayName}
                                            className="comment-author-avatar"
                                            crossOrigin="use-credentials"
                                            style={{
                                              width: '26px',
                                              height: '26px',
                                              borderRadius: '50%',
                                              objectFit: 'cover',
                                              border: '1px solid var(--border-color)',
                                              flexShrink: 0,
                                              cursor: 'pointer',
                                            }}
                                            onError={(e) => {
                                              e.currentTarget.style.display = 'none';
                                            }}
                                          />
                                        ) : (
                                          <div
                                            className="comment-author-avatar-placeholder"
                                            style={{
                                              width: '26px',
                                              height: '26px',
                                              borderRadius: '50%',
                                              background: 'var(--color-primary-light)',
                                              color: 'var(--color-primary-text)',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              fontSize: '0.75rem',
                                              fontWeight: 700,
                                              border: '1px solid var(--border-color)',
                                              flexShrink: 0,
                                              cursor: 'pointer',
                                            }}
                                          >
                                            {comment.author.displayName ? comment.author.displayName[0].toUpperCase() : 'U'}
                                          </div>
                                        )}
                                      </Link>
                                    ) : (
                                      <div
                                        className="comment-author-avatar-placeholder"
                                        style={{
                                          width: '26px',
                                          height: '26px',
                                          borderRadius: '50%',
                                          background: comment.author.isAnonymous ? 'var(--bg-card)' : 'var(--color-primary-light)',
                                          color: comment.author.isAnonymous ? 'var(--text-muted)' : 'var(--color-primary-text)',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          fontSize: '0.75rem',
                                          fontWeight: 700,
                                          border: '1px solid var(--border-color)',
                                          flexShrink: 0,
                                        }}
                                      >
                                        {comment.author.isAnonymous ? '?' : (comment.author.displayName ? comment.author.displayName[0].toUpperCase() : 'U')}
                                      </div>
                                    )}
                                    {!comment.author.isAnonymous && comment.author.id ? (
                                      <Link
                                        href={`/profile/${comment.author.id}`}
                                        style={{ fontWeight: 600, fontSize: '0.85rem', color: 'inherit', textDecoration: 'none' }}
                                        title={`View ${comment.author.displayName}'s profile`}
                                      >
                                        {comment.author.displayName}
                                      </Link>
                                    ) : (
                                      <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                                        {comment.author.displayName}
                                      </span>
                                    )}
                                    {comment.author.isAnonymous && (
                                      <span
                                        style={{
                                          fontSize: '0.65rem',
                                          padding: '0.05rem 0.35rem',
                                          borderRadius: '6px',
                                          background: 'var(--color-warning-bg)',
                                          border: '1px solid var(--color-warning-border)',
                                          color: 'var(--color-warning)',
                                          fontWeight: 600,
                                        }}
                                      >
                                        ANONYMOUS
                                      </span>
                                    )}
                                    {comment.author.department && (
                                      <span style={{ fontSize: '0.775rem', color: 'var(--text-muted)' }}>
                                        • {comment.author.department}
                                        {comment.author.series ? ` '${comment.author.series}` : ''}
                                      </span>
                                    )}
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                      •{' '}
                                      {new Date(comment.createdAt).toLocaleDateString(undefined, {
                                        month: 'short',
                                        day: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                    {comment.isEdited && (
                                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                        (edited)
                                      </span>
                                    )}
                                  </div>

                                  {/* Author / Moderation actions */}
                                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                                    {isCommentAuthor && !isEditingThis && (
                                      <button
                                        type="button"
                                        id={`edit-comment-btn-${comment.id}`}
                                        onClick={() => {
                                          setEditingCommentId(comment.id);
                                          setEditingCommentText(comment.content);
                                          setEditingCommentError(null);
                                        }}
                                        style={{
                                          fontSize: '0.75rem',
                                          background: 'transparent',
                                          border: 'none',
                                          color: 'var(--color-primary)',
                                          cursor: 'pointer',
                                          padding: '0.1rem 0.3rem',
                                        }}
                                      >
                                        Edit
                                      </button>
                                    )}

                                    {canDeleteComment && !isEditingThis && (
                                      <button
                                        type="button"
                                        id={`delete-comment-btn-${comment.id}`}
                                        disabled={Boolean(deletingComments[comment.id])}
                                        onClick={() => requestDeleteComment(post.id, comment.id, false)}
                                        style={{
                                          fontSize: '0.75rem',
                                          background: 'transparent',
                                          border: 'none',
                                          color: 'var(--color-danger)',
                                          cursor: deletingComments[comment.id] ? 'wait' : 'pointer',
                                          opacity: deletingComments[comment.id] ? 0.6 : 1,
                                          padding: '0.1rem 0.3rem',
                                        }}
                                      >
                                        {deletingComments[comment.id] ? 'Deleting...' : 'Delete'}
                                      </button>
                                    )}

                                    {canReportContent && !isCommentAuthor && !isEditingThis && (
                                      <button
                                        type="button"
                                        id={`report-comment-btn-${comment.id}`}
                                        onClick={() =>
                                          setReportingTarget({
                                            type: 'comment',
                                            id: comment.id,
                                            snippet: comment.content.slice(0, 80),
                                          })
                                        }
                                        style={{
                                          fontSize: '0.725rem',
                                          background: 'transparent',
                                          border: 'none',
                                          color: 'var(--text-muted)',
                                          cursor: 'pointer',
                                          padding: '0.1rem 0.25rem',
                                        }}
                                        title="Report comment"
                                      >
                                        <Flag size={12} strokeWidth={2} />
                                        <span>Report</span>
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Comment Content / Inline Edit Form */}
                                {isEditingThis ? (
                                  <div style={{ marginTop: '0.4rem' }}>
                                    <textarea
                                      rows={2}
                                      value={editingCommentText}
                                      onChange={(e) => setEditingCommentText(e.target.value)}
                                      style={{
                                        width: '100%',
                                        fontSize: '0.85rem',
                                        padding: '0.4rem',
                                        borderRadius: 'var(--radius-sm)',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-surface)',
                                        color: 'var(--text-primary)',
                                      }}
                                    />
                                    {editingCommentError && (
                                      <p style={{ color: 'var(--color-danger)', fontSize: '0.75rem', margin: '0.2rem 0', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                        <AlertTriangle size={13} strokeWidth={2} />
                                        <span>{editingCommentError}</span>
                                      </p>
                                    )}
                                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem' }}>
                                      <button
                                        type="button"
                                        disabled={savingCommentEdit || !editingCommentText.trim()}
                                        onClick={() => handleSaveCommentEdit(post.id, comment.id, false)}
                                        className="btn"
                                        style={{ fontSize: '0.75rem', padding: '0.2rem 0.6rem' }}
                                      >
                                        {savingCommentEdit ? 'Saving...' : 'Save'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingCommentId(null);
                                          setEditingCommentText('');
                                          setEditingCommentError(null);
                                        }}
                                        className="btn btn-secondary"
                                        style={{ fontSize: '0.75rem', padding: '0.2rem 0.6rem' }}
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <p
                                    style={{
                                      margin: '0.2rem 0 0.5rem',
                                      color: 'var(--text-primary)',
                                      lineHeight: '1.45',
                                      whiteSpace: 'pre-wrap',
                                    }}
                                  >
                                    {comment.content}
                                  </p>
                                )}

                                {/* Comment Action Bar: Like, Reply & Collapse Replies */}
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.5rem',
                                    marginTop: '0.4rem',
                                    flexWrap: 'wrap',
                                  }}
                                >
                                  {/* Like / Unlike Comment Button */}
                                  <button
                                    type="button"
                                    id={`like-comment-${comment.id}`}
                                    aria-pressed={isLiked}
                                    disabled={isLikingThis}
                                    onClick={() => handleToggleCommentLike(post.id, comment.id, false)}
                                    className={`comment-reaction-chip ${isLiked ? 'comment-reaction-chip--active' : ''}`}
                                    style={{
                                      cursor: isLikingThis ? 'wait' : 'pointer',
                                      opacity: isLikingThis ? 0.7 : 1,
                                    }}
                                    title={isLiked ? 'Unlike this comment' : 'Like this comment'}
                                  >
                                    <ThumbsUp size={13} strokeWidth={2.1} />
                                    <span>{isLiked ? 'Liked' : 'Like'}</span>
                                    {comment.likesCount > 0 && (
                                      <span style={{ fontWeight: 700, marginLeft: '0.1rem' }}>{comment.likesCount}</span>
                                    )}
                                  </button>

                                  {/* Reply Button (Only on top-level comments) */}
                                  <button
                                    type="button"
                                    id={`reply-comment-btn-${comment.id}`}
                                    onClick={() => {
                                      if (!currentUser) {
                                        router.push('/login');
                                        return;
                                      }
                                      setActiveReplyParentId((prev) => (prev === comment.id ? null : comment.id));
                                      setReplyErrors((prev) => ({ ...prev, [comment.id]: null }));
                                    }}
                                    className={`comment-reaction-chip ${isReplyingToThis ? 'comment-reaction-chip--active' : ''}`}
                                  >
                                    <MessageSquare size={13} strokeWidth={2} />
                                    <span>{isReplyingToThis ? 'Cancel Reply' : 'Reply'}</span>
                                  </button>

                                  {/* Toggle replies list button */}
                                  {hasReplies && (
                                    <button
                                      type="button"
                                      id={`toggle-replies-${comment.id}`}
                                      onClick={() =>
                                        setExpandedReplies((prev) => ({
                                          ...prev,
                                          [comment.id]: !prev[comment.id],
                                        }))
                                      }
                                      style={{
                                        fontSize: '0.75rem',
                                        padding: '0.22rem 0.55rem',
                                        borderRadius: 'var(--radius-full)',
                                        border: 'none',
                                        background: 'transparent',
                                        color: 'var(--color-primary-text)',
                                        cursor: 'pointer',
                                        fontWeight: 700,
                                        marginLeft: 'auto',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '0.28rem',
                                      }}
                                    >
                                      <span>
                                        {areRepliesExpanded ? 'Hide' : 'View'}{' '}
                                        {comment.repliesCount ?? comment.replies?.length ?? 0}{' '}
                                        {(comment.repliesCount ?? comment.replies?.length ?? 0) === 1 ? 'Reply' : 'Replies'}
                                      </span>
                                      {areRepliesExpanded ? (
                                        <ChevronUp size={13} strokeWidth={2.2} />
                                      ) : (
                                        <ChevronDown size={13} strokeWidth={2.2} />
                                      )}
                                    </button>
                                  )}
                                </div>

                                {/* Inline Reply Input Form */}
                                {isReplyingToThis && (
                                  <div
                                    id={`reply-form-${comment.id}`}
                                    style={{
                                      marginTop: '0.65rem',
                                      padding: '0.65rem 0.8rem',
                                      borderRadius: 'var(--radius-sm)',
                                      background: 'var(--bg-surface)',
                                      border: '1px solid var(--border-color)',
                                    }}
                                  >
                                    <label
                                      htmlFor={`reply-input-${comment.id}`}
                                      style={{ display: 'block', fontSize: '0.775rem', fontWeight: 600, marginBottom: '0.3rem' }}
                                    >
                                      Reply to {comment.author.displayName}:
                                    </label>
                                    <textarea
                                      id={`reply-input-${comment.id}`}
                                      rows={2}
                                      value={replyInputs[comment.id] || ''}
                                      onChange={(e) =>
                                        setReplyInputs((prev) => ({ ...prev, [comment.id]: e.target.value }))
                                      }
                                      placeholder="Write a reply..."
                                      style={{
                                        width: '100%',
                                        fontSize: '0.825rem',
                                        padding: '0.4rem',
                                        borderRadius: 'var(--radius-sm)',
                                        border: '1px solid var(--border-color)',
                                        background: 'var(--bg-muted)',
                                        color: 'var(--text-primary)',
                                        resize: 'vertical',
                                      }}
                                    />

                                    {replyErrors[comment.id] && (
                                      <p style={{ color: 'var(--color-danger)', fontSize: '0.75rem', margin: '0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                        <AlertTriangle size={13} strokeWidth={2} />
                                        <span>{replyErrors[comment.id]}</span>
                                      </p>
                                    )}

                                    <div
                                      style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        marginTop: '0.4rem',
                                        flexWrap: 'wrap',
                                        gap: '0.4rem',
                                      }}
                                    >
                                      <label
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '0.3rem',
                                          fontSize: '0.75rem',
                                          color: 'var(--text-muted)',
                                          cursor: 'pointer',
                                        }}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={Boolean(replyAnonymous[comment.id])}
                                          onChange={(e) =>
                                            setReplyAnonymous((prev) => ({
                                              ...prev,
                                              [comment.id]: e.target.checked,
                                            }))
                                          }
                                        />
                                        Reply anonymously
                                      </label>

                                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                                        <button
                                          type="button"
                                          id={`submit-reply-${comment.id}`}
                                          disabled={Boolean(submittingReply[comment.id]) || !(replyInputs[comment.id] || '').trim()}
                                          onClick={() => handleCreateReply(post.id, comment.id)}
                                          className="btn"
                                          style={{
                                            fontSize: '0.75rem',
                                            padding: '0.25rem 0.6rem',
                                            opacity: Boolean(submittingReply[comment.id]) || !(replyInputs[comment.id] || '').trim() ? 0.6 : 1,
                                            cursor: submittingReply[comment.id] ? 'wait' : 'pointer',
                                          }}
                                        >
                                          {submittingReply[comment.id] ? 'Saving...' : 'Post Reply'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveReplyParentId(null);
                                            setReplyErrors((prev) => ({ ...prev, [comment.id]: null }));
                                          }}
                                          className="btn btn-secondary"
                                          style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Replies Thread (1 level deep) */}
                                {areRepliesExpanded && hasReplies && (
                                  <div
                                    id={`replies-thread-${comment.id}`}
                                    style={{
                                      marginTop: '0.75rem',
                                      paddingLeft: '0.75rem',
                                      borderLeft: '2px solid var(--border-color)',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '0.6rem',
                                    }}
                                  >
                                    {(comment.replies || []).map((reply) => {
                                      const isReplyAuthor = currentUser && reply.author.id === currentUser.id;
                                      const canDeleteReply = Boolean(
                                        isReplyAuthor || (currentUser && currentUser.role === 'superadmin')
                                      );
                                      const isEditingReply = editingCommentId === reply.id;
                                      const isReplyLiked = Boolean(reply.hasLiked);
                                      const isLikingReply = Boolean(pendingCommentLikes[reply.id]);

                                      return (
                                        <div
                                          key={reply.id}
                                          id={`reply-item-${reply.id}`}
                                          style={{
                                            background: 'var(--bg-surface)',
                                            borderRadius: 'var(--radius-sm)',
                                            padding: '0.6rem 0.75rem',
                                            border: highlightedItemId === reply.id ? '2px solid var(--color-primary)' : '1px solid var(--border-color)',
                                            boxShadow: highlightedItemId === reply.id ? '0 0 0 2px var(--color-primary), 0 0 16px var(--color-primary-glow)' : undefined,
                                            fontSize: '0.85rem',
                                            transition: 'box-shadow 0.3s ease, border-color 0.3s ease',
                                          }}
                                        >
                                          {/* Reply Header */}
                                          <div
                                            style={{
                                              display: 'flex',
                                              justifyContent: 'space-between',
                                              alignItems: 'center',
                                              marginBottom: '0.25rem',
                                              flexWrap: 'wrap',
                                              gap: '0.35rem',
                                            }}
                                          >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                              {!reply.author.isAnonymous && reply.author.profilePictureUrl ? (
                                                <img
                                                  src={resolveMediaUrl(reply.author.profilePictureUrl)}
                                                  alt={reply.author.displayName}
                                                  className="reply-author-avatar"
                                                  crossOrigin="use-credentials"
                                                  style={{
                                                    width: '22px',
                                                    height: '22px',
                                                    borderRadius: '50%',
                                                    objectFit: 'cover',
                                                    border: '1px solid var(--border-color)',
                                                    flexShrink: 0,
                                                  }}
                                                  onError={(e) => {
                                                    e.currentTarget.style.display = 'none';
                                                  }}
                                                />
                                              ) : (
                                                <div
                                                  className="reply-author-avatar-placeholder"
                                                  style={{
                                                    width: '22px',
                                                    height: '22px',
                                                    borderRadius: '50%',
                                                    background: reply.author.isAnonymous ? 'var(--bg-muted)' : 'var(--color-primary-light)',
                                                    color: reply.author.isAnonymous ? 'var(--text-muted)' : 'var(--color-primary-text)',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    fontSize: '0.65rem',
                                                    fontWeight: 700,
                                                    border: '1px solid var(--border-color)',
                                                    flexShrink: 0,
                                                  }}
                                                >
                                                  {reply.author.isAnonymous ? '?' : (reply.author.displayName ? reply.author.displayName[0].toUpperCase() : 'U')}
                                                </div>
                                              )}
                                              {!reply.author.isAnonymous && reply.author.id ? (
                                                <Link
                                                  href={`/profile/${reply.author.id}`}
                                                  style={{ fontWeight: 600, fontSize: '0.825rem', color: 'inherit', textDecoration: 'none' }}
                                                  title={`View ${reply.author.displayName}'s profile`}
                                                >
                                                  {reply.author.displayName}
                                                </Link>
                                              ) : (
                                                <span style={{ fontWeight: 600, fontSize: '0.825rem' }}>
                                                  {reply.author.displayName}
                                                </span>
                                              )}
                                              {reply.author.isAnonymous && (
                                                <span
                                                  style={{
                                                    fontSize: '0.625rem',
                                                    padding: '0.05rem 0.3rem',
                                                    borderRadius: '6px',
                                                    background: 'var(--color-warning-bg)',
                                                    border: '1px solid var(--color-warning-border)',
                                                    color: 'var(--color-warning)',
                                                    fontWeight: 600,
                                                  }}
                                                >
                                                  ANONYMOUS
                                                </span>
                                              )}
                                              {reply.author.department && (
                                                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                  • {reply.author.department}
                                                  {reply.author.series ? ` '${reply.author.series}` : ''}
                                                </span>
                                              )}
                                              <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)' }}>
                                                •{' '}
                                                {new Date(reply.createdAt).toLocaleDateString(undefined, {
                                                  month: 'short',
                                                  day: 'numeric',
                                                  hour: '2-digit',
                                                  minute: '2-digit',
                                                })}
                                              </span>
                                              {reply.isEdited && (
                                                <span style={{ fontSize: '0.675rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                                  (edited)
                                                </span>
                                              )}
                                            </div>

                                            {/* Reply Author / Admin actions */}
                                            <div style={{ display: 'flex', gap: '0.35rem' }}>
                                              {isReplyAuthor && !isEditingReply && (
                                                <button
                                                  type="button"
                                                  id={`edit-reply-btn-${reply.id}`}
                                                  onClick={() => {
                                                    setEditingCommentId(reply.id);
                                                    setEditingCommentText(reply.content);
                                                    setEditingCommentError(null);
                                                  }}
                                                  style={{
                                                    fontSize: '0.725rem',
                                                    background: 'transparent',
                                                    border: 'none',
                                                    color: 'var(--color-primary)',
                                                    cursor: 'pointer',
                                                    padding: '0.1rem 0.25rem',
                                                  }}
                                                >
                                                  Edit
                                                </button>
                                              )}

                                              {canDeleteReply && !isEditingReply && (
                                                <button
                                                  type="button"
                                                  id={`delete-reply-btn-${reply.id}`}
                                                  disabled={Boolean(deletingComments[reply.id])}
                                                  onClick={() => requestDeleteComment(post.id, reply.id, true, comment.id)}
                                                  style={{
                                                    fontSize: '0.725rem',
                                                    background: 'transparent',
                                                    border: 'none',
                                                    color: 'var(--color-danger)',
                                                    cursor: deletingComments[reply.id] ? 'wait' : 'pointer',
                                                    opacity: deletingComments[reply.id] ? 0.6 : 1,
                                                    padding: '0.1rem 0.25rem',
                                                  }}
                                                >
                                                  {deletingComments[reply.id] ? 'Deleting...' : 'Delete'}
                                                </button>
                                              )}

                                              {canReportContent && !isReplyAuthor && !isEditingReply && (
                                                <button
                                                  type="button"
                                                  id={`report-reply-btn-${reply.id}`}
                                                  onClick={() =>
                                                    setReportingTarget({
                                                      type: 'comment',
                                                      id: reply.id,
                                                      snippet: reply.content.slice(0, 80),
                                                    })
                                                  }
                                                  style={{
                                                    fontSize: '0.725rem',
                                                    background: 'transparent',
                                                    border: 'none',
                                                    color: 'var(--text-muted)',
                                                    cursor: 'pointer',
                                                    padding: '0.1rem 0.25rem',
                                                  }}
                                                  title="Report reply"
                                                >
                                                  <Flag size={12} strokeWidth={2} />
                                                  <span>Report</span>
                                                </button>
                                              )}
                                            </div>
                                          </div>

                                          {/* Reply Content / Inline Edit Form */}
                                          {isEditingReply ? (
                                            <div style={{ marginTop: '0.35rem' }}>
                                              <textarea
                                                rows={2}
                                                value={editingCommentText}
                                                onChange={(e) => setEditingCommentText(e.target.value)}
                                                style={{
                                                  width: '100%',
                                                  fontSize: '0.825rem',
                                                  padding: '0.35rem',
                                                  borderRadius: 'var(--radius-sm)',
                                                  border: '1px solid var(--border-color)',
                                                  background: 'var(--bg-muted)',
                                                  color: 'var(--text-primary)',
                                                }}
                                              />
                                              {editingCommentError && (
                                                <p style={{ color: 'var(--color-danger)', fontSize: '0.75rem', margin: '0.2rem 0' }}>
                                                  <AlertTriangle size={13} strokeWidth={2} />
                                                  <span>{editingCommentError}</span>
                                                </p>
                                              )}
                                              <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.35rem' }}>
                                                <button
                                                  type="button"
                                                  disabled={savingCommentEdit || !editingCommentText.trim()}
                                                  onClick={() => handleSaveCommentEdit(post.id, reply.id, true, comment.id)}
                                                  className="btn"
                                                  style={{ fontSize: '0.725rem', padding: '0.2rem 0.5rem' }}
                                                >
                                                  {savingCommentEdit ? 'Saving...' : 'Save'}
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setEditingCommentId(null);
                                                    setEditingCommentText('');
                                                    setEditingCommentError(null);
                                                  }}
                                                  className="btn btn-secondary"
                                                  style={{ fontSize: '0.725rem', padding: '0.2rem 0.5rem' }}
                                                >
                                                  Cancel
                                                </button>
                                              </div>
                                            </div>
                                          ) : (
                                            <p
                                              style={{
                                                margin: '0.2rem 0 0.35rem',
                                                color: 'var(--text-primary)',
                                                lineHeight: '1.4',
                                                whiteSpace: 'pre-wrap',
                                              }}
                                            >
                                              {reply.content}
                                            </p>
                                          )}

                                          {/* Reply Like Button */}
                                          <div style={{ marginTop: '0.3rem' }}>
                                            <button
                                              type="button"
                                              id={`like-reply-${reply.id}`}
                                              aria-pressed={isReplyLiked}
                                              disabled={isLikingReply}
                                              onClick={() => handleToggleCommentLike(post.id, reply.id, true, comment.id)}
                                              className={`comment-reaction-chip ${isReplyLiked ? 'comment-reaction-chip--active' : ''}`}
                                              style={{
                                                fontSize: '0.725rem',
                                                padding: '0.18rem 0.55rem',
                                                minHeight: '26px',
                                                cursor: isLikingReply ? 'wait' : 'pointer',
                                                opacity: isLikingReply ? 0.7 : 1,
                                              }}
                                              title={isReplyLiked ? 'Unlike this reply' : 'Like this reply'}
                                            >
                                              <ThumbsUp size={12} strokeWidth={2.1} />
                                              <span>{isReplyLiked ? 'Liked' : 'Like'}</span>
                                              {reply.likesCount > 0 && (
                                                <span style={{ fontWeight: 700, marginLeft: '0.1rem' }}>{reply.likesCount}</span>
                                              )}
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination: Load More Posts or Caught Up state */}
        {!postsLoading && posts.length > 0 && (
          <div style={{ textAlign: 'center', marginTop: '2rem', marginBottom: '2.5rem' }}>
            {hasMore ? (
              <button
                type="button"
                id="btn-load-more-posts"
                onClick={loadMorePosts}
                disabled={loadingMore}
                className="btn btn-secondary"
                style={{ padding: '0.65rem 1.75rem', fontSize: '0.95rem', fontWeight: 600 }}
              >
                {loadingMore ? 'Loading more posts...' : 'Load More Posts'}
              </button>
            ) : (
              <p
                id="feed-caught-up-message"
                style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}
              >
                You've caught up! No more posts to show in this category.
              </p>
            )}
          </div>
        )}
        </section>
      </div>

      {/* Image Lightbox Modal (Same Tab) */}
      <dialog
        ref={dialogRef}
        className="image-lightbox"
        aria-label="Image preview"
        onClose={() => setLightboxImage(null)}
        onCancel={() => setLightboxImage(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            setLightboxImage(null);
          }
        }}
      >
        {lightboxImage && (
          <div
            style={{
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              maxWidth: '92vw',
              maxHeight: '90vh',
            }}
          >
            <button
              type="button"
              id="btn-close-feed-lightbox"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image preview"
              style={{
                position: 'absolute',
                top: '0.75rem',
                right: '0.75rem',
                padding: 0,
                background: 'rgba(15, 23, 42, 0.84)',
                color: '#ffffff',
                border: '1px solid rgba(255, 255, 255, 0.35)',
                borderRadius: '50%',
                width: '40px',
                height: '40px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                zIndex: 10,
                backdropFilter: 'blur(4px)',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
                lineHeight: 1,
              }}
              title="Close (Esc)"
            >
              <X size={20} strokeWidth={2.3} style={{ flexShrink: 0 }} />
            </button>

            <img
              src={resolveMediaUrl(lightboxImage.url)}
              alt={lightboxImage.altText || 'Post image preview'}
              crossOrigin="use-credentials"
              style={{
                maxWidth: '90vw',
                maxHeight: '85vh',
                objectFit: 'contain',
                borderRadius: 'var(--radius-md, 8px)',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.75)',
                display: 'block',
              }}
            />

            {lightboxImage.altText && (
              <div
                style={{
                  marginTop: '0.5rem',
                  color: '#f8fafc',
                  fontSize: '0.85rem',
                  textAlign: 'center',
                  background: 'rgba(15, 23, 42, 0.8)',
                  padding: '0.35rem 0.85rem',
                  borderRadius: 'var(--radius-sm, 4px)',
                  maxWidth: '90vw',
                }}
              >
                {lightboxImage.altText}
              </div>
            )}
          </div>
        )}
      </dialog>

      {/* Content Reporting Modal */}
      {reportingTarget && canReportContent && (
        <ReportModal
          isOpen={Boolean(reportingTarget)}
          targetType={reportingTarget.type}
          targetId={reportingTarget.id}
          itemSnippet={reportingTarget.snippet}
          onClose={() => setReportingTarget(null)}
          onSubmitted={() => {
            setStatusNotice({
              title: 'Report submitted successfully.',
              description: 'Community moderators will review this content.',
            });
          }}
        />
      )}

      {/* Delete Confirmation Modal Card (Posts, Comments, Replies) */}
      {(() => {
        const isDeleteBusy = deleteConfirmTarget
          ? deleteConfirmTarget.kind === 'post'
            ? Boolean(deletingPosts[deleteConfirmTarget.postId])
            : Boolean(deletingComments[deleteConfirmTarget.commentId])
          : false;

        const dialogTitle = !deleteConfirmTarget
          ? ''
          : deleteConfirmTarget.kind === 'post'
            ? 'Delete Post?'
            : deleteConfirmTarget.isReply
              ? 'Delete Reply?'
              : 'Delete Comment?';

        const dialogDescription = !deleteConfirmTarget
          ? ''
          : deleteConfirmTarget.kind === 'post'
            ? 'Are you sure you want to permanently delete this post? All associated comments and reactions will also be removed. This action cannot be undone.'
            : deleteConfirmTarget.isReply
              ? 'Are you sure you want to permanently delete this reply? This action cannot be undone.'
              : 'Are you sure you want to permanently delete this comment and any replies under it? This action cannot be undone.';

        const confirmLabel = !deleteConfirmTarget
          ? 'Delete'
          : deleteConfirmTarget.kind === 'post'
            ? 'Delete Post'
            : deleteConfirmTarget.isReply
              ? 'Delete Reply'
              : 'Delete Comment';

        return (
          <ConfirmDialog
            isOpen={Boolean(deleteConfirmTarget)}
            dialogId="feed-delete-confirm-dialog"
            cancelButtonId="btn-cancel-feed-delete"
            confirmButtonId="btn-confirm-feed-delete"
            title={dialogTitle}
            description={dialogDescription}
            confirmLabel={confirmLabel}
            busyLabel="Deleting..."
            isBusy={isDeleteBusy}
            errorMessage={deleteConfirmError}
            onCancel={() => {
              if (!isDeleteBusy) {
                setDeleteConfirmTarget(null);
                setDeleteConfirmError(null);
              }
            }}
            onConfirm={() => {
              if (!deleteConfirmTarget || isDeleteBusy) return;
              if (deleteConfirmTarget.kind === 'post') {
                void executeDeletePost(deleteConfirmTarget.postId);
              } else {
                void executeDeleteComment(
                  deleteConfirmTarget.postId,
                  deleteConfirmTarget.commentId,
                  deleteConfirmTarget.isReply,
                  deleteConfirmTarget.parentCommentId
                );
              }
            }}
          />
        );
      })()}

      {/* Delete Outcome Notice Card */}
      <ConfirmDialog
        isOpen={Boolean(statusNotice)}
        dialogId="feed-status-notice-dialog"
        confirmButtonId="btn-close-feed-status-notice"
        title={statusNotice?.title || 'Done'}
        description={statusNotice?.description || ''}
        confirmLabel="OK"
        hideCancel
        confirmVariant="primary"
        onCancel={() => setStatusNotice(null)}
        onConfirm={() => setStatusNotice(null)}
      />
    </div>
  );
}

export default function FeedPage() {
  return (
    <Suspense
      fallback={
        <div className="container" style={{ maxWidth: '860px', margin: '2rem auto', textAlign: 'center', padding: '3rem 1rem' }}>
          <p style={{ color: 'var(--text-muted)' }}>Loading feed...</p>
        </div>
      }
    >
      <FeedPageContent />
    </Suspense>
  );
}
