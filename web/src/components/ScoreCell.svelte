<script lang="ts">
  import { t } from '../lib/i18n.ts';
  import { formatsTip, signedScore, type ReleaseRow } from '../lib/releases.ts';

  let { score, formats }: { score: number; formats: ReleaseRow['formats'] } = $props();
  let tip = $state<{ text: string; x: number; y: number } | null>(null);
  let hovered = false;

  const top = (el: HTMLElement) => el.showPopover();

  function show(el: HTMLElement) {
    const box = el.getBoundingClientRect();
    tip = { text: formatsTip({ formats }), x: Math.min(box.right, innerWidth - 16), y: box.bottom + 6 };
  }
</script>

<button
  class="score"
  aria-label={t('release.scoreTip', { score })}
  aria-expanded={!!tip}
  onpointerenter={(e) => e.pointerType === 'mouse' && ((hovered = true), show(e.currentTarget))}
  onpointerleave={(e) => e.pointerType === 'mouse' && ((hovered = false), (tip = null))}
  onclick={(e) => (tip && !hovered ? (tip = null) : show(e.currentTarget))}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !tip) return;
    e.preventDefault();
    tip = null;
  }}
  onblur={() => (tip = null)}
>{signedScore(score, formats.length) || '0'}</button>
{#if tip}
  <div class="tip" role="tooltip" popover="manual" use:top style:left="{tip.x}px" style:top="{tip.y}px">{tip.text}</div>
{/if}

<style>
  .score {
    padding: 0 var(--s1);
    border: 0;
    border-bottom: 1px dotted var(--dim);
    background: none;
    color: inherit;
    font: inherit;
    cursor: help;
  }

  .tip {
    position: fixed;
    inset: auto;
    margin: 0;
    overflow: visible;
    z-index: 10;
    max-width: min(320px, calc(100vw - 32px));
    padding: var(--s2) var(--s3);
    border: 1px solid var(--line3);
    border-radius: var(--radius);
    background: var(--panel2);
    color: var(--txt);
    font-size: var(--fs-s);
    overflow-wrap: anywhere;
    white-space: pre-line;
    transform: translateX(-100%);
    pointer-events: none;
  }
</style>
