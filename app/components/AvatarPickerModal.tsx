'use client';

import { useState, useEffect, useRef } from 'react';
import UserAvatar from './UserAvatar';

export interface AvatarOption {
  id: string;
  name: string;
  seed: string;
  category: string;
}

export const PRESET_AVATARS: AvatarOption[] = [
  // Teacher Avatars (from mockup-assets)
  { id: 'teacher-1', name: 'Teacher 1', seed: '/mockup-assets/teacher_1_long_hair_glasses.png', category: 'Teachers' },
  { id: 'teacher-2', name: 'Teacher 2', seed: '/mockup-assets/teacher_2_curly_hair_blazer.png', category: 'Teachers' },
  { id: 'teacher-3', name: 'Teacher 3', seed: '/mockup-assets/teacher_3_bun_cardigan.png', category: 'Teachers' },
  { id: 'teacher-4', name: 'Teacher 4', seed: '/mockup-assets/teacher_4_gray_hair_bowtie.png', category: 'Teachers' },
  { id: 'teacher-5', name: 'Teacher 5', seed: '/mockup-assets/teacher_5_afro_earrings.png', category: 'Teachers' },
  { id: 'teacher-6', name: 'Teacher 6', seed: '/mockup-assets/teacher_6_black_hair_glasses_tie.png', category: 'Teachers' },
  { id: 'teacher-7', name: 'Teacher 7', seed: '/mockup-assets/teacher_7_hijab.png', category: 'Teachers' },
  { id: 'teacher-8', name: 'Teacher 8', seed: '/mockup-assets/teacher_8_ginger_beard_vest.png', category: 'Teachers' },
  { id: 'teacher-9', name: 'Teacher 9', seed: '/mockup-assets/teacher_9_blonde_bob.png', category: 'Teachers' },

  // Student Avatars (from mockup-assets)
  { id: 'mockup-1', name: 'Avatar 1', seed: '/mockup-assets/avatar_1.png', category: 'Students' },
  { id: 'mockup-2', name: 'Avatar 2', seed: '/mockup-assets/avatar_2.png', category: 'Students' },
  { id: 'mockup-3', name: 'Avatar 3', seed: '/mockup-assets/avatar_3.png', category: 'Students' },
  { id: 'mockup-4', name: 'Avatar 4', seed: '/mockup-assets/avatar_4.png', category: 'Students' },
  { id: 'mockup-5', name: 'Avatar 5', seed: '/mockup-assets/avatar_5.png', category: 'Students' },
  { id: 'mockup-6', name: 'Avatar 6', seed: '/mockup-assets/avatar_6.png', category: 'Students' },
  { id: 'mockup-7', name: 'Avatar 7', seed: '/mockup-assets/avatar_7.png', category: 'Students' },
  { id: 'mockup-8', name: 'Avatar 8', seed: '/mockup-assets/avatar_8.png', category: 'Students' },
  { id: 'mockup-9', name: 'Avatar 9', seed: '/mockup-assets/avatar_9.png', category: 'Students' },

  // Cartoon Kids (Avataaars)
  { id: 'kid-1', name: 'Sunny Sam', seed: 'avataaars:Sammy', category: 'Kids' },
  { id: 'kid-2', name: 'Clever Zoe', seed: 'avataaars:Zoe', category: 'Kids' },
  { id: 'kid-3', name: 'Super Max', seed: 'avataaars:Max', category: 'Kids' },
  { id: 'kid-4', name: 'Star Lily', seed: 'avataaars:Lily', category: 'Kids' },
  { id: 'kid-5', name: 'Bright Leo', seed: 'avataaars:Leo', category: 'Kids' },
  { id: 'kid-6', name: 'Joy Maya', seed: 'avataaars:Maya', category: 'Kids' },

  // Adventurers
  { id: 'adv-1', name: 'Dino Explorer', seed: 'adventurer:Alex', category: 'Adventurers' },
  { id: 'adv-2', name: 'Quest Oliver', seed: 'adventurer:Oliver', category: 'Adventurers' },
  { id: 'adv-3', name: 'Brave Scout', seed: 'adventurer:Scout', category: 'Adventurers' },
  { id: 'adv-4', name: 'Hero Luna', seed: 'adventurer:Luna', category: 'Adventurers' },

  // Playful Robots (Bottts)
  { id: 'bot-1', name: 'Sparky Bot', seed: 'bottts:Sparky', category: 'Robots' },
  { id: 'bot-2', name: 'Gizmo Champ', seed: 'bottts:Gizmo', category: 'Robots' },
  { id: 'bot-3', name: 'Pixel Pal', seed: 'bottts:Pixel', category: 'Robots' },
  { id: 'bot-4', name: 'Turbo Zoom', seed: 'bottts:Turbo', category: 'Robots' },

  // Friendly Emojis & Characters
  { id: 'fun-1', name: 'Happy Star', seed: 'fun-emoji:HappyStar', category: 'Emoji & Fun' },
  { id: 'fun-2', name: 'Cool Breeze', seed: 'fun-emoji:CoolBreeze', category: 'Emoji & Fun' },
  { id: 'fun-3', name: 'Sunny Smile', seed: 'lorelei:Sunny', category: 'Emoji & Fun' },
  { id: 'fun-4', name: 'Magic Wonder', seed: 'lorelei:Wonder', category: 'Emoji & Fun' },
];

