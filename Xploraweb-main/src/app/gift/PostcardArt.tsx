import { useState } from 'react';
import { useArtUrl } from './useArtUrl';
import {
  Amphora, Bike, BookOpen, Building2, Church, Clapperboard, Disc3, Flower2, Frame, Grape, Landmark,
  Leaf, Mic, Mountain, Music, Palette, Sailboat, ShoppingBasket, Sparkles, Store, Trees, Utensils,
  Warehouse, Waves, Wine, ChefHat, Key, Cherry, type LucideIcon,
} from 'lucide-react';
import type { GiftTheme } from './giftTypes';

// The card's own photo (from the private gift-art list) sits in a scalloped
// postage-stamp frame like the printed card. Until a card has a photo, a
// drawn vignette is shown instead.
const MOTIFS: Record<string, [LucideIcon, LucideIcon]> = {
  M01: [Disc3, Music], M02: [Palette, Sparkles], M03: [Amphora, Palette], M04: [Frame, Building2],
  M05: [ShoppingBasket, Utensils], M06: [Waves, Bike], M07: [Clapperboard, Sparkles], M08: [Mic, Music],
  M09: [Flower2, Leaf], M10: [Waves, Sparkles], M11: [Mountain, Sparkles], M12: [Trees, Leaf],
  T01: [Warehouse, Leaf], T02: [Mountain, Palette], T03: [Store, Sparkles], T04: [Church, Leaf],
  T05: [Landmark, Grape], T06: [Grape, Wine], T07: [Sailboat, Palette], T08: [Trees, Sparkles],
  T09: [Utensils, Wine], T10: [Building2, Frame], T11: [Music, Mic], T12: [ChefHat, BookOpen],
  G01: [Key, Frame], G02: [Amphora, Wine], G03: [Bike, ShoppingBasket], G04: [Wine, Utensils],
  G05: [Frame, Palette], G06: [Trees, Leaf], G07: [Grape, Cherry], G08: [Palette, Landmark],
  G09: [Mountain, Waves], G10: [Landmark, BookOpen], G11: [ShoppingBasket, Leaf], G12: [Wine, Landmark],
};

export function PostcardArt({ id, theme, artPath, size = 'lg' }: { id: string; theme: GiftTheme; artPath?: string | null; size?: 'lg' | 'sm' }) {
  const artUrl = useArtUrl(artPath);
  const [failed, setFailed] = useState(false);
  const useArt = !!artUrl && !failed;
  const [Main, Accent] = MOTIFS[id] ?? [Sparkles, Leaf];
  return (
    <div className={`gx-cardframe gx-cardframe-${size}`} aria-hidden="true">
      <div className="gx-cardframe-photo">
        {useArt && (
          <img
            src={artUrl!}
            alt=""
            onError={() => setFailed(true)}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', zIndex: 2 }}
          />
        )}
        {!artPath && (<>
        <svg viewBox="0 0 200 160" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0 }}>
          <defs>
            <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--gx-accent-soft)" stopOpacity=".55" />
              <stop offset="1" stopColor="var(--gx-paper)" />
            </linearGradient>
          </defs>
          <rect width="200" height="160" fill={`url(#sky-${id})`} />
          <circle cx="152" cy="40" r="18" fill="var(--gx-paper)" opacity=".9" />
          {theme === 'plum' ? (
            // Montréal rooftops, spires and the mountain
            <g fill="var(--gx-accent)" opacity=".22">
              <path d="M0 120 Q60 70 120 104 Q160 86 200 100 V160 H0Z" opacity=".6" />
              <path d="M0 160V118h14v-10h12v10h10V96l8-8 8 8v22h12v-14h18v14h8V82h4v-8h4v8h4v36h14v-20h20v20h10v-28l10-10 10 10v28h14v-16h16v42Z" />
            </g>
          ) : (
            // Rolling Townships hills, vines and a barn
            <g fill="var(--gx-accent)">
              <path d="M0 108 Q50 78 100 100 T200 92 V160 H0Z" opacity=".18" />
              <path d="M0 128 Q70 104 130 124 T200 118 V160 H0Z" opacity=".28" />
              <path d="M28 126v-14l10-8 10 8v14Z" opacity=".35" />
              <g stroke="var(--gx-accent)" strokeWidth="1.2" opacity=".35">
                <path d="M120 150 L150 134 M130 154 L162 136 M140 158 L174 138" />
              </g>
            </g>
          )}
          {/* botanical sprigs */}
          <g stroke="var(--gx-accent-deep)" strokeWidth="1.1" fill="none" opacity=".45" strokeLinecap="round">
            <path d="M14 150 C24 130 26 118 22 100" /><path d="M22 128 c-8-2-10-8-10-12" /><path d="M23 116 c7-2 9-7 9-11" />
            <path d="M186 150 C176 132 176 120 180 104" /><path d="M178 130 c8-2 10-8 10-12" />
          </g>
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--gx-accent-deep)' }}>
          <div style={{ position: 'relative' }}>
            <Main strokeWidth={1.1} style={{ width: size === 'lg' ? '5.2rem' : '2.6rem', height: 'auto' }} />
            <Accent strokeWidth={1.3} style={{ position: 'absolute', right: '-38%', top: '-22%', width: size === 'lg' ? '2rem' : '1.1rem', height: 'auto', color: 'var(--gx-gold)' }} />
          </div>
        </div>
        </>)}
      </div>
    </div>
  );
}
