import React, { useLayoutEffect, useRef, useState } from 'react';

/** Keep Recharts unmounted until its visible layout has measurable dimensions. */
export function MeasuredChart({ children, height = '100%' }: { children: React.ReactElement<{ width?: number; height?: number }>; height?: number | string }) {
    const hostRef = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState<{ width: number; height: number } | null>(null);

    useLayoutEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        const measure = () => {
            const bounds = host.getBoundingClientRect();
            const width = Math.floor(bounds.width);
            const measuredHeight = Math.floor(bounds.height);
            setSize(previous => {
                if (width <= 0 || measuredHeight <= 0) return null;
                if (previous?.width === width && previous.height === measuredHeight) return previous;
                return { width, height: measuredHeight };
            });
        };
        const observer = new ResizeObserver(measure);
        observer.observe(host);
        measure();
        return () => observer.disconnect();
    }, []);

    return <div ref={hostRef} className="w-full min-w-0" style={{ height }}>
        {size && React.cloneElement(children, size)}
    </div>;
}
