'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ADSENSE_CLIENT_ID } from '@/lib/ads/config';
import { isPersonalizedAdsAllowed } from '@/lib/ads/consent';
import { AdSenseUnit } from './AdSenseUnit';
import { HouseAd, type HouseAdCreative } from './HouseAd';
import styles from './ads.module.css';

interface PopupSlotConfig {
  provider: 'adsense' | 'house' | 'off';
  adsenseSlot?: string;
  houseAd?: (HouseAdCreative & { html_snippet?: string | null }) | null;
}

const POPUP_PLACEMENT = 'beranda-popup';
const POPUP_DELAY_MS = 30000;
const POPUP_MIN_SCROLL_PX = 200;
const POPUP_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'skad-popup-beranda-popup';

function readLastShown(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const ts = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

function markShown(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    /* mode privat: abaikan */
  }
}

/** Menjalankan kode jaringan iklan; hanya diisi admin lewat /admin/ads. */
function AdSnippet({ html }: { html: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = html;
    for (const oldScript of Array.from(host.querySelectorAll('script'))) {
      const fresh = document.createElement('script');
      for (const attr of Array.from(oldScript.attributes)) {
        fresh.setAttribute(attr.name, attr.value);
      }
      fresh.text = oldScript.text || '';
      oldScript.replaceWith(fresh);
    }
    return () => {
      host.innerHTML = '';
    };
  }, [html]);

  return <div ref={hostRef} className={styles['skad-snippet']} />;
}

interface PopupAdProps {
  /** Hook QA: paksa render tanpa fetch, delay, scroll, dan batas frekuensi. */
  previewConfig?: PopupSlotConfig | null;
}

/** Popup /beranda: 30 detik DAN sudah scroll, maks 1x per 24 jam. */
export function PopupAd({ previewConfig }: PopupAdProps) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<PopupSlotConfig | null>(previewConfig ?? null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openedOnceRef = useRef(false);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (previewConfig === undefined) return;
    setConfig(previewConfig);
    setOpen(!!previewConfig && previewConfig.provider !== 'off');
  }, [previewConfig]);

  useEffect(() => {
    if (previewConfig !== undefined) return;
    if (Date.now() - readLastShown() < POPUP_COOLDOWN_MS) return;

    let active = true;
    let waited = false;
    let scrolled = window.scrollY > POPUP_MIN_SCROLL_PX;
    let requested = false;

    const tryShow = () => {
      if (!waited || !scrolled || requested) return;
      // Jangan menimpa dialog lain (mis. composer); coba lagi di scroll berikutnya.
      if (document.querySelector('[aria-modal="true"]')) return;
      requested = true;
      void fetch(`/api/ads/slot?placement=${encodeURIComponent(POPUP_PLACEMENT)}`, { credentials: 'same-origin' })
        .then((res) => (res.ok ? res.json() : { provider: 'off' }))
        .then((data): PopupSlotConfig => {
          const provider = data?.provider === 'adsense' || data?.provider === 'house' ? data.provider : 'off';
          return {
            provider,
            adsenseSlot: typeof data?.adsenseSlot === 'string' ? data.adsenseSlot : undefined,
            houseAd: data?.houseAd ?? null,
          };
        })
        .catch((): PopupSlotConfig => ({ provider: 'off' }))
        .then((result) => {
          if (!active || openedOnceRef.current || document.querySelector('[aria-modal="true"]')) return;
          const hasAdSense = result.provider === 'adsense' && !!ADSENSE_CLIENT_ID && !!result.adsenseSlot;
          const hasHouse = result.provider === 'house' && !!result.houseAd;
          if (!hasAdSense && !hasHouse) return;
          openedOnceRef.current = true;
          markShown();
          setConfig(result);
          setOpen(true);
        });
    };

    // capture: menangkap scroll di window maupun kontainer dalam.
    const onScroll = (event: Event) => {
      const top = event.target instanceof Element ? event.target.scrollTop : window.scrollY;
      if (top > POPUP_MIN_SCROLL_PX) scrolled = true;
      tryShow();
    };
    const options = { capture: true, passive: true } as const;
    document.addEventListener('scroll', onScroll, options);
    const timer = window.setTimeout(() => {
      waited = true;
      tryShow();
    }, POPUP_DELAY_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('scroll', onScroll, options);
    };
  }, [previewConfig]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.style.overflow = previousOverflow;
    };
  }, [open, close]);

  if (!open || !config) return null;

  const showAdSense = config.provider === 'adsense' && !!ADSENSE_CLIENT_ID && !!config.adsenseSlot;
  const showHouse = config.provider === 'house' && !!config.houseAd;
  if (!showAdSense && !showHouse) return null;

  const houseAd = config.houseAd;

  return (
    <div
      className={styles['skad-popup-backdrop']}
      role="dialog"
      aria-modal="true"
      aria-label="Iklan"
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className={styles['skad-popup-card']}>
        <button ref={closeRef} type="button" className={styles['skad-popup-close']} onClick={close} aria-label="Tutup iklan">
          <X size={16} aria-hidden="true" />
        </button>
        {showAdSense ? (
          <AdSenseUnit slot={config.adsenseSlot as string} fluid nonPersonalized={!isPersonalizedAdsAllowed()} />
        ) : houseAd?.html_snippet ? (
          <>
            <span className={styles['skad-label']}>Iklan</span>
            <AdSnippet html={houseAd.html_snippet} />
          </>
        ) : (
          houseAd && <HouseAd creative={houseAd} placementId={POPUP_PLACEMENT} />
        )}
      </div>
    </div>
  );
}
