import { useEffect, useRef } from 'react';

/**
 * postMessage protocol for embedded iframes.
 *
 * The embed iframe measures its own content height and posts it to the
 * parent window. The parent listens for messages with `type` ==
 * 'proportional-house:resize' and updates its iframe's height.
 * Host pages can copy the snippet documented on the Methodology page.
 *
 * Snippets already pasted into other sites depend on this message: never
 * rename the type or remove a field. `embed` is the embed's path (e.g.
 * "/embed/state/ca"), for hosts that tell several embeds apart by it.
 */
export const EMBED_RESIZE_MESSAGE_TYPE = 'proportional-house:resize' as const;

export interface EmbedResizeMessage {
  type: typeof EMBED_RESIZE_MESSAGE_TYPE;
  embed: string;
  height: number;
}

/**
 * Hook: observe the supplied container's height and post it to the parent
 * window whenever it changes. No-ops if not inside an iframe.
 */
export function useEmbedHeightSync(containerRef: React.RefObject<HTMLElement | null>): void {
  const lastHeightRef = useRef<number>(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // Only post when actually inside an iframe — outside of one this would
    // post to itself, which is harmless but spammy.
    if (typeof window === 'undefined' || window.parent === window) return;

    const post = () => {
      // The border box: padding and borders are part of what the iframe has
      // to fit (a ResizeObserver entry's contentRect leaves them out).
      const height = Math.ceil(el.getBoundingClientRect().height);
      // Skip identical heights to avoid spamming the parent with no-ops.
      if (height === lastHeightRef.current) return;
      lastHeightRef.current = height;
      const msg: EmbedResizeMessage = {
        type: EMBED_RESIZE_MESSAGE_TYPE,
        embed: window.location.pathname,
        height,
      };
      // Wildcard target: we don't know which origin embedded us. The message
      // payload contains no secrets — it's just a height number — so this
      // is safe. Hosts should filter on `event.data.type` and origin if
      // they need to.
      window.parent.postMessage(msg, '*');
    };

    // Initial post.
    post();

    const ro = new ResizeObserver(post);
    ro.observe(el, { box: 'border-box' });

    return () => ro.disconnect();
  }, [containerRef]);
}