interface AvatarPickerModalProps {
  isOpen: boolean;
  currentSeed: string;
  onClose: () => void;
  onSelect: (newSeed: string) => void;
  title?: string;
  description?: string;
  defaultCategory?: string;
}

export default function AvatarPickerModal({
  isOpen,
  currentSeed,
  onClose,
  onSelect,
  title = 'Choose Your Avatar',
  description = 'Pick your favorite friendly cartoon character or click surprise to find a new one!',
  defaultCategory = 'All',
}: AvatarPickerModalProps) {
  const [selectedSeed, setSelectedSeed] = useState<string>(currentSeed || '/mockup-assets/avatar_1.png');
  const [activeCategory, setActiveCategory] = useState<string>(defaultCategory);
  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (currentSeed) {
      setSelectedSeed(currentSeed);
    }
  }, [currentSeed, isOpen]);

  useEffect(() => {
    if (defaultCategory) {
      setActiveCategory(defaultCategory);
    }
  }, [defaultCategory, isOpen]);

  const categories = ['All', 'Teachers', 'Students', 'Kids', 'Adventurers', 'Robots', 'Emoji & Fun'];

  const filteredPresets = activeCategory === 'All'
    ? PRESET_AVATARS
    : PRESET_AVATARS.filter((item) => item.category === activeCategory);

  const extendedPresets = [
    ...filteredPresets.map((a, i) => ({ ...a, uniqueKey: `set0-${a.id}-${i}` })),
    ...filteredPresets.map((a, i) => ({ ...a, uniqueKey: `set1-${a.id}-${i}` })),
    ...filteredPresets.map((a, i) => ({ ...a, uniqueKey: `set2-${a.id}-${i}` })),
  ];

  const [virtualIndex, setVirtualIndex] = useState(() => {
    const initIdx = Math.max(0, filteredPresets.findIndex((p) => p.seed === selectedSeed));
    return initIdx + filteredPresets.length;
  });
  const [isTransitioning, setIsTransitioning] = useState(true);

  // When modal opens or activeCategory changes, re-center in middle set
  useEffect(() => {
    const targetSeed = currentSeed || selectedSeed;
    const initIdx = Math.max(0, filteredPresets.findIndex((p) => p.seed === targetSeed));
    setVirtualIndex(initIdx + filteredPresets.length);
  }, [activeCategory, isOpen, currentSeed]);

  const actualIndex = filteredPresets.length
    ? ((virtualIndex % filteredPresets.length) + filteredPresets.length) % filteredPresets.length
    : 0;

  useEffect(() => {
    if (filteredPresets[actualIndex]) {
      setSelectedSeed(filteredPresets[actualIndex].seed);
    }
  }, [actualIndex, activeCategory]);

  const handleTransitionEnd = () => {
    const N = filteredPresets.length;
    if (N === 0) return;
    if (virtualIndex < N) {
      setIsTransitioning(false);
      setVirtualIndex(virtualIndex + N);
    } else if (virtualIndex >= N * 2) {
      setIsTransitioning(false);
      setVirtualIndex(virtualIndex - N);
    }
  };

  useEffect(() => {
    if (!isTransitioning) {
      const frame = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsTransitioning(true);
        });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isTransitioning]);

  const touchStartX = useRef<number | null>(null);
  const mouseStartX = useRef<number | null>(null);

  if (!isOpen) return null;

  const handlePrev = () => {
    setIsTransitioning(true);
    setVirtualIndex((prev) => prev - 1);
  };

  const handleNext = () => {
    setIsTransitioning(true);
    setVirtualIndex((prev) => prev + 1);
  };

  const selectPresetByActualIndex = (targetActual: number) => {
    const N = filteredPresets.length;
    if (!N) return;
    let delta = targetActual - actualIndex;
    if (delta > Math.floor(N / 2)) delta -= N;
    if (delta < -Math.floor(N / 2)) delta += N;
    setIsTransitioning(true);
    setVirtualIndex((prev) => prev + delta);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    if (Math.abs(deltaX) > 35) {
      if (deltaX > 0) {
        handlePrev();
      } else {
        handleNext();
      }
    }
    touchStartX.current = null;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    mouseStartX.current = e.clientX;
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (mouseStartX.current === null) return;
    const deltaX = e.clientX - mouseStartX.current;
    if (Math.abs(deltaX) > 35) {
      if (deltaX > 0) {
        handlePrev();
      } else {
        handleNext();
      }
    }
    mouseStartX.current = null;
  };

  const handleRandomize = () => {
    const N = filteredPresets.length;
    if (!N) return;
    let nextActual = Math.floor(Math.random() * N);
    if (nextActual === actualIndex && N > 1) {
      nextActual = (nextActual + 1) % N;
    }
    selectPresetByActualIndex(nextActual);
  };

  const handleConfirm = () => {
    onSelect(selectedSeed);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
      <div
        className="relative w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 bg-linear-to-r from-blue-50/70 via-indigo-50/40 to-white">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">🎨</span>
              <h2 className="font-heading text-xl md:text-2xl font-bold text-slate-900">{title}</h2>
            </div>
            <p className="text-xs md:text-sm text-slate-500 mt-1">{description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-800 transition cursor-pointer"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Category Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  activeCategory === cat
                    ? 'bg-[#4255FF] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Reference-Image Style Cover-flow Stage (Transparent Background & Fixed Centering) */}
          <div className="space-y-3">
            <div
              className="relative w-full h-44 sm:h-48 rounded-3xl overflow-hidden select-none bg-transparent flex items-center justify-center border border-slate-200/90 cursor-grab active:cursor-grabbing"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              onMouseDown={handleMouseDown}
              onMouseUp={handleMouseUp}
            >
              {/* Top Pointer Arrow */}
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none drop-shadow-xs">
                <svg width="22" height="13" viewBox="0 0 22 13" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M9.268 11.536a2 2 0 003.464 0l7.268-9.536A2 2 0 0018.268 0H3.732a2 2 0 00-1.732 2l7.268 9.536z" fill="#4255FF" />
                </svg>
              </div>

              {/* Bottom Pointer Arrow */}
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none drop-shadow-xs">
                <svg width="22" height="13" viewBox="0 0 22 13" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M9.268 1.464a2 2 0 013.464 0l7.268 9.536A2 2 0 0118.268 13H3.732a2 2 0 01-1.732-2l7.268-9.536z" fill="#4255FF" />
                </svg>
              </div>

              {/* Left Arrow Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrev();
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 h-9 w-9 rounded-full bg-white border border-slate-200 text-slate-600 hover:text-[#4255FF] hover:border-[#4255FF] shadow-xs flex items-center justify-center transition cursor-pointer active:scale-90"
                aria-label="Previous avatar"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
                </svg>
              </button>

              {/* Right Arrow Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 z-30 h-9 w-9 rounded-full bg-white border border-slate-200 text-slate-600 hover:text-[#4255FF] hover:border-[#4255FF] shadow-xs flex items-center justify-center transition cursor-pointer active:scale-90"
                aria-label="Next avatar"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
                </svg>
              </button>

              {/* Sliding Avatars Horizontal Track: Seamless Infinite Loop */}
              <div className="w-full overflow-hidden relative h-full flex items-center pointer-events-auto">
                <div
                  onTransitionEnd={handleTransitionEnd}
                  className={`absolute left-1/2 top-1/2 -translate-y-1/2 flex items-center will-change-transform ${
                    isTransitioning ? 'transition-transform duration-300 ease-out' : 'transition-none'
                  }`}
                  style={{
                    transform: `translateX(-${(virtualIndex * 110) + 55}px)`,
                  }}
                >
                  {extendedPresets.map((avatar, idx) => {
                    const isCenter = virtualIndex === idx;
                    const dist = Math.abs(idx - virtualIndex);

                    return (
                      <div
                        key={avatar.uniqueKey}
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsTransitioning(true);
                          setVirtualIndex(idx);
                        }}
                        className="w-[110px] flex items-center justify-center shrink-0 cursor-pointer transition-all duration-300"
                      >
                        <div
                          className={`rounded-full flex items-center justify-center overflow-hidden transition-all duration-300 bg-white ${
                            isCenter
                              ? 'w-24 h-24 sm:w-26 sm:h-26 ring-4 ring-[#4255FF] shadow-lg scale-115 z-20'
                              : dist === 1
                              ? 'w-18 h-18 sm:w-20 sm:h-20 ring-2 ring-slate-200 shadow-xs opacity-75 scale-95 z-10 hover:opacity-100 hover:scale-100'
                              : 'w-14 h-14 sm:w-16 sm:h-16 ring-2 ring-slate-200/60 shadow-xs opacity-40 scale-85 z-0 hover:opacity-75 hover:scale-90'
                          }`}
                        >
                          <UserAvatar seed={avatar.seed} size={isCenter ? 104 : 80} className="w-full h-full object-cover" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-100 bg-slate-50/70">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-200 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex items-center gap-2 rounded-xl bg-[#4255FF] px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-[#4255FF]/20 hover:bg-[#3444D9] transition cursor-pointer"
          >
            <span>✨</span> Save Avatar
          </button>
        </div>
      </div>
    </div>
  );
}
