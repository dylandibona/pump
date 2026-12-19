// SceneImage — a full-bleed scene photograph with an optional Ken Burns
// breath: one slow scale/translate cycle so the retrowave scenes feel alive
// without calling attention to themselves. Transform-only (WKWebView
// composites it on the GPU) and fully disabled under prefers-reduced-motion
// (see .scene-kenburns in globals.css). Plain <img> on purpose: the static
// export serves assets unoptimized, and next/image adds nothing here.
// Keep at most ONE Ken Burns layer per screen (refresh brief rule H).

export function SceneImage({
  src,
  kenBurns = false,
  objectPosition,
  className = '',
}: {
  src: string;
  kenBurns?: boolean;
  objectPosition?: string;
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      draggable={false}
      className={`absolute inset-0 w-full h-full object-cover select-none ${kenBurns ? 'scene-kenburns' : ''} ${className}`}
      style={objectPosition ? { objectPosition } : undefined}
    />
  );
}
