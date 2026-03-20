import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Container, Row, Col, Card, Form, Button, Breadcrumb, ProgressBar, Modal, Spinner, Badge } from 'react-bootstrap';
import { FaArrowLeft, FaSync, FaUsers, FaCamera, FaTrash, FaCheckCircle, FaImage, FaLock, FaCrown } from 'react-icons/fa';
import toast from 'react-hot-toast';
import { QRCodeCanvas } from 'qrcode.react';

const EventWorkspace = () => {
    const { id } = useParams();

    // Core State
    const [eventName, setEventName] = useState('Loading Project...');
    const [eventCode, setEventCode] = useState('Loading...');
    const [photoCount, setPhotoCount] = useState(0);
    const [storageData, setStorageData] = useState({ usedBytes: 0, limitBytes: 32212254720, percentage: 0 });
    const [guests, setGuests] = useState([]);

    const [aiStartedAt, setAiStartedAt] = useState(null);
    const [timeLeft, setTimeLeft] = useState('');
    const [isLocked, setIsLocked] = useState(false);
    const [isGracePeriod, setIsGracePeriod] = useState(false);
    const [projectType, setProjectType] = useState('ai_match');

    // Gallery & Upload State
    const [photos, setPhotos] = useState([]);
    const [selectedPhotos, setSelectedPhotos] = useState([]);
    const [previewPhoto, setPreviewPhoto] = useState(null);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const observerTarget = React.useRef(null);
    const [isUploading, setIsUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadStats, setUploadStats] = useState({ speed: '0 MB/s', eta: 'Calculating...', percentage: 0 });
    const [isDeleting, setIsDeleting] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [showDisableModal, setShowDisableModal] = useState(false);
    const [isMatching, setIsMatching] = useState(false);
    const [proofingStatus, setProofingStatus] = useState('disabled');
    const [proofingNotes, setProofingNotes] = useState(null);
    const proofingLink = `${window.location.origin}/proof/${id}`;
    const [selectedCount, setSelectedCount] = useState(0); 
    const [isZipping, setIsZipping] = useState(false);

    // --- UPDATED QR & WHATSAPP STATE ---
    const [showQRModal, setShowQRModal] = useState(false);
    const [qrType, setQrType] = useState('web'); // 'web' or 'whatsapp'
    const [studioPhone, setStudioPhone] = useState('919876543210'); // Default placeholder

    // --- DYNAMIC QR LINKS ---
    const smartEventCode = `EV-${eventCode}`;
    const botPhoneNumber = import.meta.env.VITE_BOT_NUMBER || "97300000000";
    const whatsappMessage = encodeURIComponent(`Hi! I'm here for my photos! (Event Code: ${smartEventCode})`);

    // Generates link based on type selected
    const whatsappQrLink = `https://wa.me/${studioPhone}?text=${whatsappMessage}`;
    const webQrLink = `${window.location.origin}/join/${id}`;
    const activeQrLink = qrType === 'whatsapp' ? whatsappQrLink : webQrLink;

    const fetchEventDetails = async () => {
        const token = localStorage.getItem('picfolio_token');
        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            if (response.ok) {
                setEventCode(data.event_code);
                setEventName(data.name || 'Event Workspace');
                setProjectType(data.project_type || 'ai_match');
                setPhotoCount(data.photo_count || 0);
                setAiStartedAt(data.ai_started_at);
                setProofingStatus(data.proofing_status || 'disabled');
                setProofingNotes(data.proofing_notes || null);
                setSelectedCount(data.selected_count || 0);
            }

            const guestRes = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/guests`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (guestRes.ok) setGuests(await guestRes.json());

            const photoRes = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/photos?page=1&limit=50`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (photoRes.ok) {
                const photoData = await photoRes.json();
                setPhotos(photoData.photos);
                setHasMore(photoData.hasMore);
                setPage(1);
            }

            const storageRes = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/storage`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (storageRes.ok) setStorageData(await storageRes.json());

        } catch (error) {
            toast.error("Could not load workspace data.");
        }
    };

    // --- QR DOWNLOAD FUNCTION ---
    const downloadQRCode = () => {
        const canvas = document.getElementById("qr-gen");
        if (!canvas) return;

        const pngUrl = canvas.toDataURL("image/png").replace("image/png", "image/octet-stream");
        let downloadLink = document.createElement("a");
        downloadLink.href = pngUrl;
        downloadLink.download = `${eventName.replace(/\s+/g, '_')}_${qrType.toUpperCase()}_QR.png`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        toast.success(`${qrType === 'web' ? 'Web App' : 'WhatsApp'} QR Downloaded!`);
    };
    const loadMorePhotos = async () => {
        if (!hasMore || isLoadingMore) return;
        setIsLoadingMore(true);
        const nextPage = page + 1;

        try {
            const token = localStorage.getItem('picfolio_token');
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/photos?page=${nextPage}&limit=50`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                const data = await res.json();
                setPhotos(prev => [...prev, ...data.photos]); // Append new photos to existing ones
                setHasMore(data.hasMore);
                setPage(nextPage);
            }
        } catch (error) {
            console.error("Failed to load more photos:", error);
        } finally {
            setIsLoadingMore(false);
        }
    };

    useEffect(() => {
        fetchEventDetails();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);
    useEffect(() => {
        const observer = new IntersectionObserver(
            entries => {
                if (entries[0].isIntersecting) {
                    loadMorePhotos();
                }
            },
            { threshold: 0.1, rootMargin: '200px' } // Triggers slightly before they hit the very bottom
        );

        if (observerTarget.current) {
            observer.observe(observerTarget.current);
        }

        return () => {
            if (observerTarget.current) observer.unobserve(observerTarget.current);
        };
    }, [hasMore, isLoadingMore, page]); // Re-bind when these values change

    useEffect(() => {
        if (!aiStartedAt) {
            setIsGracePeriod(false);
            setIsLocked(false);
            return;
        }

        const calculateTimeLeft = () => {
            const start = new Date(aiStartedAt).getTime();
            const now = Date.now();
            const deadline = start + (24 * 60 * 60 * 1000); // 24 hours later
            const diff = deadline - now;

            if (diff <= 0) {
                setIsLocked(true);
                setIsGracePeriod(false);
                setTimeLeft('0h 0m');
            } else {
                setIsLocked(false);
                setIsGracePeriod(true);
                const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
                const minutes = Math.floor((diff / 1000 / 60) % 60);
                setTimeLeft(`${hours}h ${minutes}m`);
            }
        };

        calculateTimeLeft();
        const timer = setInterval(calculateTimeLeft, 60000); // Update every 1 minute
        return () => clearInterval(timer);
    }, [aiStartedAt]);

    const handleUpload = async (e) => {
        // Convert FileList to a standard Array
        const files = Array.from(e.target.files);
        if (!files.length) return;

        setIsUploading(true);
        setUploadProgress(0);
        setUploadStats({ speed: 'Calculating...', eta: '...', percentage: 0 });

        const token = localStorage.getItem('picfolio_token');
        const totalFiles = files.length;
        const totalSize = files.reduce((acc, file) => acc + file.size, 0);
        
        let totalLoadedBytes = 0;
        const startTime = Date.now();
        let lastLoadedBytes = 0;
        let lastTime = startTime;

        // --- THE FIX: Upload in batches of 5 to bypass Hostinger's 413 Firewall ---
        const CHUNK_SIZE = 5; 
        let hasError = false;

        for (let i = 0; i < totalFiles; i += CHUNK_SIZE) {
            const chunk = files.slice(i, i + CHUNK_SIZE);
            const formData = new FormData();
            chunk.forEach(file => formData.append('photos', file));

            try {
                // Await the completion of each small batch before sending the next one
                await new Promise((resolve, reject) => {
                    const xhr = new XMLHttpRequest();
                    xhr.open('POST', `${import.meta.env.VITE_API_URL}/api/events/${id}/upload`);
                    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

                    let chunkLoaded = 0;

                    xhr.upload.onprogress = (event) => {
                        if (event.lengthComputable) {
                            // Calculate incremental progress for this specific chunk
                            const bytesDiff = event.loaded - chunkLoaded;
                            chunkLoaded = event.loaded;
                            totalLoadedBytes += bytesDiff;

                            const currentTime = Date.now();
                            const timeDiff = (currentTime - lastTime) / 1000;

                            // Update UI every 0.5 seconds to prevent browser lagging
                            if (timeDiff > 0.5 || totalLoadedBytes === totalSize) {
                                const percentComplete = Math.round((totalLoadedBytes / totalSize) * 100);
                                
                                const speedBps = (totalLoadedBytes - lastLoadedBytes) / timeDiff;
                                const speedMbps = (speedBps / (1024 * 1024)).toFixed(2);
                                
                                const remainingBytes = totalSize - totalLoadedBytes;
                                const etaSeconds = speedBps > 0 ? Math.round(remainingBytes / speedBps) : 0;
                                
                                let etaText = 'Almost done...';
                                if (etaSeconds > 60) {
                                    etaText = `${Math.floor(etaSeconds / 60)}m ${etaSeconds % 60}s remaining`;
                                } else if (etaSeconds > 0) {
                                    etaText = `${etaSeconds}s remaining`;
                                }

                                if (percentComplete === 100) {
                                    setUploadStats({ speed: 'Optimizing...', eta: 'Processing on server', percentage: 100 });
                                } else {
                                    setUploadStats({ speed: `${speedMbps} MB/s`, eta: etaText, percentage: percentComplete });
                                }
                                
                                setUploadProgress(percentComplete);
                                lastLoadedBytes = totalLoadedBytes;
                                lastTime = currentTime;
                            }
                        }
                    };

                    xhr.onload = () => {
                        if (xhr.status >= 200 && xhr.status < 300) {
                            resolve();
                        } else {
                            reject(new Error(xhr.responseText));
                        }
                    };
                    
                    xhr.onerror = () => reject(new Error('Network error during upload'));
                    xhr.send(formData);
                });
            } catch (error) {
                console.error("Chunk upload failed", error);
                hasError = true;
                toast.error(`Upload interrupted. Some photos may not have uploaded.`);
                break; // Stop uploading further chunks if the network completely dies
            }
        }

        if (!hasError) {
            toast.success(`Successfully transferred ${totalFiles} photos!`, { duration: 5000 });
        }

        setIsUploading(false);
        setUploadProgress(0);
        e.target.value = null; // Reset input so they can upload the exact same folder again if needed
        
        fetchEventDetails();
        setTimeout(() => fetchEventDetails(), 5000); // Secret delay to let thumbnails finish processing
    };

    const handleRunMatchmaker = async () => {
        setIsMatching(true);
        const matchToast = toast.loading('Initializing AI Matchmaker...');
        const token = localStorage.getItem('picfolio_token');

        try {
            const response = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/match`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);

            toast.success(`Scanning photos in the background! You can safely close this page.`, {
                id: matchToast, duration: 5000
            });
        } catch (error) {
            toast.error(error.message || 'Error running AI', { id: matchToast });
        } finally {
            setIsMatching(false);
        }
    };

    const togglePhotoSelection = (photoId) => {
        setSelectedPhotos(prev =>
            prev.includes(photoId) ? prev.filter(id => id !== photoId) : [...prev, photoId]
        );
    };

    const selectAllPhotos = () => {
        if (selectedPhotos.length === photos.length) {
            setSelectedPhotos([]);
        } else {
            setSelectedPhotos(photos.map(p => p.id));
        }
    };

    const handleDeleteSelected = async () => {

        setShowDeleteModal(false);

        setIsDeleting(true);
        const deleteToast = toast.loading('Deleting photos from server...');
        const token = localStorage.getItem('picfolio_token');

        try {
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/photos/delete`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ photoIds: selectedPhotos })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.error);

            toast.success(data.message, { id: deleteToast });
            setSelectedPhotos([]); // Clear selection
            fetchEventDetails(); // Refresh gallery
        } catch (err) {
            toast.error(err.message || 'Failed to delete photos', { id: deleteToast });
        } finally {
            setIsDeleting(false);
        }
    };
    const formatBytes = (bytes) => {
        if (bytes === 0) return '0 MB';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    // --- PROOFING MANAGEMENT FUNCTIONS ---
    const handleEnableProofing = async () => {
        const toastId = toast.loading('Enabling Client Proofing...');
        try {
            const token = localStorage.getItem('picfolio_token');
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/proofing/enable`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                toast.success('Proofing Enabled! Link is ready to share.', { id: toastId });
                fetchEventDetails();
            }
        } catch (err) { toast.error('Error enabling proofing', { id: toastId }); }
    };

    const handleDenyUnlock = async () => {
        try {
            const token = localStorage.getItem('picfolio_token');
            await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/proofing/deny`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            toast.success('Request denied.');
            fetchEventDetails();
        } catch (err) { toast.error('Error denying request'); }
    };
    const handleDisableProofing = async () => {
        setShowDisableModal(false); // Close the beautiful modal first
        const toastId = toast.loading('Disabling Client Proofing...');
        try {
            const token = localStorage.getItem('picfolio_token');
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/proofing/disable`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                toast.success('Proofing Access Revoked.', { id: toastId });
                fetchEventDetails();
            }
        } catch (err) { 
            toast.error('Error disabling proofing', { id: toastId }); 
        }
    };

    const handleCopyLightroomFiles = async () => {
        const toastId = toast.loading('Generating Lightroom string...');
        try {
            const token = localStorage.getItem('picfolio_token');
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/export-selections`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json();
            
            if (data.count === 0) {
                return toast.error('No photos selected yet.', { id: toastId });
            }

            // Copy to computer's clipboard
            await navigator.clipboard.writeText(data.filenames);
            toast.success(`Copied ${data.count} filenames to clipboard! Ready to paste in Lightroom.`, { id: toastId, duration: 5000 });
        } catch (err) { 
            toast.error('Failed to copy filenames', { id: toastId }); 
        }
    };
    // --- ZIP DOWNLOAD FUNCTION ---
    const handleDownloadZIP = async () => {
        const toastId = toast.loading('Compressing photos into a ZIP archive... This may take a minute.');
        setIsZipping(true);
        try {
            const token = localStorage.getItem('picfolio_token');
            const res = await fetch(`${import.meta.env.VITE_API_URL}/api/events/${id}/download-zip`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            
            if (!res.ok) throw new Error('Failed to generate ZIP');

            // Download the file via the browser
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${eventName.replace(/\s+/g, '_')}_Selections.zip`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);
            
            toast.success('ZIP download complete!', { id: toastId });
        } catch (err) {
            toast.error('Error generating ZIP file', { id: toastId });
        } finally {
            setIsZipping(false);
        }
    };
// If it's a proofing gallery and their limit is 0 Bytes, their subscription is dead!
    const isSubscriptionLocked = projectType === 'proofing' && storageData.limitBytes === 0;
    return (
        <Container className="py-4 font-sans">
            {/* --- BREADCRUMBS --- */}
            <Breadcrumb className="mb-4">
                <Breadcrumb.Item linkAs={Link} linkProps={{ to: "/" }} className="text-muted text-decoration-none">
                    <FaArrowLeft className="me-2" /> Dashboard
                </Breadcrumb.Item>
                <Breadcrumb.Item active className="fw-semibold text-dark">{eventName}</Breadcrumb.Item>
            </Breadcrumb>

            {/* --- SMART HEADER --- */}
            <Row className="mb-3 align-items-end">
                <Col md={8}>
                    <div className="d-flex align-items-center gap-3 mb-1">
                        <h2 className="fw-bold tracking-tight text-dark mb-0">{eventName}</h2>
                        <Badge bg={projectType === 'ai_match' ? 'primary' : 'success'} className="rounded-pill px-3 py-2">
                            {projectType === 'ai_match' ? '⚡ AI Match Event' : '📸 Proofing Gallery'}
                        </Badge>
                    </div>
                    <p className="text-muted mb-0" style={{ fontSize: '0.95rem' }}>
                        {projectType === 'ai_match' 
                            ? 'Upload high-res photos, manage your gallery, and run the AI Matchmaker.' 
                            : 'Upload your curated collection and allow your client to select their final photos.'}
                    </p>
                </Col>
                
                {/* Only show Print QR for AI Events */}
                {projectType === 'ai_match' && (
                    <Col md={4} className="text-md-end mt-3 mt-md-0">
                        <Button variant="dark" className="rounded-pill fw-bold shadow-sm px-4" onClick={() => setShowQRModal(true)}>
                            🖨️ Print Guest QR
                        </Button>
                    </Col>
                )}
            </Row>

            <Row className="g-3 mb-4">
                {/* --- LEFT COLUMN: UPLOAD --- */}
                <Col lg={8} className="d-flex flex-column gap-3">
                    
                    {/* SLEEK UPLOAD ZONE (Remains exactly the same) */}
                    <Card className="border-0 shadow-sm rounded-4 bg-white overflow-hidden">
                        <Form.Group className="position-relative m-0 p-3">
                            <input type="file" multiple accept="image/jpeg, image/png, image/webp" className="position-absolute top-0 start-0 w-100 h-100 opacity-0" style={{ cursor: (isLocked || isSubscriptionLocked) ? 'not-allowed' : 'pointer', zIndex: 10 }} onChange={handleUpload} disabled={isUploading || isLocked || isSubscriptionLocked} />
                            
                            {/* --- NEW: SUBSCRIPTION LOCKED STATE --- */}
                            {isSubscriptionLocked ? (
                                <div className="d-flex align-items-center gap-3 p-4 rounded-3 bg-danger bg-opacity-10 border border-danger border-opacity-50" style={{ borderStyle: 'dashed', borderWidth: '2px' }}>
                                    <div className="bg-danger text-white p-3 rounded-circle shadow-sm"><FaLock size={24} /></div>
                                    <div className="position-relative" style={{ zIndex: 20 }}>
                                        <h6 className="fw-bold text-danger mb-1">Subscription Inactive</h6>
                                        <p className="text-danger small mb-2 opacity-75">You need a Studio Pro or Agency VIP plan to upload to Client Galleries.</p>
                                        <Button as={Link} to="/wallet" variant="danger" size="sm" className="rounded-pill fw-bold shadow-sm px-4">Upgrade Now</Button>
                                    </div>
                                </div>
                            ) : isLocked ? (
                                <div className="d-flex align-items-center gap-3 p-3 rounded-3 bg-light border" style={{ borderStyle: 'dashed' }}>
                                    <div className="bg-secondary bg-opacity-10 p-2 rounded-circle"><FaLock size={20} className="text-secondary" /></div>
                                    <div>
                                        <h6 className="fw-bold text-dark mb-0">Collection Secured</h6>
                                        <p className="text-muted small mb-0">Optimization complete. Create a new Event Workspace to upload more photos.</p>
                                    </div>
                                </div>
                            ) : isGracePeriod ? (
                                <div className={`d-flex align-items-center gap-3 p-3 rounded-3 transition-all ${isUploading ? 'bg-light border-warning' : 'bg-warning bg-opacity-10 border-warning'}`} style={{ borderStyle: 'dashed', borderWidth: '2px' }}>
                                    <div className="fs-3">⚡</div>
                                    <div className="flex-grow-1">
                                        <div className="d-flex justify-content-between align-items-center mb-1">
                                            <h6 className="fw-bold text-dark mb-0">AI Delivery Engine Active</h6>
                                            <span className="badge bg-danger rounded-pill">Locks in {timeLeft}</span>
                                        </div>
                                        {!isUploading && <p className="text-dark small mb-0">Guests are receiving matches. Upload missing edits now.</p>}
                                        {isUploading && (
                                            <div className="mt-2">
                                                <ProgressBar animated striped={uploadProgress === 100} variant={uploadProgress === 100 ? "success" : "warning"} now={uploadProgress} className="rounded-pill mb-1" style={{ height: '6px' }} />
                                                <div className="d-flex justify-content-between text-dark fw-bold" style={{ fontSize: '0.7rem' }}><span>{uploadStats.speed}</span><span>{uploadStats.eta}</span></div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <div className={`d-flex align-items-center gap-3 p-3 rounded-3 transition-all ${isUploading ? 'bg-primary bg-opacity-10 border-primary' : 'bg-light border-secondary hover-bg-light'}`} style={{ borderStyle: 'dashed', borderWidth: '2px' }}>
                                    {!isUploading && <div className="bg-white p-3 rounded-circle shadow-sm border d-flex align-items-center justify-content-center"><FaCamera size={22} className="text-primary" /></div>}
                                    <div className="flex-grow-1">
                                        <h6 className="fw-bold text-dark mb-1" style={{ fontSize: '1.05rem' }}>{isUploading ? 'Transferring files to secure cloud...' : 'Drag & drop photos here'}</h6>
                                        {!isUploading ? (
                                            <p className="text-muted mb-0" style={{ fontSize: '0.85rem' }}>or click to browse your computer. (Max 30GB)</p>
                                        ) : (
                                            <div className="mt-2">
                                                <div className="d-flex justify-content-between text-muted mb-1 fw-bold" style={{ fontSize: '0.75rem' }}><span>{uploadProgress === 100 ? 'Processing...' : `${uploadStats.percentage}%`}</span><span className="text-primary">{uploadStats.speed}</span></div>
                                                <ProgressBar animated striped={uploadProgress === 100} variant={uploadProgress === 100 ? "success" : "primary"} now={uploadProgress} className="rounded-pill mb-1" style={{ height: '6px' }} />
                                                <div className="text-end text-muted fw-semibold" style={{ fontSize: '0.7rem' }}>{uploadProgress === 100 ? <span className="text-success">Generating thumbnails...</span> : `⏱️ ${uploadStats.eta}`}</div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </Form.Group>
                    </Card>

                    {/* Only show AI Matchmaker button for AI Events */}
                    {projectType === 'ai_match' && (
                        <Button variant="primary" size="lg" className="w-100 py-3 fw-bold shadow-sm rounded-4 d-flex align-items-center justify-content-center gap-2 border-0" style={{ background: 'linear-gradient(135deg, #0d6efd 0%, #0a58ca 100%)' }} onClick={handleRunMatchmaker} disabled={isMatching || photoCount === 0}>
                            <FaSync className={isMatching ? 'fa-spin' : ''} />
                            {isMatching ? 'Processing AI Matches...' : 'Run AI Matchmaker'}
                        </Button>
                    )}
                </Col>

                {/* --- RIGHT COLUMN: DYNAMIC CARDS --- */}
                <Col lg={4} className="d-flex flex-column gap-3">
                    
                    {/* COMPACT STATS */}
                    <Card className="border-0 shadow-sm p-3 rounded-4 bg-white">
                        <Row className="g-2 text-center mb-3">
                            <Col xs={projectType === 'ai_match' ? 6 : 12}>
                                <div className="p-2 rounded-3 bg-light border border-light">
                                    <FaImage size={18} className="text-primary mb-1" />
                                    <h5 className="fw-bold mb-0 text-dark lh-1">{photoCount}</h5>
                                    <small className="text-muted fw-bold" style={{ fontSize: '0.65rem', letterSpacing: '0.5px' }}>TOTAL PHOTOS</small>
                                </div>
                            </Col>
                            {/* Only show Guests Found for AI Events */}
                            {projectType === 'ai_match' && (
                                <Col xs={6}>
                                    <div className="p-2 rounded-3 bg-light border border-light">
                                        <FaUsers size={18} className="text-success mb-1" />
                                        <h5 className="fw-bold mb-0 text-dark lh-1">{guests.length}</h5>
                                        <small className="text-muted fw-bold" style={{ fontSize: '0.65rem', letterSpacing: '0.5px' }}>GUESTS FOUND</small>
                                    </div>
                                </Col>
                            )}
                        </Row>
                        <div>
                            <div className="d-flex justify-content-between align-items-end mb-1">
                                <span className="small fw-bold text-dark" style={{ fontSize: '0.75rem' }}>{projectType === 'proofing' ? 'Global Proofing Storage' : 'Event Storage Used'}</span>
                                <span className="text-muted fw-semibold" style={{ fontSize: '0.7rem' }}>
                                    {formatBytes(storageData.usedBytes)} / {formatBytes(storageData.limitBytes)}
                                </span>
                            </div>
                            <ProgressBar animated={isUploading} variant={storageData.percentage > 90 ? 'danger' : (storageData.percentage > 75 ? 'warning' : 'success')} now={storageData.percentage} className="rounded-pill" style={{ height: '6px' }} />
                        </div>
                    </Card>

                    {/* CONDITIONAL ACTION CARD */}
                    {/* CONDITIONAL ACTION CARD */}
                    {projectType === 'proofing' ? (
                        <Card className="border-0 shadow-sm p-4 rounded-4 bg-white flex-grow-1">
                            <h6 className="fw-bold text-dark mb-3">Client Proofing</h6>
                            
                            {/* --- NEW: SUBSCRIPTION LOCKED STATE --- */}
                            {isSubscriptionLocked ? (
                                <div className="text-center py-3 position-relative" style={{ zIndex: 20 }}>
                                    <div className="d-inline-flex p-3 bg-light rounded-circle mb-3 border">
                                        <FaCrown size={28} className="text-muted opacity-50" />
                                    </div>
                                    <h6 className="fw-bold text-dark">Gallery Locked</h6>
                                    <p className="text-muted small mb-4 px-2">Your subscription has expired. Client selection links and downloads are currently disabled.</p>
                                    <Button as={Link} to="/wallet" variant="dark" className="w-100 rounded-pill fw-bold shadow-sm">
                                        View Subscription Plans
                                    </Button>
                                </div>
                            ) : proofingStatus === 'disabled' ? (
                                <div className="text-center">
                                    <p className="text-muted small mb-3">Allow the client to privately select photos for final delivery or albums.</p>
                                    <Button variant="outline-success" className="w-100 rounded-pill fw-bold small" onClick={handleEnableProofing}>
                                        Enable Proofing Gallery
                                    </Button>
                                </div>
                            ) : (
                                <div>
                                    <div className="mb-3 d-flex justify-content-between align-items-center">
                                        <span className="small fw-bold text-muted">Status:</span>
                                        {proofingStatus === 'open' && <span className="badge bg-primary rounded-pill">Client Selecting</span>}
                                        {proofingStatus === 'submitted' && <span className="badge bg-success rounded-pill">Selection Complete ✅</span>}
                                        {proofingStatus === 'unlock_requested' && <span className="badge bg-warning text-dark rounded-pill">Unlock Requested ⚠️</span>}
                                    </div>
                                    {/* ... The rest of your existing Proofing Card logic remains untouched ... */}
                                    {proofingStatus === 'unlock_requested' && (
                                        <div className="bg-warning bg-opacity-10 border border-warning rounded-3 p-3 mb-3">
                                            <p className="small fw-bold text-dark mb-1">Reason for unlock:</p>
                                            <p className="small text-muted mb-2 fst-italic">"{proofingNotes}"</p>
                                            <div className="d-flex gap-2">
                                                <Button variant="success" size="sm" className="flex-fill rounded-pill fw-bold" onClick={handleEnableProofing}>Approve</Button>
                                                <Button variant="outline-danger" size="sm" className="flex-fill rounded-pill fw-bold" onClick={handleDenyUnlock}>Deny</Button>
                                            </div>
                                        </div>
                                    )}
                                    <div className="mb-3">
                                        <span className="small fw-bold text-muted">Private Client Link:</span>
                                        <div className="d-flex mt-1">
                                            <Form.Control type="text" value={proofingLink} readOnly size="sm" className="bg-light text-muted" style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0 }} />
                                            <Button variant="dark" size="sm" style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }} onClick={() => { navigator.clipboard.writeText(proofingLink); toast.success('Link Copied!'); }}>Copy</Button>
                                        </div>
                                    </div>
                                    <div className="d-flex flex-column gap-2 mt-4">
                                        <Button variant={selectedCount > 0 ? "success" : "light"} className={`w-100 rounded-pill fw-bold border shadow-sm ${selectedCount === 0 && 'text-muted'}`} onClick={handleDownloadZIP} disabled={selectedCount === 0 || isZipping}>
                                            {isZipping ? <Spinner size="sm" className="me-2" /> : '⬇️ Download ZIP Archive'} {isZipping && 'Zipping...'}
                                        </Button>
                                        <Button variant="outline-secondary" className="w-100 rounded-pill fw-bold" style={{ fontSize: '0.85rem' }} onClick={handleCopyLightroomFiles} disabled={selectedCount === 0}>
                                            Copy Lightroom Text
                                        </Button>
                                    </div>
                                    <hr className="my-3 text-muted opacity-25" />
                                    <div className="text-center">
                                        <Button variant="link" className="text-danger small text-decoration-none fw-bold p-0" style={{ fontSize: '0.8rem' }} onClick={() => setShowDisableModal(true)}>
                                            Disable Proofing & Revoke Client Access
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </Card>
                    ) : (
                        /* --- AI HELP CARD (Only shows if it's an AI event) --- */
                        <Card className="border-0 shadow-sm p-4 rounded-4 bg-primary bg-opacity-10 flex-grow-1 border border-primary border-opacity-25">
                            <h6 className="fw-bold text-primary mb-2">⚡ AI Matchmaking Mode</h6>
                            <p className="small text-muted mb-0">
                                This workspace is optimized for facial recognition. Upload your live event photos and click the big blue button to instantly dispatch matches to your guests' WhatsApps!
                            </p>
                        </Card>
                    )}
                </Col>
            </Row>


            {/* --- GALLERY SECTION HEADER --- */}
            <div className="mt-5 mb-4 d-flex justify-content-between align-items-center flex-wrap gap-3">
                <div className="d-flex align-items-center gap-3">
                    <h4 className="fw-bold m-0 text-dark">Event Gallery</h4>
                    {/* REFRESH BUTTON */}
                    <Button
                        variant="light"
                        size="sm"
                        className="rounded-circle border shadow-sm d-flex align-items-center justify-content-center"
                        style={{ width: '32px', height: '32px' }}
                        onClick={() => {
                            toast.promise(fetchEventDetails(), {
                                loading: 'Refreshing gallery...',
                                success: 'Gallery updated!',
                                error: 'Failed to refresh.',
                            });
                        }}
                        disabled={isUploading}
                    >
                        <FaSync className={isLoadingMore ? 'fa-spin' : ''} size={14} />
                    </Button>
                </div>

                {photos.length > 0 && (
                    <div className="d-flex gap-2 align-items-center">
                        <span className="text-muted small me-2 d-none d-sm-inline">
                            {selectedPhotos.length > 0 ? `${selectedPhotos.length} selected` : 'Click photos to select'}
                        </span>
                        <Button variant="light" size="sm" className="fw-bold rounded-pill border shadow-sm px-3" onClick={selectAllPhotos}>
                            {selectedPhotos.length === photos.length ? 'Deselect All' : 'Select All'}
                        </Button>
                        {selectedPhotos.length > 0 && (
                            <Button variant="danger" size="sm" className="fw-bold rounded-pill shadow-sm px-3 d-flex align-items-center gap-2" onClick={() => setShowDeleteModal(true)} disabled={isDeleting}>
                                <FaTrash /> Delete
                            </Button>
                        )}
                    </div>
                )}
            </div>

          {photos.length === 0 ? (
                <Card className="border-0 shadow-sm rounded-4 text-center py-5 bg-white mb-5">
                    <Card.Body className="py-5 text-muted">
                        <FaImage size={48} className="mb-3 opacity-50" />
                        <h5 className="fw-bold text-dark">No photos uploaded yet</h5>
                        <p className="mb-0 mx-auto" style={{ maxWidth: '400px' }}>Upload your event photos using the drag-and-drop zone above to start building the gallery.</p>
                    </Card.Body>
                </Card>
            ) : (
                <Row xs={2} sm={3} md={4} lg={5} xl={6} className="g-3 mb-5">
                    {photos.map(photo => {
                        // Photographer's local selection
                        const isSelected = selectedPhotos.includes(photo.id);
                        
                        // Client's proofing selection
                        const isClientSelected = photo.is_proof_selected; 

                        return (
                            <Col key={photo.id}>
                                <div
                                    // ADDED: Green border if the client selected it, otherwise primary blue if you selected it
                                    className={`position-relative rounded-4 overflow-hidden border transition-all ${isSelected ? 'border-primary border-3' : isClientSelected ? 'border-success border-3 shadow' : 'border-transparent shadow-sm'}`}
                                    style={{ aspectRatio: '1/1' }}
                                >
                                    {/* 1. Clicking the Image opens the Preview */}
                                    <img
                                        src={photo.web_url || photo.drive_url}
                                        alt="Event"
                                        className="w-100 h-100 object-fit-cover hover-zoom"
                                        style={{ 
                                            cursor: 'zoom-in',
                                            opacity: isClientSelected ? 0.9 : 1 // Slightly dim so the badge pops
                                        }}
                                        onClick={() => setPreviewPhoto(photo)}
                                        loading="lazy"
                                    />

                                    {/* Selection Overlay */}
                                    <div className={`position-absolute top-0 start-0 w-100 h-100 transition-all ${isSelected ? 'bg-primary bg-opacity-25' : 'bg-dark bg-opacity-10 opacity-0 hover-overlay'}`} style={{ pointerEvents: 'none' }} />

                                    {/* --- NEW: CLIENT SELECTED BADGE (TOP LEFT) --- */}
                                    {isClientSelected && (
                                        <div 
                                            className="position-absolute top-0 start-0 m-2 bg-success text-white rounded-pill px-2 py-1 shadow d-flex align-items-center gap-1"
                                            style={{ zIndex: 10, fontSize: '0.65rem', fontWeight: 'bold', letterSpacing: '0.5px' }}
                                        >
                                            <FaCheckCircle size={10} />
                                            
                                        </div>
                                    )}

                                    {/* 2. Photographer Checkmark (TOP RIGHT) */}
                                    <div
                                        className={`position-absolute top-0 end-0 m-2 rounded-circle d-flex align-items-center justify-content-center shadow-sm transition-all ${isSelected ? 'bg-primary text-white scale-100' : 'bg-white text-muted border scale-75 opacity-75'}`}
                                        style={{ width: '28px', height: '28px', cursor: 'pointer', zIndex: 5 }}
                                        onClick={(e) => {
                                            e.stopPropagation(); 
                                            togglePhotoSelection(photo.id);
                                        }}
                                    >
                                        <FaCheckCircle size={16} />
                                    </div>
                                </div>
                            </Col>
                        );
                    })}
                </Row>
            )}

            {/* --- INFINITE SCROLL TRIGGER --- */}
            {photos.length > 0 && hasMore && (
                <div ref={observerTarget} className="text-center py-4">
                    {isLoadingMore && <div className="spinner-border text-primary" role="status"><span className="visually-hidden">Loading...</span></div>}
                </div>
            )}

            {/* --- END OF GALLERY MESSAGE --- */}
            {photos.length > 0 && !hasMore && (
                <div className="text-center py-4 text-muted small fw-semibold">
                    All {photoCount} photos loaded.
                </div>
            )}
            {/* --- FULLSCREEN IMAGE PREVIEW MODAL --- */}
            <Modal show={!!previewPhoto} onHide={() => setPreviewPhoto(null)} centered size="xl" contentClassName="bg-transparent border-0 shadow-none">
                <Modal.Header closeButton variant="white" className="border-0 position-absolute top-0 end-0 z-3 p-3">
                </Modal.Header>
                <Modal.Body className="text-center p-0 d-flex align-items-center justify-content-center" style={{ minHeight: '50vh' }} onClick={() => setPreviewPhoto(null)}>
                    {previewPhoto && (
                        <img
                            src={previewPhoto.drive_url}
                            alt="Preview fullscreen"
                            className="img-fluid rounded-4 shadow-lg"
                            style={{ maxHeight: '90vh', objectFit: 'contain', cursor: 'zoom-out' }}
                            onClick={(e) => e.stopPropagation()} // Prevents closing when clicking the image itself
                        />
                    )}
                </Modal.Body>
            </Modal>

            {/* --- UPDATED DUAL QR CODE MODAL --- */}
            <Modal show={showQRModal} onHide={() => setShowQRModal(false)} centered size="md">
                <Modal.Header closeButton className="border-0 pb-0">
                    <Modal.Title className="fw-bold">Table QR Generator</Modal.Title>
                </Modal.Header>
                <Modal.Body className="text-center pt-2">
                    <p className="small text-muted mb-4">Choose how guests will register to receive their AI photos.</p>

                    {/* QR Type Toggle */}
                    <div className="d-flex justify-content-center gap-2 mb-4 bg-light p-2 rounded-pill border">
                        <Button
                            variant={qrType === 'web' ? 'dark' : 'transparent'}
                            className={`rounded-pill flex-fill fw-semibold ${qrType !== 'web' && 'text-muted'}`}
                            onClick={() => setQrType('web')}
                        >
                            Web App (Direct)
                        </Button>
                        <Button
                            variant={qrType === 'whatsapp' ? 'dark' : 'transparent'}
                            className={`rounded-pill flex-fill fw-semibold ${qrType !== 'whatsapp' && 'text-muted'}`}
                            onClick={() => setQrType('whatsapp')}
                        >
                            WhatsApp Bot
                        </Button>
                    </div>

                    {/* Conditional Input Fields */}
                    {qrType === 'whatsapp' && (
                        <Form.Group className="mb-4 text-start px-3">
                            <Form.Label className="small fw-bold text-dark">WhatsApp Business Number</Form.Label>
                            <Form.Control
                                type="text"
                                className="bg-light border-0"
                                value={studioPhone}
                                onChange={(e) => setStudioPhone(e.target.value)}
                                placeholder="e.g. 919876543210"
                            />
                            <Form.Text className="text-muted" style={{ fontSize: '11px' }}>
                                Include country code. QR updates live as you type.
                            </Form.Text>
                        </Form.Group>
                    )}

                    {qrType === 'web' && (
                        <div className="mb-4 text-start px-3">
                            <Form.Label className="small fw-bold text-dark">Web Registration Link</Form.Label>
                            <Form.Control
                                type="text"
                                readOnly
                                value={webQrLink}
                                className="bg-light text-muted border-0"
                            />
                        </div>
                    )}

                    {/* The QR Canvas */}
                    <div className="bg-white p-4 rounded-4 d-inline-block mb-4 shadow-sm border">
                        <QRCodeCanvas
                            id="qr-gen"
                            value={activeQrLink}
                            size={200}
                            level={"H"}
                            includeMargin={true}
                        />
                    </div>

                    <Button
                        variant="primary"
                        className="w-100 py-3 fw-bold rounded-pill shadow-sm"
                        onClick={downloadQRCode}
                    >
                        Download {qrType === 'web' ? 'Web App' : 'WhatsApp'} QR (PNG)
                    </Button>
                </Modal.Body>
            </Modal>
            {/* --- DISABLE PROOFING CONFIRMATION MODAL --- */}
            <Modal show={showDisableModal} onHide={() => setShowDisableModal(false)} centered size="sm">
                <Modal.Body className="text-center p-4">
                    <div className="mb-3">
                        <div className="d-inline-flex p-3 bg-danger bg-opacity-10 rounded-circle text-danger">
                            <FaLock size={24} />
                        </div>
                    </div>
                    <h5 className="fw-bold text-dark mb-2">Disable Proofing?</h5>
                    <p className="text-muted small mb-4">
                        Are you sure you want to revoke client access? The private link will instantly stop working and the client will be locked out.
                    </p>
                    <div className="d-flex gap-2 w-100">
                        <Button variant="light" className="w-50 fw-bold rounded-pill border shadow-sm" onClick={() => setShowDisableModal(false)}>
                            Cancel
                        </Button>
                        <Button variant="danger" className="w-50 fw-bold rounded-pill shadow-sm" onClick={handleDisableProofing}>
                            Yes, Disable
                        </Button>
                    </div>
                </Modal.Body>
            </Modal>
            {/* --- DELETE CONFIRMATION MODAL --- */}
            <Modal show={showDeleteModal} onHide={() => setShowDeleteModal(false)} centered size="sm">
                <Modal.Body className="text-center p-4">
                    <div className="mb-3">
                        <div className="d-inline-flex p-3 bg-danger bg-opacity-10 rounded-circle text-danger">
                            <FaTrash size={24} />
                        </div>
                    </div>
                    <h5 className="fw-bold text-dark mb-2">Delete Photos?</h5>
                    <p className="text-muted small mb-4">
                        Are you sure you want to permanently delete <strong>{selectedPhotos.length}</strong> selected photos? This action cannot be undone and they will be removed from the server.
                    </p>
                    <div className="d-flex gap-2 w-100">
                        <Button variant="light" className="w-50 fw-bold rounded-pill border" onClick={() => setShowDeleteModal(false)}>
                            Cancel
                        </Button>
                        <Button variant="danger" className="w-50 fw-bold rounded-pill shadow-sm" onClick={handleDeleteSelected}>
                            Yes, Delete
                        </Button>
                    </div>
                </Modal.Body>
            </Modal>

            {/* --- CUSTOM CSS FOR HOVER EFFECTS --- */}
            <style dangerouslySetInnerHTML={{
                __html: `
                .transition-all { transition: all 0.2s ease-in-out; }
                .hover-zoom { transition: transform 0.3s ease; }
                .position-relative:hover .hover-zoom { transform: scale(1.05); }
                .hover-overlay:hover { opacity: 1 !important; }
                .scale-100 { transform: scale(1); }
                .scale-75 { transform: scale(0.85); }
                .border-transparent { border-color: transparent; }
            `}} />
        </Container>
    );
};

export default EventWorkspace;