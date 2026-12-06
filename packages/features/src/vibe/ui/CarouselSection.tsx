import { spaNavigate } from '@bym/ym-bridge';
import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { SpriteIcon } from './SpriteIcon.tsx';

const ENABLED_CONTROL_CLASS = 'i5WuBm5mfG0mflk_1jH_';

export function useCarouselScroll(deps: ReadonlyArray<unknown> = []) {
  const listRef = useRef<HTMLOListElement | null>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const updateBounds = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 5);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 5);
  }, []);

  useEffect(() => {
    updateBounds();
    const t1 = window.setTimeout(updateBounds, 100);
    const t2 = window.setTimeout(updateBounds, 450);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [updateBounds, ...deps]);

  const scrollByOne = useCallback((direction: -1 | 1) => {
    const container = listRef.current;
    if (!container) return;
    const items = Array.from(container.children).filter((el) => el.nodeType === 1);
    if (items.length === 0) return;

    let step = 0;
    if (items.length >= 2) {
      const r0 = items[0]?.getBoundingClientRect();
      const r1 = items[1]?.getBoundingClientRect();
      if (r0 && r1) step = Math.round(r1.left - r0.left);
    }
    if (!step || step <= 0) {
      const r0 = items[0]?.getBoundingClientRect();
      step = Math.round(r0 && r0.width > 0 ? r0.width + 16 : 300);
    }

    container.scrollBy({
      left: direction * step,
      behavior: 'smooth',
    });
  }, []);

  const resetScroll = useCallback(() => {
    if (listRef.current) {
      listRef.current.scrollLeft = 0;
    }
    window.setTimeout(updateBounds, 50);
  }, [updateBounds]);

  return { listRef, atStart, atEnd, updateBounds, scrollByOne, resetScroll };
}

export interface CarouselControlsProps {
  className?: string;
  atStart: boolean;
  atEnd: boolean;
  onPrev: () => void;
  onNext: () => void;
  backwardExtraClass?: string;
}

export function CarouselControls({
  className = '',
  atStart,
  atEnd,
  onPrev,
  onNext,
  backwardExtraClass = '',
}: CarouselControlsProps) {
  return (
    <div class={`CarouselControls_root__E_hwc ${className}`.trim()}>
      <button
        class={`cpeagBA1_PblpJn8Xgtv pnM3iSP9keZOELI2oohr uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p ${atStart ? '' : ENABLED_CONTROL_CLASS} eQt33MLDiQ6DRSuLaYEp qU2apWBO1yyEK0lZ3lPO CarouselControls_control__L8t4i ${backwardExtraClass}`.trim()}
        type="button"
        aria-label="Назад"
        disabled={atStart}
        data-disabled={atStart ? 'true' : undefined}
        onClick={(e) => {
          e.preventDefault();
          onPrev();
          e.currentTarget.blur();
        }}
      >
        <span class="JjlbHZ4FaP9EAcR_1DxF">
          <SpriteIcon name="arrowLeft_xxs" className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08" />
        </span>
      </button>
      <button
        class={`cpeagBA1_PblpJn8Xgtv pnM3iSP9keZOELI2oohr uwk3hfWzB2VT7kE13SQk IlG7b1K0AD7E7AMx6F5p ${atEnd ? '' : ENABLED_CONTROL_CLASS} eQt33MLDiQ6DRSuLaYEp qU2apWBO1yyEK0lZ3lPO CarouselControls_control__L8t4i`.trim()}
        type="button"
        aria-label="Вперёд"
        disabled={atEnd}
        data-disabled={atEnd ? 'true' : undefined}
        onClick={(e) => {
          e.preventDefault();
          onNext();
          e.currentTarget.blur();
        }}
      >
        <span class="JjlbHZ4FaP9EAcR_1DxF">
          <SpriteIcon name="arrowRight_xxs" className="J9wTKytjOWG73QMoN5WP l3tE1hAMmBj2aoPPwU08" />
        </span>
      </button>
    </div>
  );
}

