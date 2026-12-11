'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { KeyRound, Eye, EyeOff, Check, Circle, AlertTriangle } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { UserProfile, checkPasswordRules } from '@ruet/shared';
import { useAuth } from '../../../context/AuthContext';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { resolveMediaUrl } from '../../../lib/media';
import { API_BASE } from '../../../lib/api';
import { resetChatSocket } from '../../../lib/socket';

export default function ProfileSettingsPage() {
  const router = useRouter();
  const { setUser: setGlobalUser, showAuthNotice } = useAuth();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState('');
  const [series, setSeries] = useState('');
  const [section, setSection] = useState('');
  const [bio, setBio] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Profile picture upload states
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [showRemoveAvatarModal, setShowRemoveAvatarModal] = useState(false);
  const [removeAvatarModalError, setRemoveAvatarModalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Password management states
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Account deletion states
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const passwordEvaluation = checkPasswordRules(newPassword);

  useEffect(() => {
    setImageError(false);
  }, [user?.profilePictureUrl]);

  useEffect(() => {
    if (user) {
      setGlobalUser(user);
    }
  }, [user, setGlobalUser]);

  useEffect(() => {
    async function loadProfile() {
      try {
        const res = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data?.user) {
            const u = json.data.user;
            setUser(u);
            setDisplayName(u.displayName || '');
            setDepartment(u.department || '');
            setSeries(u.series || '');
            setSection(u.section || '');
            setBio(u.bio || '');
          }
        } else {
          router.push('/login');
        }
      } catch (err) {
        console.error('Failed to load profile', err);
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
  }, [router]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const trimmedName = displayName.trim();
    if (trimmedName.length < 2) {
      setError('Display name must be at least 2 characters.');
      setSaving(false);
      return;
    }

    const trimmedSeries = series.trim();
    if (trimmedSeries && !/^[0-9]{4}$/.test(trimmedSeries)) {
      setError('Series must contain exactly four digits (e.g. 2024 or 2201).');
      setSaving(false);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/profiles/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          displayName: trimmedName,
          department: department.trim(),
          series: series.trim(),
          section: section.trim(),
          bio: bio.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to update profile settings.');
      }

      if (data.data?.user) {
        setUser(data.data.user);
        setGlobalUser(data.data.user);
        setDisplayName(data.data.user.displayName);
      }

      showAuthNotice({
        title: 'Profile updated successfully.',
        description: 'Your actual name is now active across all discussions.',
      });
    } catch (err: any) {
      setError(err.message || 'An error occurred while saving profile changes.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarError(null);

    // 1. Client-side MIME validation (JPG, PNG, WebP)
    const validMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validMimes.includes(file.type)) {
      setAvatarError('Only JPG, PNG, and WebP images are supported.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // 2. Client-side File size limit (5 MB)
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Image exceeds the 5 MB maximum size limit.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingAvatar(true);
    setUploadProgress(15);

    try {
      // 3. Browser-side image compression
      let fileToUpload: File = file;
      try {
        setUploadProgress(30);
        const options = {
          maxSizeMB: 1,
          maxWidthOrHeight: 512,
          useWebWorker: true,
        };
        fileToUpload = await imageCompression(file, options);
        setUploadProgress(50);
      } catch (compErr) {
        console.warn('[Image Compression] Fallback to original image:', compErr);
        fileToUpload = file;
      }

      // 4. Authenticated upload using existing media API with folder 'avatars'
      setUploadProgress(70);
      const formData = new FormData();
      formData.append('image', fileToUpload);
      formData.append('folder', 'avatars');

      const uploadRes = await fetch(`${API_BASE}/media/upload`, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });

      const uploadJson = await uploadRes.json();
      if (!uploadRes.ok) {
        throw new Error(uploadJson.error?.message || uploadJson.message || 'Avatar upload failed.');
      }

      const uploadedUrl = resolveMediaUrl(uploadJson.data?.url || uploadJson.data?.image?.url);
      if (!uploadedUrl) {
        throw new Error('Could not update profile picture. Please try again.');
      }

      setUploadProgress(85);

      // 5. Save returned URL to student's profile via existing profile API
      const patchRes = await fetch(`${API_BASE}/profiles/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          profilePictureUrl: uploadedUrl,
        }),
      });

      const patchJson = await patchRes.json();
      if (!patchRes.ok) {
        throw new Error(patchJson.error?.message || 'Failed to save updated avatar to your profile.');
      }

      setUploadProgress(100);

      // 6. Update local user state immediately once both upload and save succeed
      if (patchJson.data?.user) {
        setUser(patchJson.data.user);
        setGlobalUser(patchJson.data.user);
      } else {
        setUser((prev) => (prev ? { ...prev, profilePictureUrl: uploadedUrl } : prev));
        setGlobalUser((prev) => (prev ? { ...prev, profilePictureUrl: uploadedUrl } : prev));
      }

      showAuthNotice({
        title: 'Profile picture updated successfully.',
        description: 'Profile picture uploaded and updated successfully.',
      });
    } catch (err: any) {
      setAvatarError(err.message || 'Failed to update profile picture.');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  async function handleRemoveAvatar() {
    setUploadingAvatar(true);
    setAvatarError(null);
    setRemoveAvatarModalError(null);

    try {
      const res = await fetch(`${API_BASE}/profiles/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          profilePictureUrl: '',
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || 'Failed to remove profile picture.');
      }

      if (json.data?.user) {
        setUser(json.data.user);
        setGlobalUser(json.data.user);
      } else {
        setUser((prev) => (prev ? { ...prev, profilePictureUrl: undefined } : prev));
        setGlobalUser((prev) => (prev ? { ...prev, profilePictureUrl: undefined } : prev));
      }

      setShowRemoveAvatarModal(false);
      showAuthNotice({
        title: 'Profile picture removed.',
        description: 'Your profile picture has been permanently removed.',
      });
    } catch (err: any) {
      const errorMsg = err.message || 'Failed to remove profile picture.';
      setRemoveAvatarModalError(errorMsg);
      setAvatarError(errorMsg);
    } finally {
      setUploadingAvatar(false);
    }
  }

  // Set or Change Password Handler
  async function handleSetOrChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);

    const isExistingPassword = !!user?.hasPassword;

    if (isExistingPassword && !currentPassword) {
      setPasswordError('Current password is required.');
      return;
    }

    if (!passwordEvaluation.valid) {
      setPasswordError(passwordEvaluation.errors.join('. '));
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setUpdatingPassword(true);

    try {
      const endpoint = isExistingPassword
        ? `${API_BASE}/auth/change-password`
        : `${API_BASE}/auth/set-password`;

      const payload = isExistingPassword
        ? { currentPassword, newPassword, confirmPassword }
        : { newPassword, confirmPassword };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to update password.');
      }

      showAuthNotice({
        title: isExistingPassword ? 'Password updated successfully.' : 'Password created successfully.',
        description: data.message || 'Your account password settings have been saved.',
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setUser((prev) => (prev ? { ...prev, hasPassword: true, passwordSetupRequired: false } : prev));
    } catch (err: any) {
      setPasswordError(err.message || 'An error occurred while updating password.');
    } finally {
      setUpdatingPassword(false);
    }
  }

  // Account Deletion Handler
  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDeleteError(null);

    if (deleteConfirmationText !== 'DELETE MY ACCOUNT') {
      setDeleteError('Please type "DELETE MY ACCOUNT" exactly to confirm.');
      return;
    }

    if (user?.hasPassword && !deletePassword) {
      setDeleteError('Your current password is required to confirm account deletion.');
      return;
    }

    setDeletingAccount(true);

    try {
      const res = await fetch(`${API_BASE}/auth/account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          confirmationText: deleteConfirmationText,
          password: deletePassword || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to delete account.');
      }

      setShowDeleteModal(false);
      setGlobalUser(null);
      resetChatSocket();
      showAuthNotice({
        title: 'Account permanently deleted.',
        description: 'Your RUET Common Room account and personal data have been permanently deleted.',
      });
      router.push('/login');
    } catch (err: any) {
      setDeleteError(err.message || 'Failed to delete account.');
      setDeletingAccount(false);
    }
  }

  if (loading) {
    return (
      <div className="container" style={{ padding: '3rem 1rem', textAlign: 'center' }}>
        <p style={{ color: 'var(--text-muted)' }}>Loading student profile...</p>
      </div>
    );
  }

  return (
    <div
      className="container"
      style={{
        maxWidth: '640px',
        margin: '2rem auto',
        padding: '0 1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.75rem',
      }}
    >
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '1.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 700 }}>Student Profile Settings</h1>
          <Link href="/feed" className="btn btn-secondary" style={{ fontSize: '0.85rem' }}>
            ← Back to Feed
          </Link>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        {/* Profile Picture Upload Section */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            padding: '1.25rem',
            background: 'var(--bg-card, rgba(255, 255, 255, 0.03))',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-sm, 8px)',
            marginBottom: '1.75rem',
          }}
        >
          <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600 }}>
            Profile Picture
          </label>

          {avatarError && (
            <div className="alert alert-error" role="alert" style={{ margin: 0, padding: '0.6rem 0.8rem', fontSize: '0.85rem' }}>
              {avatarError}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
            {/* Avatar Preview */}
            <div
              id="avatar-preview-container"
              style={{
                width: '88px',
                height: '88px',
                borderRadius: '50%',
                overflow: 'hidden',
                border: '2px solid var(--border-color)',
                background: 'var(--bg-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                position: 'relative',
              }}
            >
              {user?.profilePictureUrl && !imageError ? (
                <img
                  src={resolveMediaUrl(user.profilePictureUrl)}
                  alt={user.displayName || 'Student Avatar'}
                  id="avatar-preview-img"
                  crossOrigin="use-credentials"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  onError={() => setImageError(true)}
                />
              ) : (
                <span
                  id="avatar-preview-placeholder"
                  style={{
                    fontSize: '2rem',
                    fontWeight: 700,
                    color: 'var(--color-primary)',
                  }}
                >
                  {displayName ? displayName[0].toUpperCase() : 'U'}
                </span>
              )}
            </div>

            {/* Actions & Info */}
            <div style={{ flex: 1, minWidth: '200px' }}>
              <input
                ref={fileInputRef}
                type="file"
                id="avatar-file-input"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarSelect}
                style={{ display: 'none' }}
                disabled={uploadingAvatar}
              />

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                <button
                  type="button"
                  id="upload-avatar-btn"
                  className="btn btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  style={{ fontSize: '0.875rem', padding: '0.5rem 0.9rem' }}
                >
                  {uploadingAvatar ? `Uploading (${uploadProgress}%)...` : 'Upload Profile Picture'}
                </button>

                {user?.profilePictureUrl && !imageError && (
                  <button
                    type="button"
                    id="remove-avatar-btn"
                    className="btn btn-secondary"
                    onClick={() => {
                      setRemoveAvatarModalError(null);
                      setShowRemoveAvatarModal(true);
                    }}
                    disabled={uploadingAvatar}
                    style={{
                      fontSize: '0.85rem',
                      padding: '0.5rem 0.75rem',
                      color: 'var(--text-error, #ef4444)',
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>

              {uploadingAvatar && (
                <div style={{ width: '100%', maxWidth: '240px', marginTop: '0.35rem' }}>
                  <div
                    style={{
                      height: '6px',
                      background: 'var(--bg-muted)',
                      borderRadius: '3px',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${uploadProgress}%`,
                        background: 'var(--color-primary)',
                        transition: 'width 0.2s ease',
                      }}
                    />
                  </div>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Uploading & optimizing image...
                  </span>
                </div>
              )}

              <p style={{ fontSize: '0.775rem', color: 'var(--text-muted)', margin: '0.35rem 0 0' }}>
                Supports JPG, PNG, or WebP up to 5 MB.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              University Roll Email
            </label>
            <input
              type="text"
              value={user?.email || ''}
              disabled
              style={{ background: 'var(--bg-muted)', cursor: 'not-allowed' }}
            />
          </div>

          <div style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="display-name" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Display Name
            </label>
            <input
              id="display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
            <div>
              <label htmlFor="dept-input" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Department
              </label>
              <input
                id="dept-input"
                type="text"
                placeholder="e.g. CSE, EEE, ME"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="series-input" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Series
              </label>
              <input
                id="series-input"
                type="text"
                maxLength={4}
                placeholder="e.g. 2024"
                value={series}
                onChange={(e) => setSeries(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="section-input" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Section
              </label>
              <input
                id="section-input"
                type="text"
                placeholder="e.g. A, B"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                maxLength={10}
              />
            </div>
          </div>

          <div style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="bio-input" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Biography (Optional)
            </label>
            <textarea
              id="bio-input"
              rows={3}
              placeholder="Tell fellow RUETians a bit about yourself..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={300}
            />
          </div>

          <button type="submit" className="btn" disabled={saving} style={{ width: '100%', padding: '0.7rem' }}>
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </form>
      </div>

      {/* Password & Security Card */}
      <div
        id="security"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '1.75rem',
        }}
      >
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <KeyRound size={18} strokeWidth={2} style={{ color: 'var(--color-primary)' }} />
          <span>Password & Security</span>
        </h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
          {user?.hasPassword
            ? 'Update your account password. You will need your current password to confirm.'
            : 'You currently sign in with Google or an email verification code. Create a password to also sign in directly with email and password.'}
        </p>

        {passwordError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
            {passwordError}
          </div>
        )}

        <form onSubmit={handleSetOrChangePassword}>
          {user?.hasPassword && (
            <div style={{ marginBottom: '1rem' }}>
              <label
                htmlFor="current-password-input"
                style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}
              >
                Current Password
              </label>
              <input
                id="current-password-input"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
          )}

          <div style={{ marginBottom: '1rem' }}>
            <label
              htmlFor="new-password-input"
              style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}
            >
              {user?.hasPassword ? 'New Password' : 'Create Password'}
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="new-password-input"
                type={showPassword ? 'text' : 'password'}
                placeholder={user?.hasPassword ? 'Enter new password' : 'Create new password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                style={{ paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  padding: '4px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {showPassword ? <EyeOff size={16} strokeWidth={2} /> : <Eye size={16} strokeWidth={2} />}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="confirm-password-input"
              style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}
            >
              Confirm {user?.hasPassword ? 'New Password' : 'Password'}
            </label>
            <input
              id="confirm-password-input"
              type={showPassword ? 'text' : 'password'}
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          {/* Password Requirements Checklist */}
          <div
            style={{
              padding: '0.75rem',
              background: 'var(--bg-muted)',
              borderRadius: 'var(--radius-sm)',
              marginBottom: '1.25rem',
              fontSize: '0.785rem',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: '0.35rem' }}>Password Requirements:</div>
            <ul style={{ listStyle: 'none', paddingLeft: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasMinLength ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasMinLength ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least 6 characters</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasUppercase ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasUppercase ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one uppercase English letter (A-Z)</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasLowercase ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasLowercase ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one lowercase English letter (a-z)</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasNumber ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasNumber ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one number (0-9)</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasSymbol ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasSymbol ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one symbol or special character (e.g. @, #, $)</span>
              </li>
            </ul>
          </div>

          <button
            type="submit"
            id={user?.hasPassword ? 'btn-change-password' : 'btn-set-password'}
            className="btn"
            disabled={updatingPassword || !passwordEvaluation.valid || newPassword !== confirmPassword}
            style={{ width: '100%', padding: '0.7rem' }}
          >
            {updatingPassword
              ? 'Updating...'
              : user?.hasPassword
                ? 'Update Password'
                : 'Set Account Password'}
          </button>
        </form>
      </div>

      {/* Danger Zone: Account Deletion */}
      <div
        id="danger-zone"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--color-danger)',
          borderRadius: 'var(--radius-md)',
          padding: '1.75rem',
        }}
      >
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--color-danger)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <AlertTriangle size={18} strokeWidth={2} />
          <span>Delete Account</span>
        </h2>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
          Permanently delete your account and all associated personal data from RUET Common Room. All authored posts,
          comments, reactions, notifications, and profile details will be permanently removed. This action cannot be reversed.
        </p>

        {!showDeleteModal ? (
          <button
            type="button"
            id="btn-open-delete-account"
            onClick={() => setShowDeleteModal(true)}
            className="btn btn-danger"
            style={{ padding: '0.65rem 1.25rem' }}
          >
            Delete My Account
          </button>
        ) : (
          <form
            onSubmit={handleDeleteAccount}
            style={{
              padding: '1.25rem',
              background: 'var(--color-danger-bg)',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--color-danger)',
            }}
          >
            <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--color-danger)', marginBottom: '0.5rem' }}>
              Confirm Account Deletion
            </h3>
            <p style={{ fontSize: '0.825rem', marginBottom: '1rem', color: 'var(--text-primary)' }}>
              To confirm that you want to permanently delete your account, please type <strong>DELETE MY ACCOUNT</strong> in the box below:
            </p>

            {deleteError && (
              <div className="alert alert-error" role="alert" style={{ marginBottom: '1rem' }}>
                {deleteError}
              </div>
            )}

            <div style={{ marginBottom: '1rem' }}>
              <input
                id="delete-confirmation-input"
                type="text"
                placeholder='Type "DELETE MY ACCOUNT"'
                value={deleteConfirmationText}
                onChange={(e) => setDeleteConfirmationText(e.target.value)}
                required
                style={{ borderColor: 'var(--color-danger)' }}
              />
            </div>

            {user?.hasPassword && (
              <div style={{ marginBottom: '1rem' }}>
                <label
                  htmlFor="delete-password-input"
                  style={{ display: 'block', fontSize: '0.825rem', fontWeight: 600, marginBottom: '0.35rem' }}
                >
                  Confirm with Your Current Password
                </label>
                <input
                  id="delete-password-input"
                  type="password"
                  placeholder="Enter current password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  required
                />
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <button
                type="submit"
                id="btn-confirm-delete-account"
                className="btn btn-danger"
                disabled={deletingAccount || deleteConfirmationText !== 'DELETE MY ACCOUNT'}
                style={{ padding: '0.65rem 1.25rem' }}
              >
                {deletingAccount ? 'Deleting Account...' : 'Permanently Delete My Account'}
              </button>
              <button
                type="button"
                id="btn-cancel-delete-account"
                onClick={() => {
                  setShowDeleteModal(false);
                  setDeleteConfirmationText('');
                  setDeletePassword('');
                  setDeleteError(null);
                }}
                className="btn btn-secondary"
                style={{ padding: '0.65rem 1.25rem' }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      <ConfirmDialog
        isOpen={showRemoveAvatarModal}
        dialogId="remove-avatar-confirm-dialog"
        cancelButtonId="btn-cancel-remove-avatar"
        confirmButtonId="btn-confirm-remove-avatar"
        title="Remove Profile Picture?"
        description="Are you sure you want to permanently remove your current profile picture? Your account will display your initial avatar instead."
        confirmLabel="Remove Picture"
        busyLabel="Removing..."
        isBusy={uploadingAvatar}
        errorMessage={removeAvatarModalError}
        onCancel={() => {
          if (!uploadingAvatar) {
            setShowRemoveAvatarModal(false);
            setRemoveAvatarModalError(null);
          }
        }}
        onConfirm={() => {
          if (!uploadingAvatar) {
            void handleRemoveAvatar();
          }
        }}
      />
    </div>
  );
}
