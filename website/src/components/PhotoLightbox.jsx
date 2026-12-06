const PhotoLightbox = ({ photo, onClose }) => {
  if (!photo?.url) return null;
  return (
    <button type="button" className="lightbox" onClick={onClose} aria-label="Close photo">
      <img src={photo.url} alt={photo.title || ""} />
      {photo.title ? <span>{photo.title}</span> : null}
    </button>
  );
};

export default PhotoLightbox;