export interface SectionBlockHeaderProps {
  title: string;
  headingId?: string;
  href?: string;
  description?: string;
  cover?: ComponentChildren;
  headerClassName?: string;
  controlsClassName?: string;
  wrapControlsInColumnsContainer?: boolean;
  atStart: boolean;
  atEnd: boolean;
  onPrev: () => void;
  onNext: () => void;
  onTitleClick?: (e: MouseEvent) => void;
}

export function SectionBlockHeader({
  title,
  headingId,
  href,
  description,
  cover,
  headerClassName = '',
  controlsClassName = '',
  wrapControlsInColumnsContainer = false,
  atStart,
  atEnd,
  onPrev,
  onNext,
  onTitleClick,
}: SectionBlockHeaderProps) {
  const controls = (
    <CarouselControls
      className={controlsClassName}
      atStart={atStart}
      atEnd={atEnd}
      onPrev={onPrev}
      onNext={onNext}
      backwardExtraClass={
        wrapControlsInColumnsContainer ? 'CarouselWithColumnsBlock_backwardControl__b_uKR' : ''
      }
    />
  );

  return (
    <div
      class={`BlockHeader_root__j3mbg SkeletonBlock_headerContainer__fl8EX ${headerClassName}`.trim()}
    >
      <div class="BlockHeader_start__ZrGP5">
        {cover}
        <div class="BlockHeader_textContainer___2wn9">
          {href ? (
            <a
              target="_self"
              class="buOTZq_TKQOVyjMLrXvB BlockHeader_title__5xlx6"
              href={href}
              onClick={(e) => spaNavigate(href, e)}
            >
              <div class="VUb2BxfgkGQhG1RDQGwF BlockHeader_linkContainer__EuW_L">
                <span class="BlockHeader_linkText__Or6VB">
                  <h2
                    id={headingId}
                    class="_MWOVuZRvUQdXKTMcOPx Ctk8dbecq31Qh7isOJPQ nSU6fV9y80WrZEfafvww BlockHeader_heading__4iqvS"
                  >
                    {title}
                  </h2>
                </span>
                <SpriteIcon
                  name="arrowRight_xs"
                  className="TXa2RKc_Hf0QPdmUDMwI BlockHeader_titleIcon__GQFEK UwnL5AJBMMAp6NwMDdZk"
                />
              </div>
            </a>
          ) : (
            <div class="BlockHeader_title__5xlx6">
              {onTitleClick ? (
                <button
                  type="button"
                  class="buOTZq_TKQOVyjMLrXvB"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                  }}
                  onClick={onTitleClick}
                >
                  <h2
                    id={headingId}
                    class="_MWOVuZRvUQdXKTMcOPx Ctk8dbecq31Qh7isOJPQ nSU6fV9y80WrZEfafvww BlockHeader_heading__4iqvS"
                  >
                    {title}
                  </h2>
                </button>
              ) : (
                <h2
                  id={headingId}
                  class="_MWOVuZRvUQdXKTMcOPx Ctk8dbecq31Qh7isOJPQ nSU6fV9y80WrZEfafvww BlockHeader_heading__4iqvS"
                >
                  {title}
                </h2>
              )}
            </div>
          )}
          {description && (
            <span
              title={description}
              class="_MWOVuZRvUQdXKTMcOPx LezmJlldtbHWqU7l1950 jMyoZB5J9iZbzJmWOrF0 g3qWNP6xl__7qxNmtrvd _3_Mxw7Si7j2g4kWjlpR BlockHeader_description__hAk9D BlockHeader_description_widthLimit__CXxK1"
              style={{ WebkitLineClamp: 2 }}
            >
              {description}
            </span>
          )}
        </div>
      </div>
      {wrapControlsInColumnsContainer ? (
        <div class="CarouselWithColumnsBlock_controlsContainer__4_1Ao">{controls}</div>
      ) : (
        controls
      )}
    </div>
  );
}
