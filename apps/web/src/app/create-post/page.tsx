'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ImagePlus, AlertTriangle, X } from 'lucide-react';
import { POST_CATEGORIES, CONTENT_LIMITS } from '@ruet/shared';
import { useAuth } from '../../context/AuthContext';
import { resolveMediaUrl } from '../../lib/media';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

interface UploadedImageAttachment {
  url: string;
  pathname: string;
  contentType: string;
  sizeBytes: number;
  altText?: string;
  loadFailed?: boolean;
}

export default function CreatePostPage() {
  const router = useRouter();
  const { showAuthNotice } = useAuth();
  const [content, setContent] = useState('');
  const [category, setCategory] = useState(POST_CATEGORIES[0].slug);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [images, setImages] = useState<UploadedImageAttachment[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCategoryDef = POST_CATEGORIES.find((c) => c.slug === category);
  const allowAnonymous = Boolean(selectedCategoryDef?.isAnonymousAllowed);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be under 5MB.');
      return;
    }

    setUploadingImage(true);
    setError(null);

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
        const errorMsg = data.error?.message || data.message || 'Image upload failed.';
        throw new Error(errorMsg);
      }

      const uploadedPathname = data.data?.pathname || data.data?.image?.pathname;
      const uploadedUrl = resolveMediaUrl(data.data?.url || data.data?.image?.url, uploadedPathname);
      const contentType = data.data?.contentType || data.data?.image?.contentType || file.type || 'image/jpeg';
      const sizeBytes = data.data?.sizeBytes || data.data?.image?.sizeBytes || file.size;

      if (!uploadedUrl || !uploadedPathname) {
        throw new Error('Could not attach the uploaded image. Please try again.');
      }

      setImages((prev) => [
        ...prev,
        {
          url: uploadedUrl,
          pathname: uploadedPathname,
          contentType,
          sizeBytes,
          altText: file.name,
          loadFailed: false,
        },
      ]);
    } catch (err: any) {
      setError(err.message || 'Image upload failed.');
    } finally {
      setUploadingImage(false);
      // Reset input value so re-selecting the same file triggers change
      e.target.value = '';
    }
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = content.trim();
    if (images.length === 0 && trimmed.length < CONTENT_LIMITS.POST_MIN_LENGTH) {
      setError(`Post text must contain at least ${CONTENT_LIMITS.POST_MIN_LENGTH} characters.`);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const payloadImages = images.map((img) => ({
        url: img.url,
        pathname: img.pathname,
        contentType: img.contentType,
        sizeBytes: img.sizeBytes,
        altText: img.altText,
      }));

      const res = await fetch(`${API_BASE}/posts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          category,
          content: content.trim(),
          isAnonymous: allowAnonymous ? isAnonymous : false,
          images: payloadImages,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errorMsg = data.error?.message || data.message || 'Failed to publish post.';
        throw new Error(errorMsg);
      }

      showAuthNotice({
        title: 'Post published successfully.',
        description: 'Your post is now live in the RUET Common Room community feed.',
      });
      router.push('/feed');
    } catch (err: any) {
      setError(err.message || 'An error occurred while creating the post.');
      setSubmitting(false);
    }
  }

  return (
    <div className="container" style={{ maxWidth: '750px', margin: '2rem auto', padding: '0 1rem' }}>
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '2rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0 }}>Create a Community Post</h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: '0.25rem 0 0' }}>
              Share updates, academic notes, campus events, or questions with RUETians.
            </p>
          </div>
          <Link href="/feed" className="btn btn-secondary" style={{ fontSize: '0.85rem' }}>
            ← Cancel
          </Link>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: '1.25rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Category Selection */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="post-category" style={{ display: 'block', fontWeight: 600, marginBottom: '0.5rem', fontSize: '0.9rem' }}>
              Category
            </label>
            <select
              id="post-category"
              className="input-field"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                const isAnonCat = POST_CATEGORIES.find((c) => c.slug === e.target.value)?.isAnonymousAllowed;
                if (!isAnonCat) setIsAnonymous(false);
              }}
              style={{ width: '100%' }}
            >
              {POST_CATEGORIES.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name} {cat.isAnonymousAllowed ? '— (Anonymous allowed)' : ''}
                </option>
              ))}
            </select>
            {selectedCategoryDef && (
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                {selectedCategoryDef.description}
              </p>
            )}
          </div>

          {/* Anonymity Option (if category allows) */}
          {allowAnonymous && (
            <div
              style={{
                background: 'rgba(234, 179, 8, 0.08)',
                border: '1px solid rgba(234, 179, 8, 0.25)',
                padding: '0.75rem 1rem',
                borderRadius: 'var(--radius-sm)',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
              }}
            >
              <input
                type="checkbox"
                id="is-anonymous-checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <label htmlFor="is-anonymous-checkbox" style={{ fontSize: '0.875rem', cursor: 'pointer' }}>
                <strong>Post anonymously as &ldquo;Anonymous RUETian&rdquo;</strong>
                <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.775rem' }}>
                  Your student identity will remain completely masked in the public feed.
                </span>
              </label>
            </div>
          )}

          {/* Content Textarea */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="post-content" style={{ display: 'block', fontWeight: 600, marginBottom: '0.5rem', fontSize: '0.9rem' }}>
              Post Content
            </label>
            <textarea
              id="post-content"
              className="input-field"
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="What would you like to discuss with the RUET community? Minimum 10 characters for text-only posts."
              maxLength={CONTENT_LIMITS.POST_MAX_LENGTH}
              required={images.length === 0}
              style={{ width: '100%', resize: 'vertical' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              <span>
                {images.length > 0
                  ? 'Images attached (caption optional)'
                  : `Minimum ${CONTENT_LIMITS.POST_MIN_LENGTH} characters for text-only posts`}
              </span>
              <span style={{ color: content.trim().length > 0 && content.trim().length < CONTENT_LIMITS.POST_MIN_LENGTH && images.length === 0 ? 'var(--color-danger)' : undefined }}>
                {content.trim().length}/{CONTENT_LIMITS.POST_MAX_LENGTH}
              </span>
            </div>
          </div>

          {/* Image Upload via Vercel Blob */}
          <div style={{ marginBottom: '1.5rem' }}>
            <label style={{ display: 'block', fontWeight: 600, marginBottom: '0.5rem', fontSize: '0.9rem' }}>
              Media Attachments (Optional)
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <label
                className="btn btn-secondary"
                style={{ cursor: uploadingImage ? 'not-allowed' : 'pointer', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <ImagePlus size={16} strokeWidth={2} />
                <span>{uploadingImage ? 'Uploading Image...' : 'Attach Image'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageUpload}
                  disabled={uploadingImage || images.length >= 4}
                  style={{ display: 'none' }}
                />
              </label>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                PNG, JPEG, or WebP up to 5 MB ({images.length}/4 images)
              </span>
            </div>

            {images.length > 0 && (
              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
                {images.map((img, idx) => (
                  <div
                    key={idx}
                    style={{
                      position: 'relative',
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-sm)',
                      overflow: 'hidden',
                      width: '110px',
                      height: '110px',
                      background: 'var(--bg-card)',
                    }}
                  >
                    {!img.loadFailed ? (
                      <img
                        src={resolveMediaUrl(img.url, img.pathname)}
                        alt={img.altText || 'Attached media'}
                        crossOrigin="use-credentials"
                        onError={() => {
                          setImages((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, loadFailed: true } : item))
                          );
                        }}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          padding: '0.5rem',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          alignItems: 'center',
                          background: '#fee2e2',
                          color: '#991b1b',
                          fontSize: '0.725rem',
                          textAlign: 'center',
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                          <AlertTriangle size={13} strokeWidth={2.2} />
                          Failed to load
                        </span>
                        <span style={{ fontSize: '0.65rem', marginTop: '4px', color: '#b91c1c' }}>
                          Auth / Image Error
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(idx)}
                      style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        padding: 0,
                        background: 'rgba(0,0,0,0.75)',
                        color: '#fff',
                        border: '1px solid rgba(255,255,255,0.28)',
                        borderRadius: '50%',
                        width: '26px',
                        height: '26px',
                        cursor: 'pointer',
                        lineHeight: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="Remove image"
                      aria-label="Remove image"
                    >
                      <X size={13} strokeWidth={2.4} style={{ flexShrink: 0 }} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Submit Action */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <Link href="/feed" className="btn btn-secondary">
              Cancel
            </Link>
            <button
              type="submit"
              className="btn"
              id="submit-post-btn"
              disabled={submitting || !content.trim()}
            >
              {submitting ? 'Publishing...' : 'Publish Post →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
