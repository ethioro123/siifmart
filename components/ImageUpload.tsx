import React, { useState, useRef, useCallback, useEffect } from 'react';
import { Camera, Upload, Link, X, Image as ImageIcon, RefreshCw, Loader2 } from 'lucide-react';

interface ImageUploadProps {
    value?: string;
    onChange: (imageData: string) => void;
    onError?: (error: string) => void;
    placeholder?: string;
    size?: 'sm' | 'md' | 'lg';
    className?: string;
    disabled?: boolean;
}

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif'];
const ACCEPTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.gif'];

const isValidImageFile = (file: File): boolean => {
    if (file.type && ACCEPTED_MIME_TYPES.includes(file.type.toLowerCase())) return true;
    const extension = '.' + file.name.split('.').pop()?.toLowerCase();
    return ACCEPTED_EXTENSIONS.includes(extension);
};

export default function ImageUpload({ value, onChange, onError, placeholder = 'Upload image', size = 'md', className = '', disabled = false }: ImageUploadProps) {
    const [isDragging, setIsDragging] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [showUrlInput, setShowUrlInput] = useState(false);
    const [urlInput, setUrlInput] = useState('');
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => { cameraInputRef.current?.setAttribute('capture', 'environment'); }, []);

    const sizeClasses = { sm: 'w-24 h-24', md: 'w-32 h-32', lg: 'w-40 h-40' };
    const handleError = useCallback((message: string) => { setError(message); onError?.(message); setTimeout(() => setError(null), 3000); }, [onError]);

    const compressImage = useCallback(async (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = async () => {
                    const canvas = document.createElement('canvas');
                    const ctx = canvas.getContext('2d');
                    if (!ctx) return reject('No context');
                    const MAX = 400;
                    let { width, height } = img;
                    if (width > height) {
                        if (width > MAX) { height = (height * MAX) / width; width = MAX; }
                    } else {
                        if (height > MAX) { width = (width * MAX) / height; height = MAX; }
                    }
                    canvas.width = width;
                    canvas.height = height;
                    ctx.drawImage(img, 0, 0, width, height);

                    // 1. Attempt uploading to Supabase Storage CDN (cached egress) to avoid DB egress
                    try {
                        const { supabase } = await import('../lib/supabase');
                        const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', 0.7));
                        if (blob) {
                            const fileName = `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.jpg`;
                            const { data: uploadData, error: uploadErr } = await supabase.storage
                                .from('system-assets')
                                .upload(`products/${fileName}`, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
                            if (!uploadErr && uploadData) {
                                const { data: urlData } = supabase.storage.from('system-assets').getPublicUrl(uploadData.path);
                                if (urlData?.publicUrl) {
                                    return resolve(urlData.publicUrl);
                                }
                            }
                        }
                    } catch (_) {
                        // Fallback to lightweight compressed data URL
                    }

                    // 2. Fallback: lightweight 400px JPEG string (~20KB vs 400KB previously)
                    resolve(canvas.toDataURL('image/jpeg', 0.65));
                };
                img.src = e.target?.result as string;
            };
            reader.readAsDataURL(file);
        });
    }, []);

    const processFile = useCallback(async (file: File) => {
        if (!isValidImageFile(file)) return handleError('Invalid type (JPG, PNG, HEIC only)');
        if (file.size > MAX_FILE_SIZE) return handleError('File too large (Max 10MB)');
        setIsLoading(true); try { onChange(await compressImage(file)); setError(null); } catch { handleError('Process failed'); } finally { setIsLoading(false); }
    }, [compressImage, onChange, handleError]);

    const handleUrlSubmit = useCallback(async () => {
        if (!urlInput.trim()) return handleError('Invalid URL');
        setIsLoading(true); try { onChange(urlInput); setShowUrlInput(false); setUrlInput(''); setError(null); } catch { handleError('Fetch failed'); } finally { setIsLoading(false); }
    }, [urlInput, onChange, handleError]);

    return (
        <div className={`relative ${className}`}>
            <input ref={fileInputRef} aria-label="File Upload" title="File Upload" type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && processFile(e.target.files[0])} className="hidden" disabled={disabled} />
            <input ref={cameraInputRef} aria-label="Camera Capture" title="Camera Capture" type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && processFile(e.target.files[0])} className="hidden" disabled={disabled} />

            <div onClick={!disabled && !value ? () => fileInputRef.current?.click() : undefined} onDragOver={(e) => { e.preventDefault(); !disabled && setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={(e) => { e.preventDefault(); setIsDragging(false); if (!disabled && e.dataTransfer.files?.[0]) processFile(e.dataTransfer.files[0]); }}
                className={`${sizeClasses[size]} relative overflow-hidden rounded-2xl border-2 border-dashed bg-[var(--theme-bg-subtle)] transition-colors ${isDragging ? 'border-[var(--theme-accent)]' : 'border-[var(--theme-border)] hover:border-[var(--theme-accent)]'} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${error ? 'border-[var(--theme-status-danger-border)]' : ''}`}>
                {value ? (
                    <div className="relative w-full h-full group">
                        <img src={value} alt="Product" className="w-full h-full object-cover" />
                        {!disabled && (
                            <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-[var(--theme-overlay)] p-2 opacity-100 transition-opacity sm:inset-0 sm:p-0 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                                <button type="button" onClick={() => fileInputRef.current?.click()} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-[var(--theme-bg-panel)] text-[var(--theme-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" title="Change Image" aria-label="Change Image"><RefreshCw size={18} /></button>
                                <button type="button" onClick={() => onChange('')} className="flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-[var(--theme-status-danger-bg)] text-[var(--theme-status-danger-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]" title="Remove Image" aria-label="Remove Image"><X size={18} /></button>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                        {isLoading ? <Loader2 size={24} className="animate-spin text-[var(--theme-accent)]" /> : <><ImageIcon size={28} className="mb-2 text-[var(--theme-text-secondary)]" /><p className="text-sm font-medium text-[var(--theme-text-secondary)]">{placeholder}</p></>}
                    </div>
                )}
            </div>

            {!value && !disabled && (
                <div className="flex items-center gap-2 mt-4">
                    {[
                        { icon: Upload, label: 'Browse', onClick: () => fileInputRef.current?.click() },
                        { icon: Camera, label: 'Camera', onClick: () => cameraInputRef.current?.click() },
                        { icon: Link, label: 'URL', onClick: () => setShowUrlInput(true) }
                    ].map(btn => (
                        <button key={btn.label} type="button" onClick={btn.onClick} className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--theme-bg-subtle)] px-3 py-2 text-sm font-medium text-[var(--theme-text-secondary)] transition-colors hover:bg-[var(--theme-bg-card-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">
                            <btn.icon size={12} /> {btn.label}
                        </button>
                    ))}
                </div>
            )}

            {showUrlInput && (
                <div className="absolute top-0 left-0 right-0 z-20 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-panel)] p-4 shadow-[var(--shadow-lg)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2">
                    <div className="flex items-center justify-between mb-4"><span className="text-[10px] font-black uppercase tracking-[0.2em] text-[var(--theme-text-primary)] text-[var(--theme-text-primary)]">Image Source URL</span><button type="button" onClick={() => setShowUrlInput(false)} className="text-[var(--theme-text-muted)] hover:text-[var(--theme-text-primary)] hover:text-[var(--theme-text-primary)]" title="Close" aria-label="Close"><X size={16} /></button></div>
                    <input type="url" value={urlInput} onChange={(e) => setUrlInput(e.target.value)} placeholder="https://..." className="w-full bg-[var(--theme-bg-subtle)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border border-[var(--theme-border-subtle)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)] rounded-xl px-4 py-3 text-[var(--theme-text-primary)] text-[var(--theme-text-primary)] text-xs mb-4 focus:border-[var(--theme-accent)]/50 outline-none" autoFocus />
                    <button type="button" onClick={handleUrlSubmit} className="min-h-11 w-full rounded-xl bg-[var(--theme-accent)] px-4 py-2.5 text-sm font-semibold text-[var(--theme-accent-contrast)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">Link Media Asset</button>
                </div>
            )}
            {error && <p className="text-[10px] text-[var(--theme-status-danger-text)] mt-2 text-center font-black uppercase tracking-widest">{error}</p>}
        </div>
    );
}
