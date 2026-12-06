import { useEffect, useState } from "react";

const SLIDE_MS = 5600;

const PhotoStage = ({ photos = [] }) => {
  const urls = photos.filter(Boolean);
  const signature = urls.join("|");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [signature]);

  useEffect(() => {
    if (urls.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % urls.length);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [signature, urls.length]);

  if (!urls.length) return null;
  const url = urls[index % urls.length];
  return (
    <>
      <img key={`${index}-${url}`} className="stage-photo" src={url} alt="" />
      {urls.length > 1 ? <div key={index} className="stage-bar" /> : null}
    </>
  );
};

export default PhotoStage;
