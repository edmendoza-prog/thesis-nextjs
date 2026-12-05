import React from 'react';

export interface UserAvatarProps {
  seed: string;
  size?: number;
  className?: string;
  style?: string;
  alt?: string;
  onClick?: () => void;
}

export default function UserAvatar({
  seed,
  size = 100,
  className = '',
  style = 'avataaars',
  alt = 'User avatar',
  onClick,
}: UserAvatarProps) {
  // Support prefix-based styles like "bottts:seed123" or default to style prop
  let selectedStyle = style;
  let rawSeed = seed ? String(seed).trim() : 'User';

  if (!rawSeed) {
    rawSeed = 'User';
  }

  let avatarUrl = '';

  // Direct image paths (e.g., /mockup-assets/avatar_1.png) or full external URLs
  if (
    rawSeed.startsWith('/') ||
    rawSeed.startsWith('http://') ||
    rawSeed.startsWith('https://')
  ) {
    avatarUrl = rawSeed;
  } else if (rawSeed.startsWith('mockup-assets/')) {
    avatarUrl = `/${rawSeed}`;
  } else if (/^(avatar_\d+|teacher_\d+[a-z0-9_]*)(\.png)?$/i.test(rawSeed)) {
    const filename = rawSeed.endsWith('.png') ? rawSeed : `${rawSeed}.png`;
    avatarUrl = `/mockup-assets/${filename}`;
  } else {
    if (rawSeed.includes(':')) {
      const colonIndex = rawSeed.indexOf(':');
      selectedStyle = rawSeed.substring(0, colonIndex);
      rawSeed = rawSeed.substring(colonIndex + 1);
    }

    if (selectedStyle === 'mockup' || selectedStyle === 'local') {
      const filename = rawSeed.endsWith('.png') ? rawSeed : `${rawSeed}.png`;
      avatarUrl = `/mockup-assets/${filename}`;
    } else {
      avatarUrl = `https://api.dicebear.com/10.x/${encodeURIComponent(selectedStyle)}/svg?seed=${encodeURIComponent(rawSeed)}&size=${size}`;
    }
  }

  return (
    <img
      src={avatarUrl}
      alt={alt}
      width={size}
      height={size}
      className={`rounded-circle rounded-full object-cover ${className} ${onClick ? 'cursor-pointer' : ''}`.trim()}
      onClick={onClick}
      loading="lazy"
      onError={(e) => {
        // Graceful fallback to Dicebear if an image path fails to load
        const target = e.currentTarget;
        if (!target.dataset.fallbackApplied) {
          target.dataset.fallbackApplied = 'true';
          target.src = `https://api.dicebear.com/10.x/avataaars/svg?seed=${encodeURIComponent(rawSeed || 'User')}&size=${size}`;
        }
      }}
    />
  );
}