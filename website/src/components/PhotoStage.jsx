import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const SLIDE_MS = 5600;

const PhotoStage = ({ photos = [], slides, soft = false, liveTo = "" }) => {
  const frames = (slides?.length ? slides : photos.filter(Boolean).map((url) => ({ url }))).filter((frame) => frame.url);
  const signature = frames.map((frame) => frame.url).join("|");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [signature]);

  useEffect(() => {
    if (frames.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % frames.length);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [signature, frames.length]);

  if (!frames.length) return null;
  const frame = frames[index % frames.length];
  const photo = <img key={`${index}-${frame.url}`} className={soft ? "stage-photo is-soft" : "stage-photo"} src={frame.url} alt="" />;
  return (
    <>
      {photo}
      {frames.length > 1 ? <div key={index} className="stage-bar" /> : null}
      {soft && frame.label && liveTo ? (
        <Link className="stage-live" to={liveTo}>
          <span>On campus now</span>
          <strong>{frame.label}</strong>
        </Link>
      ) : null}
    </>
  );
};

export default PhotoStage;
