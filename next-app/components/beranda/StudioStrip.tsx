'use client';

import { useEffect, useId, useState } from 'react';
import { X } from 'lucide-react';
import { usePreferences } from '@/lib/preferences';
import { getBerandaLabels, fmtLabel } from '@/lib/i18n/dict-beranda';
import styles from './StudioStrip.module.css';

const WHATSAPP = 'https://wa.me/6283168321064';
const DISMISS_KEY = 'suki-studio-strip-dismissed';

const PACKAGES = [
  { name: 'Landing Page', price: 'Rp99.000', monthly: false },
  { name: 'Company Profile', price: 'Rp299.000', monthly: false },
  { name: 'Toko Online', price: 'Rp499.000', monthly: false },
  { name: 'Custom Web Application', price: 'Rp999.000', monthly: false },
  { name: 'Care', price: 'Rp49.000', monthly: true },
];

function waLink(message: string) {
  return `${WHATSAPP}?text=${encodeURIComponent(message)}`;
}

export function StudioStrip({ variant }: { variant: 'strip' | 'card' }) {
  const { language } = usePreferences();
  const b = getBerandaLabels(language);
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const isStrip = variant === 'strip';

  useEffect(() => {
    if (!isStrip) return;
    try {
      setDismissed(window.localStorage.getItem(DISMISS_KEY) === '1');
    } catch {
      /* penyimpanan opsional */
    }
  }, [isStrip]);

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* penyimpanan opsional */
    }
  }

  if (isStrip && dismissed) return null;

  const chosen = picked === null ? null : PACKAGES[picked];
  const general = 'Halo Suki, saya lihat beranda SUKI dan ingin tanya soal website.';
  const order = chosen
    ? `Halo Suki, saya tertarik ${chosen.name} ${chosen.price}${chosen.monthly ? '/bulan' : ''}.`
    : general;

  return (
    <section className={styles.box} aria-label={b.brOfferLabel}>
      <div className={isStrip ? styles.headDismiss : styles.head}>
        <strong>{isStrip ? b.brStripTitle : b.brCardTitle}</strong>
        <span>{isStrip ? b.brStripSub : b.brCardSub}</span>
      </div>
      {isStrip && (
        <button type="button" className={styles.close} onClick={dismiss} aria-label={b.brStripDismiss}>
          <X size={18} aria-hidden="true" />
        </button>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.ghost} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>
          {open ? b.brStripClosePanel : b.brStripOpen}
        </button>
        <a className={styles.primary} href={waLink(general)} target="_blank" rel="noopener noreferrer">
          {b.brWhatsApp}
        </a>
      </div>

      {open && (
        <div className={styles.panel} id={panelId}>
          <p>{b.brOfferHint}</p>
          <div className={styles.prices}>
            {PACKAGES.map((item, index) => (
              <button key={item.name} type="button" className={styles.price} aria-pressed={picked === index} onClick={() => setPicked(index)}>
                <span>{item.name}</span>
                <b>{item.price}{item.monthly ? b.brPerMonth : ''}</b>
              </button>
            ))}
          </div>
          <p>{b.brWarranty}</p>
          {chosen && (
            <a className={styles.primary} href={waLink(order)} target="_blank" rel="noopener noreferrer">
              {fmtLabel(b.brOrderCta, { name: chosen.name })}
            </a>
          )}
          <p>{b.brWorksTitle}</p>
          <ul className={styles.works}>
            <li><a href="https://suki-studio-web.vercel.app/" target="_blank" rel="noopener noreferrer">Suki Studio Web ↗</a></li>
            <li><a href="https://propertiku-zeta.vercel.app/" target="_blank" rel="noopener noreferrer">Propertiku ↗ <em>{b.brDemoLabel}</em></a></li>
            <li><a href="https://pit-property.vercel.app/" target="_blank" rel="noopener noreferrer">Pit Property ↗</a></li>
            <li><a href="https://syarief-hidayatulloh.vercel.app/" target="_blank" rel="noopener noreferrer">{b.brFounderProfile} ↗</a></li>
          </ul>
        </div>
      )}
    </section>
  );
}
