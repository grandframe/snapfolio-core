import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Container, Card, Button, Spinner } from 'react-bootstrap';
import { FaDownload, FaCameraRetro, FaTimes } from 'react-icons/fa';

const GuestGallery = () => {
    const { eventId, phone } = useParams();

    const [galleryData, setGalleryData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    
    // State for the Fullscreen Lightbox
    const [selectedImage, setSelectedImage] = useState(null);

    useEffect(() => {
        const fetchGallery = async () => {
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/api/gallery/${eventId}/${phone}`);
                const data = await response.json();

                if (!response.ok) throw new Error(data.error || 'Failed to load photos.');

                setGalleryData(data);
            } catch (err) {
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        fetchGallery();
    }, [eventId, phone]);

    // Handle closing the lightbox with the Escape key
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setSelectedImage(null);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // --- BULLETPROOF Google Drive Link Translator ---
    // --- THE NEW STANDARD: Google's LH3 Network ---
    const getDirectImageUrl = (driveUrl) => {
        if (!driveUrl) return '';
        const match = driveUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || driveUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const fileId = match ? match[1] : null;
        
        // This is Google's newest, fastest image delivery network
        return fileId ? `https://lh3.googleusercontent.com/d/${fileId}` : driveUrl;
    };

    if (loading) {
        return (
            <Container className="vh-100 d-flex flex-column align-items-center justify-content-center bg-light">
                <Spinner animation="grow" variant="dark" className="mb-3" />
                <h5 className="fw-bold text-muted tracking-wider text-uppercase" style={{ fontSize: '0.9rem'}}>Curating your AI moments...</h5>
            </Container>
        );
    }

    if (error || !galleryData) {
        return (
            <Container className="vh-100 d-flex flex-column align-items-center justify-content-center bg-light text-center px-4">
                <h3 className="fw-bold text-dark mb-2">Oops!</h3>
                <p className="text-muted">{error || "Could not find your gallery."}</p>
            </Container>
        );
    }

    return (
        <div className="bg-light min-vh-100 pb-5 font-sans">
            {/* --- PREMIUM HERO HEADER --- */}
            <div 
                className="text-white py-5 px-3 text-center mb-5 position-relative"
                style={{ 
                    background: `linear-gradient(145deg, #0f172a 0%, #1e293b 100%)`,
                    borderBottom: `4px solid ${galleryData.brandColor || '#3b82f6'}`
                }}
            >
                <Container className="py-2 position-relative" style={{ zIndex: 2 }}>
                    <div 
                        className="d-inline-flex justify-content-center align-items-center rounded-circle mb-3 shadow-lg"
                        style={{ width: '60px', height: '60px', backgroundColor: galleryData.brandColor || '#3b82f6' }}
                    >
                        <FaCameraRetro size={25} className="text-white" />
                    </div>
                    <h3 className="fw-bold mb-1 tracking-tight" style={{ letterSpacing: '-0.5px' }}>
                        {galleryData.eventName}
                    </h3>
                    <p className="mb-0 small text-white-50 font-serif fst-italic">
                        Captured by <span className="text-white fw-semibold">{galleryData.watermarkText || galleryData.studioName}</span>
                    </p>
                </Container>
            </div>
            
            <Container className="px-md-5">
                <div className="d-flex justify-content-between align-items-end mb-4 px-2 pb-2 border-bottom">
                    <div>
                        <h2 className="fw-bold mb-0 text-capitalize text-dark">
                            {galleryData.guestName && galleryData.guestName !== 'Guest'
                                ? `${galleryData.guestName}'s Matches`
                                : 'Your Matches'}
                        </h2>
                    </div>
                    <span className="badge rounded-pill px-3 py-2 fs-6 shadow-sm" style={{ backgroundColor: galleryData.brandColor || '#0f172a', color: '#fff' }}>
                        {galleryData.photos.length} Photos
                    </span>
                </div>

                {/* --- Elegant Empty State if AI is still processing --- */}
                {galleryData.photos.length === 0 ? (
                    <Card className="border-0 shadow-sm rounded-4 text-center py-5 mt-4 bg-white">
                        <Card.Body className="py-5">
                            <h5 className="text-dark fw-bold mb-2">Scanning the crowd...</h5>
                            <p className="text-muted small mx-auto" style={{ maxWidth: '300px' }}>
                                We haven't found your photos just yet. Check back in a few minutes as the AI finishes processing!
                            </p>
                        </Card.Body>
                    </Card>
                ) : (
                    /* --- TRUE MASONRY GRID --- */
                    <div className="masonry-grid">
                        {galleryData.photos.map((photo) => {
                            const directUrl = getDirectImageUrl(photo.url);

                            return (
                                <div key={photo.id} className="masonry-item shadow-sm bg-white">
                                    {/* Image Wrapper for Lightbox Click */}
                                    <div 
                                        className="position-relative overflow-hidden"
                                        style={{ cursor: 'pointer' }}
                                        onClick={(e) => {
                                            // Grab the exact working URL directly from the screen!
                                            const imgElement = e.currentTarget.querySelector('img');
                                            if (imgElement) setSelectedImage(imgElement.src);
                                        }}
                                    >
                                        <img
                                            src={directUrl}
                                            alt="Guest Match"
                                            className="w-100 d-block"
                                            loading="lazy"
                                            onError={(e) => {
                                                const match = photo.url.match(/\/d\/([a-zA-Z0-9_-]+)/) || photo.url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
                                                const fallbackId = match ? match[1] : null;
                                                
                                                if (!fallbackId) return;

                                                // The Triple-Threat Fallback Chain
                                                if (!e.target.dataset.triedThumbnail) {
                                                    // Attempt 2: Google Thumbnail API
                                                    e.target.dataset.triedThumbnail = "true";
                                                    e.target.src = `https://drive.google.com/thumbnail?id=${fallbackId}&sz=w1000`;
                                                } else if (!e.target.dataset.triedProfile) {
                                                    // Attempt 3: Legacy Profile Trick
                                                    e.target.dataset.triedProfile = "true";
                                                    e.target.src = `https://googleusercontent.com/profile/picture/0${fallbackId}`;
                                                }
                                            }}
                                        />
                                        <div className="overlay d-flex justify-content-center align-items-center">
                                            <span className="text-white fw-bold tracking-wider" style={{ fontSize: '0.8rem', letterSpacing: '2px' }}>VIEW FULL</span>
                                        </div>
                                    </div>

                                    {/* Download Button Section */}
                                    <div className="p-3">
                                        <Button
                                            variant="dark"
                                            size="sm"
                                            className="w-100 rounded-pill fw-bold text-uppercase d-flex align-items-center justify-content-center gap-2"
                                            href={photo.url} // Original Drive link for High-Quality Download
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            <FaDownload /> Get HQ
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Container>

            {/* --- FULLSCREEN LIGHTBOX MODAL --- */}
            {selectedImage && (
                <div 
                    className="position-fixed top-0 start-0 w-100 h-100 d-flex justify-content-center align-items-center lightbox-overlay"
                    onClick={() => setSelectedImage(null)}
                >
                    <button 
                        className="position-absolute top-0 end-0 m-4 btn btn-dark bg-opacity-50 rounded-circle border-0 d-flex justify-content-center align-items-center" 
                        style={{ width: '45px', height: '45px', zIndex: 1060 }}
                        onClick={(e) => { e.stopPropagation(); setSelectedImage(null); }}
                    >
                        <FaTimes size={20} className="text-white" />
                    </button>
                    <img 
                        src={selectedImage} 
                        alt="Enlarged view" 
                        className="lightbox-image shadow-lg rounded-3" 
                        onClick={(e) => e.stopPropagation()} 
                        // No onError needed here because we passed the proven working link from the grid!
                    />
                </div>
            )}

            {/* --- CSS FOR MASONRY & LIGHTBOX --- */}
            <style dangerouslySetInnerHTML={{__html: `
                .masonry-grid {
                    column-count: 2; /* 2 columns on mobile */
                    column-gap: 1rem;
                }
                @media (min-width: 768px) { .masonry-grid { column-count: 3; column-gap: 1.5rem; } }
                @media (min-width: 992px) { .masonry-grid { column-count: 4; column-gap: 1.5rem; } }

                .masonry-item {
                    break-inside: avoid;
                    margin-bottom: 1rem;
                    border-radius: 16px;
                    overflow: hidden;
                    transform: translateZ(0); /* Fixes Safari clipping issues */
                }
                @media (min-width: 768px) { .masonry-item { margin-bottom: 1.5rem; } }

                .masonry-item img {
                    transition: transform 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94);
                }
                .masonry-item:hover img {
                    transform: scale(1.05);
                }

                .masonry-item .overlay {
                    position: absolute;
                    top: 0; left: 0; right: 0; bottom: 0;
                    background: rgba(0,0,0,0.4);
                    opacity: 0;
                    transition: opacity 0.3s ease;
                    pointer-events: none; /* Let the click pass through to the wrapper */
                }
                .masonry-item:hover .overlay {
                    opacity: 1;
                }

                .lightbox-overlay {
                    background: rgba(15, 23, 42, 0.95);
                    backdrop-filter: blur(8px);
                    z-index: 1050;
                    animation: fadeIn 0.2s ease-out;
                }
                .lightbox-image {
                    max-width: 95vw;
                    max-height: 90vh;
                    object-fit: contain;
                    animation: scaleUp 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
                }

                @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
                @keyframes scaleUp { from { transform: scale(0.9); opacity: 0; } to { transform: scale(1); opacity: 1; } }
            `}} />
        </div>
    );
};

export default GuestGallery;