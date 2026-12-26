'use client';

import Image from 'next/image';
import { useEffect, useRef } from 'react';
import { ArrowUpRight, Quote } from 'lucide-react';
import { TESTIMONIAL, splitPortfolio, type PortfolioItem } from '@/lib/homepage/content';
import { HOME_ASSETS } from '@/lib/homepage/assets';
import { trackHome } from '@/lib/homepage/track';
import { HomeImage, hasAsset } from './HomeImage';

const STATUS_LABEL: Record<PortfolioItem['status'], string> = { live: 'Live', pratinjau: 'Pratinjau' };

function WorkCard({ item, featured }: { item: PortfolioItem; featured: boolean }) {
  return (
    <article className={`hm-work${featured ? ' hm-work--featured' : ''}`} data-portfolio={item.id}>
      <div className={`hm-work-stage${item.desktopShot ? ' has-desktop' : ''}`}>
        {item.desktopShot && (
          <div className="hm-work-desktop">
            <Image src={item.desktopShot} alt={item.desktopAlt ?? ''} fill sizes={featured ? '(max-width: 900px) 80vw, 460px' : '(max-width: 900px) 80vw, 340px'} loading="lazy" />
          </div>
        )}
        <div className="hm-work-phone">
          <Image src={item.mobileShot} alt={item.mobileAlt} fill sizes={featured ? '180px' : '160px'} loading="lazy" />
        </div>
      </div>
      <div className="hm-work-body">
        <p className="hm-work-tags">
          {featured && <span className="hm-work-new">Terbaru</span>}
          <span className="hm-badge">{item.kind}</span>
          <span className={`hm-work-status is-${item.status}`}>{STATUS_LABEL[item.status]}</span>
        </p>
        <h3 className="hm-h3">{item.title}</h3>
        <dl className="hm-work-facts">
          <div><dt>Masalah</dt><dd>{item.problem}</dd></div>
          <div><dt>Hasil</dt><dd>{item.outcome}</dd></div>
        </dl>
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="hm-link hm-work-link"
          data-track="portfolio_view"
          data-track-portfolio={item.id}
          data-track-trigger="click"
        >
          Buka {item.urlLabel} <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}

/** Tahap 3 corong — KEINGINAN: bukti bisa dibuka, bukan janji. */
export function ProofSection() {
  const rootRef = useRef<HTMLDivElement>(null);
  const { latest, previous } = splitPortfolio();

  // portfolio_view: sekali per kartu saat ≥50% terlihat.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !('IntersectionObserver' in window)) return;
    const seen = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.portfolio;
          if (entry.isIntersecting && id && !seen.has(id)) {
            seen.add(id);
            trackHome('portfolio_view', { portfolio: id, trigger: 'impression' });
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.5 },
    );
    root.querySelectorAll('[data-portfolio]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const showFamilyPhoto = hasAsset(HOME_ASSETS.agenProperti);

  return (
    <section id="bukti" className="hm-section" aria-labelledby="hm-proof-title">
      <div className="hm-wrap" ref={rootRef}>
        <header className="hm-section-head hm-reveal">
          <p className="hm-eyebrow">Portofolio</p>
          <h2 id="hm-proof-title" className="hm-h2">Sudah tayang. Bisa kamu buka sekarang.</h2>
          <p className="hm-section-lead">Karya terbaru tim Suki di atas, karya sebelumnya di bawah. Semua tangkapan layar asli dari situsnya — tanpa mockup.</p>
        </header>

        <h3 className="hm-portfolio-label hm-reveal" id="hm-latest-title">Proyek terbaru</h3>
        <ul className="hm-portfolio hm-portfolio--latest" aria-labelledby="hm-latest-title">
          {latest.map((item, index) => (
            <li key={item.id} className="hm-reveal" style={{ '--i': index } as React.CSSProperties}>
              <WorkCard item={item} featured />
            </li>
          ))}
        </ul>

        {previous.length > 0 && (
          <>
            <h3 className="hm-portfolio-label hm-portfolio-label--previous hm-reveal" id="hm-previous-title">Karya sebelumnya</h3>
            <ul className="hm-portfolio" aria-labelledby="hm-previous-title">
              {previous.map((item, index) => (
                <li key={item.id} className="hm-reveal" style={{ '--i': index } as React.CSSProperties}>
                  <WorkCard item={item} featured={false} />
                </li>
              ))}
            </ul>
          </>
        )}

        {(TESTIMONIAL.verified || showFamilyPhoto) && (
        <div className={`hm-proof-strip hm-reveal${showFamilyPhoto ? ' has-photo' : ''}`}>
          {TESTIMONIAL.verified && (
          <figure className="hm-testimonial" data-verified={TESTIMONIAL.verified}>
            <Quote size={28} aria-hidden="true" />
            <blockquote>{TESTIMONIAL.quote}</blockquote>
            <figcaption>
              {TESTIMONIAL.verified
                ? `${TESTIMONIAL.name} — ${TESTIMONIAL.role} · ${TESTIMONIAL.metric}`
                : TESTIMONIAL.pendingNote}
            </figcaption>
          </figure>
          )}
          {showFamilyPhoto && (
            <figure className="hm-proof-photo">
              <div className="hm-proof-photo-frame">
                <HomeImage asset={HOME_ASSETS.agenProperti} sizes="(max-width: 900px) 92vw, 420px" className="hm-cover" />
              </div>
              <figcaption>Foto ilustrasi — bukan klien.</figcaption>
            </figure>
          )}
        </div>
        )}
      </div>
    </section>
  );
}
