'use client';

import { useCallback, useEffect, useState, useRef, type ReactNode } from 'react';
import { useDropzone } from 'react-dropzone';
import { EventData } from '@/types/event';
import LoadingAnimation from './LoadingAnimation';
import RocketLaunchAnimation from './RocketLaunchAnimation';
import { toast } from 'react-toastify';
import { logClientError } from '../lib/error-tool';
import { startDraftImageCrop, type DraftImageCrop, type DraftImageScan } from '../../lib/draft-image-crop';

interface ImageUploaderProps {
    onProcessed: (data: EventData | EventData[], imageUrl: string, debugInfo?: any, crop?: DraftImageCrop) => void;
    onError: (error: string) => void;
    onStart?: () => DraftImageScan;
    onBackgroundUpload?: (file: File) => Promise<void>;
    reviewFile?: File | null;
    scanActions?: ReactNode;
}

export default function ImageUploader({ onProcessed, onError, onStart, onBackgroundUpload, reviewFile, scanActions }: ImageUploaderProps) {
    const [isProcessing, setIsProcessing] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const sending = useRef(false);
    const [processingMessage, setProcessingMessage] = useState('Scansione immagine in corso');
    const [processingPhase, setProcessingPhase] = useState<'scan-image' | 'scan-pdf'>('scan-image');
    const [showSourcePicker, setShowSourcePicker] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const cancelRequest = useRef<(() => void) | undefined>(undefined);
    useEffect(() => () => cancelRequest.current?.(), []);

    const processFile = async (file: File, manual = false) => {
        if (sending.current) return;
        setShowSourcePicker(false);
        if (file.size > 10 * 1024 * 1024) { // 10MB limit
            onError('La locandina deve pesare meno di 10 MB.');
            return;
        }
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        if (onBackgroundUpload && !isPdf && !manual) {
            sending.current = true;
            setIsSending(true);
            try {
                await onBackgroundUpload(file);
            } catch (error) {
                onError(error instanceof Error ? error.message : 'Invio non riuscito.');
            } finally {
                sending.current = false;
                setIsSending(false);
            }
            return;
        }
        cancelRequest.current?.();
        const scan = onStart?.();
        const crop = isPdf ? undefined : startDraftImageCrop(file);
        if (crop) scan?.registerCrop(crop);
        let cancelled = false;
        let handedOff = false;
        let originalImageUrl: string | undefined;
        const controller = new AbortController();
        cancelRequest.current = () => {
            cancelled = true;
            controller.abort();
            if (!handedOff) crop?.cancel();
        };
        const isCurrent = () => !cancelled && (!scan || scan.isCurrent());

        setProcessingMessage(isPdf ? 'Scansione PDF in corso' : 'Scansione immagine in corso');
        setProcessingPhase(isPdf ? 'scan-pdf' : 'scan-image');
        setIsProcessing(true);

        try {
            const response = await fetch(isPdf ? '/api/process-pdf' : '/api/process-image', {
                method: 'POST',
                signal: controller.signal,
                body: (() => {
                    const formData = new FormData();
                    formData.append(isPdf ? 'document' : 'image', file);
                    return formData;
                })(),
            });

            if (!isCurrent()) return;
            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                if (!isCurrent()) return;
                const errorMessage = errorData.error || 'Impossibile elaborare l\'immagine';
                if ((response.status === 422 && errorData.code === 'POSTER_PRIVACY_REVIEW_REQUIRED') ||
                    (response.status === 503 && errorData.code === 'VISION_SERVICE_UNAVAILABLE')) {
                    toast.warn(errorMessage);
                    onError(errorMessage);
                    return;
                }
                throw new Error(errorMessage);
            }

            const data = await response.json();
            if (!isCurrent()) return;
            console.log('[ImageUploader] 📦 Received data:', data);

            if (data.error) {
                console.error('[ImageUploader] ❌ Error in response body:', data.error);
                throw new Error(data.error);
            }

            if (!isPdf && !data.previewImageDataUrl) {
                toast.warn(data.imageWarning?.message || 'Evento generato senza copertina: immagine non disponibile. Puoi aggiungerla manualmente.', { autoClose: false });
            }
            const imageUrl = data.previewImageDataUrl
                ? URL.createObjectURL(await (await fetch(data.previewImageDataUrl)).blob())
                : isPdf ? URL.createObjectURL(file) : '';
            if (!isCurrent()) {
                if (imageUrl) URL.revokeObjectURL(imageUrl);
                return;
            }

            // Handle new response structure { events: [], debug: {} }
            if (data.events && Array.isArray(data.events)) {
                if (!data.events.length) {
                    const counts = data.debug?.scanCounts;
                    throw new Error(counts
                        ? `Nessun candidato completato (${counts.failed || 0} non riusciti, ${counts.pending || 0} in attesa). Riprova con il documento o un URL sorgente.`
                        : 'Nessun evento trovato nella fonte selezionata.');
                }
                if (!isPdf) originalImageUrl = URL.createObjectURL(file);
                console.log(`[ImageUploader] ✅ Ricevuti ${data.events.length} eventi`);
                onProcessed(data.events.map((event: EventData) => ({ ...event, imageUrl: undefined, originalImageUrl })), imageUrl, data.debug, crop);
            } else {
                // Fallback for old structure or single event
                if (!isPdf) originalImageUrl = URL.createObjectURL(file);
                console.log('[ImageUploader] ✅ Ricevuto evento singolo/vecchio formato');
                onProcessed({ ...data, imageUrl: undefined, originalImageUrl }, imageUrl, data.debug, crop);
            }
            handedOff = true;
        } catch (error) {
            if (!isCurrent()) return;
            const errorMessage = error instanceof Error
                ? error.message
                : 'Impossibile elaborare l\'immagine';
            const isExpectedOcrMessage = errorMessage.startsWith('Nessun testo leggibile trovato nell\'immagine');

            if (isExpectedOcrMessage) {
                // Errore atteso lato business: loggalo come warning senza farlo apparire come errore di Next.js
                console.warn('[ImageUploader] OCR warning:', errorMessage);
                logClientError({
                    message: errorMessage,
                    source: 'ImageUploader',
                    severity: 'warning',
                });
            } else {
                console.error('[ImageUploader] ❌ Error:', errorMessage);
                if (error instanceof Error && error.stack) {
                    console.error('[ImageUploader] Stack:', error.stack);
                }
                logClientError({
                    message: errorMessage,
                    source: 'ImageUploader',
                    severity: 'error',
                });
            }
            // Mostra un toast all'utente per gli errori critici (OCR, API, ecc.)
            toast.error(errorMessage);
            onError(errorMessage);
        } finally {
            if (!handedOff) crop?.cancel();
            if (!handedOff && originalImageUrl) URL.revokeObjectURL(originalImageUrl);
            if (!cancelled) {
                setIsProcessing(false);
                setShowSourcePicker(false);
            }
        }
    };

    const onDrop = useCallback(async (acceptedFiles: File[]) => {
        if (acceptedFiles.length === 0) return;
        const file = acceptedFiles[0];
        await processFile(file);
    }, [onProcessed, onError, onStart, onBackgroundUpload]);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'image/*': ['.jpeg', '.jpg', '.png', '.gif', '.webp'],
            'application/pdf': ['.pdf'],
        },
        maxFiles: 1,
        noClick: true, // Disable click to show custom picker
        noKeyboard: true
    });

    const handleAreaClick = () => {
        // Check if we're on mobile
        const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

        if (isMobile) {
            setShowSourcePicker(true);
        } else {
            // Desktop: open file picker directly
            fileInputRef.current?.click();
        }
    };

    const handleCameraClick = () => {
        setShowSourcePicker(false);
        cameraInputRef.current?.click();
    };

    const handleGalleryClick = () => {
        setShowSourcePicker(false);
        fileInputRef.current?.click();
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            await processFile(file);
        }
        // Reset input
        event.target.value = '';
    };

    const processFileRef = useRef(processFile);
    useEffect(() => {
        processFileRef.current = processFile;
    });

    const openedReview = useRef<File | null>(null);
    useEffect(() => {
        if (!reviewFile || openedReview.current === reviewFile || isSending || isProcessing) return;
        openedReview.current = reviewFile;
        void processFileRef.current(reviewFile, true);
    }, [reviewFile, isSending, isProcessing]);

    useEffect(() => {
        if (isProcessing || isSending) return;

        const handlePaste = (event: ClipboardEvent) => {
            const target = event.target as HTMLElement | null;
            if (target?.closest('input, textarea, [contenteditable="true"]')) return;

            const item = Array.from(event.clipboardData?.items ?? []).find(
                (i) => i.kind === 'file' && i.type.startsWith('image/')
            );
            const file = item?.getAsFile();
            if (!file) return;

            event.preventDefault();
            processFileRef.current(file);
        };

        document.addEventListener('paste', handlePaste);
        return () => document.removeEventListener('paste', handlePaste);
    }, [isProcessing, isSending]);

    const handleClipboardClick = async () => {
        setShowSourcePicker(false);
        try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                const type = item.types.find((t) => t.startsWith('image/'));
                if (type) {
                    const blob = await item.getType(type);
                    const ext = type.split('/')[1] || 'png';
                    await processFile(new File([blob], `clipboard.${ext}`, { type }));
                    return;
                }
            }
            toast.info('Nessuna immagine negli appunti');
        } catch {
            toast.error('Impossibile leggere gli appunti');
        }
    };

    return (
        <>
            <div
                {...getRootProps()}
                onClick={handleAreaClick}
                className={`image-upload-zone p-10 border-2 border-dashed rounded-lg text-center cursor-pointer transition-colors
            ${isDragActive ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-gray-400'}
            ${isProcessing || isSending ? 'pointer-events-none' : ''}`}
            >
                <input {...getInputProps({ onClick: event => event.stopPropagation() })} />

                {/* Hidden file inputs */}
                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    onClick={event => event.stopPropagation()}
                    onChange={handleFileChange}
                    className="hidden"
                />
                <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onClick={event => event.stopPropagation()}
                    onChange={handleFileChange}
                    className="hidden"
                />

                <div className="space-y-4">
                    {isSending ? (
                        <RocketLaunchAnimation compact stage="build" message="Sto inviando la locandina…" />
                    ) : isProcessing ? (
                        <LoadingAnimation message={processingMessage} phase={processingPhase} actions={scanActions} />
                    ) : (
                        <>
                            <div className="image-upload-symbol" aria-hidden="true">＋</div>
                            <p className="image-upload-title text-lg font-medium">
                                {isDragActive
                                    ? "Rilascia qui la locandina"
                                    : "Aggiungi una locandina"}
                            </p>
                            <p className="image-upload-hint text-sm text-gray-500">
                                Scatta una foto o scegli un’immagine o PDF · {onBackgroundUpload ? 'immagini in automatico: max 4 MB' : 'max 10 MB'}
                            </p>
                            <p className="image-upload-hint text-sm text-gray-500 hidden md:block">
                                Oppure incolla un’immagine con Ctrl/⌘ + V
                            </p>
                        </>
                    )}
                </div>
            </div>

            {/* Mobile Source Picker Modal */}
            {showSourcePicker && (
                <div
                    className="image-source-overlay fixed inset-0 flex items-end justify-center z-50 animate-fade-in"
                    onClick={event => event.stopPropagation()}
                >
                    <div className="image-source-sheet bg-white w-full p-6 animate-slide-up">
                        <div className="w-12 h-1 bg-gray-300 rounded-full mx-auto mb-6"></div>

                        <h3 className="text-xl font-semibold mb-4 text-center">Aggiungi una locandina</h3>

                        <div className="space-y-3">
                            <button
                                onClick={handleCameraClick}
                                className="image-source-option w-full flex items-center gap-4 p-4 transition-colors"
                            >
                                <div className="image-source-icon" aria-hidden="true">＋</div>
                                <div className="text-left flex-1">
                                    <div className="font-semibold text-gray-900">Fotocamera</div>
                                    <div className="text-sm text-gray-600">Scatta una foto alla locandina</div>
                                </div>
                            </button>

                            <button
                                onClick={handleGalleryClick}
                                className="image-source-option w-full flex items-center gap-4 p-4 transition-colors"
                            >
                                <div className="image-source-icon" aria-hidden="true">▧</div>
                                <div className="text-left flex-1">
                                    <div className="font-semibold text-gray-900">Galleria</div>
                                    <div className="text-sm text-gray-600">Scegli dalla galleria</div>
                                </div>
                            </button>

                            <button
                                onClick={handleClipboardClick}
                                className="image-source-option w-full flex items-center gap-4 p-4 transition-colors"
                            >
                                <div className="image-source-icon" aria-hidden="true">⎘</div>
                                <div className="text-left flex-1">
                                    <div className="font-semibold text-gray-900">Appunti</div>
                                    <div className="text-sm text-gray-600">Incolla un’immagine copiata</div>
                                </div>
                            </button>

                            <button
                                onClick={() => setShowSourcePicker(false)}
                                className="w-full p-4 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors font-medium text-gray-700"
                            >
                                Annulla
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}