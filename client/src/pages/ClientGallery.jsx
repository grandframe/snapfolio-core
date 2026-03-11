import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Container, Spinner, Card } from 'react-bootstrap';
import { FaCameraRetro, FaTimes } from 'react-icons/fa';

const ClientGallery = () => {
    const { eventId } = useParams();
    const [galleryData, setGalleryData] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    
    // NEW: State for the Fullscreen Lightbox
    const [selectedImage, setSelectedImage] = useState(null);

    useEffect(() => {
        const fetchGallery = async () => {
            try {
                const response = await fetch(`${import.meta.env.VITE_API_URL}/api/public/events/${eventId}/gallery`);
                const data = await response.json();
                
                if (!response.ok) throw new Error(data.error || 'Failed to load gallery');
                
                setGalleryData(data);
            } catch (err) {
                setError(err.message);
            } finally {
                setIsLoading(false);
            }
        };

        fetchGallery();
    }, [eventId]);

    // Handle closing the lightbox with the Escape key
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setSelectedImage(null);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    if (isLoading) {
        return (
            <div className="d-flex flex-column align-items-center justify-content-center vh-100 bg-light">
                <Spinner animation="grow" variant="dark" className="mb-3" />
                <h5 className="fw-bold text-muted tracking-wider text-uppercase" style={{ fontSize: '0.9rem'}}>Loading Collection</h5>
            </div>
        );
    }

    if (error || !galleryData) {
        return (
            <div className="d-flex align-items-center justify-content-center vh-100 bg-light text-center">
                <div>
                    <h3 className="fw-bold text-dark">Collection Unavailable</h3>
                    <p className="text-muted">{error || "This gallery link is invalid or has expired."}</p>
                </div>
            </div>
        );
    }

   // --- BULLETPROOF Google Drive Link Translator ---
    const getDirectImageUrl = (driveUrl) => {
        if (!driveUrl) return '';
        const match = driveUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || driveUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const fileId = match ? match[1] : null;
        
        // The legacy 'uc' endpoint is the most reliable for public embeds
        return fileId ? `https://drive.google.com/uc?export=view&id=${fileId}` : driveUrl;
    };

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
                <Container className="py-4 position-relative" style={{ zIndex: 2 }}>
                    <div 
                        className="d-inline-flex justify-content-center align-items-center rounded-circle mb-3 shadow-lg"
                        style={{ width: '70px', height: '70px', backgroundColor: galleryData.brandColor || '#3b82f6' }}
                    >
                        <FaCameraRetro size={30} className="text-white" />
                    </div>
                    <h1 className="fw-bold mb-2 display-4 tracking-tight" style={{ letterSpacing: '-1px' }}>
                        {galleryData.eventName}
                    </h1>
                    <p className="mb-0 fs-5 text-white-50 font-serif fst-italic">
                        Captured by <span className="text-white fw-semibold">{galleryData.watermarkText || galleryData.studioName}</span>
                    </p>
                </Container>
            </div>

            <Container fluid className="px-md-5">
                <div className="d-flex justify-content-between align-items-center mb-4 pb-2 border-bottom">
                    <h4 className="fw-bold m-0 text-dark">Complete Collection</h4>
                    <span className="badge rounded-pill px-3 py-2 fs-6 shadow-sm" style={{ backgroundColor: galleryData.brandColor || '#0f172a', color: '#fff' }}>
                        {galleryData.photos.length} Photos
                    </span>
                </div>

                {galleryData.photos.length === 0 ? (
                    // PREMIUM EMPTY STATE
                    <Card className="border-0 shadow-sm rounded-4 text-center py-5 bg-white">
                        <Card.Body className="py-5">
                            <h5 className="text-dark fw-bold mb-2">No photos uploaded yet</h5>
                            <p className="text-muted small mx-auto" style={{ maxWidth: '400px' }}>
                                The photographer is currently preparing and curating this collection. Please check back later!
                            </p>
                        </Card.Body>
                    </Card>
                ) : (
                    // TRUE MASONRY GRID
                    <div className="masonry-grid">
                        {galleryData.photos.map((photo) => {
                            // Convert the URL right here before rendering
                            const directUrl = getDirectImageUrl(photo.url);
                            
                           return (
                                <div 
                                    key={photo.id} 
                                    className="masonry-item shadow-sm"
                                    onClick={(e) => {
                                        // THE TRICK: Grab the exact working URL directly from the image on the screen!
                                        const imgElement = e.currentTarget.querySelector('img');
                                        if (imgElement) setSelectedImage(imgElement.src);
                                    }}
                                >
                                    <img 
                                        src={directUrl}
                                        alt="Event capture" 
                                        loading="lazy"
                                        onError={(e) => {
                                            const match = photo.url.match(/\/d\/([a-zA-Z0-9_-]+)/) || photo.url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
                                            const fallbackId = match ? match[1] : null;
                                            
                                            // Fallback to lh3 content network if the uc endpoint is rate-limited
                                            if (fallbackId && !e.target.src.includes('lh3.googleusercontent')) {
                                                e.target.src = `https://lh3.googleusercontent.com/d/${fallbackId}=w1000`;
                                            }
                                        }}
                                    />
                                    {/* Soft dark overlay on hover */}
                                    <div className="overlay d-flex justify-content-center align-items-center">
                                        <span className="text-white fw-bold tracking-wider" style={{ fontSize: '0.8rem', letterSpacing: '2px' }}>VIEW FULL</span>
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
                        onError={(e) => {
                            // Extract the ID from whichever URL was passed in
                            const match = selectedImage.match(/\/d\/([a-zA-Z0-9_-]+)/) || selectedImage.match(/[?&]id=([a-zA-Z0-9_-]+)/);
                            const fallbackId = match ? match[1] : null;
                            
                            // FIX: Removed the invalid "=w1000" from the end of the profile URL!
                            if (fallbackId && !e.target.src.includes('googleusercontent.com/profile')) {
                                e.target.src = `https://googleusercontent.com/profile/picture/0${fallbackId}`;
                            }
                        }}
                    />
                </div>
            )}

            {/* --- CSS FOR MASONRY & LIGHTBOX --- */}
            <style dangerouslySetInnerHTML={{__html: `
                /* CSS Columns for True Masonry */
                .masonry-grid {
                    column-count: 1;
                    column-gap: 1.5rem;
                }
                @media (min-width: 576px) { .masonry-grid { column-count: 2; } }
                @media (min-width: 768px) { .masonry-grid { column-count: 3; } }
                @media (min-width: 992px) { .masonry-grid { column-count: 4; } }

                .masonry-item {
                    break-inside: avoid;
                    margin-bottom: 1.5rem;
                    cursor: pointer;
                    overflow: hidden;
                    border-radius: 12px;
                    position: relative;
                    background-color: #f8f9fa; /* Placeholder color before image loads */
                }

                .masonry-item img {
                    width: 100%;
                    display: block;
                    transition: transform 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94);
                }

                .masonry-item:hover img {
                    transform: scale(1.04);
                }

                .masonry-item .overlay {
                    position: absolute;
                    top: 0; left: 0; right: 0; bottom: 0;
                    background: rgba(0,0,0,0.3);
                    opacity: 0;
                    transition: opacity 0.3s ease;
                }

                .masonry-item:hover .overlay {
                    opacity: 1;
                }

                /* Lightbox Styling */
                .lightbox-overlay {
                    background: rgba(15, 23, 42, 0.95);
                    backdrop-filter: blur(8px);
                    z-index: 1050;
                    animation: fadeIn 0.2s ease-out;
                }

                .lightbox-image {
                    max-width: 90vw;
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

export default ClientGallery;