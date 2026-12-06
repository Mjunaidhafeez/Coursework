import { useEffect, useMemo, useState } from "react";

import { useSearchParams } from "react-router-dom";

import { PlaceChips } from "../components/ActivityPlaces";
import PhotoLightbox from "../components/PhotoLightbox";
import { useSite } from "../context/SiteContext";
import { activitiesForPlace, activityFrames } from "../utils/media";

const SLIDE_MS = 4200;

const ActivitiesPage = () => {
  const { site } = useSite();
  const page = site.pages?.activities || {};
  const rows = site.activities || [];
  const [params] = useSearchParams();
  const semesters = useMemo(() => ["All", ...new Set(rows.map((item) => item.semester).filter(Boolean))], [rows]);
  const placeOptions = site.activity_places || [];
  const [semester, setSemester] = useState("All");
  const [place, setPlace] = useState(params.get("place") || "All");
  const [frameIndex, setFrameIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [photo, setPhoto] = useState(null);
  const visible = useMemo(
    () => activitiesForPlace(rows, place).filter((item) => semester === "All" || item.semester === semester),
    [rows, semester, place]
  );
  const frames = useMemo(() => activityFrames(visible), [visible]);
  const frame = frames[frameIndex] || null;

  useEffect(() => {
    setFrameIndex(0);
  }, [semester, place]);

  useEffect(() => {
    if (paused || photo || frames.length < 2) return undefined;
    const timer = window.setInterval(() => {
      setFrameIndex((current) => (current + 1) % frames.length);
    }, SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [paused, photo, frames.length, semester, place]);

  const step = (direction) => {
    if (!frames.length) return;
    setFrameIndex((current) => (current + direction + frames.length) % frames.length);
  };

  return (
    <div>
      <section
        className="reel"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {frame?.url ? (
          <img key={frame.key} className="reel-photo" src={frame.url} alt="" />
        ) : (
          <div key={frame?.key || "empty"} className="reel-photo is-blank" />
        )}
        <div className="reel-top">
          <div className="reel-filters">
            <div className="album-row">
              {semesters.map((name) => (
                <button key={name} type="button" className={semester === name ? "chip is-on" : "chip"} onClick={() => setSemester(name)}>
                  {name === "All" ? "All posts" : name}
                </button>
              ))}
            </div>
            <div className="album-row">
              <PlaceChips places={placeOptions} value={place} onChange={setPlace} />
            </div>
          </div>
          <p className="reel-count">{frames.length ? `${frameIndex + 1} / ${frames.length}` : page.title || "Activities"}</p>
        </div>
        {frame ? (
          <div className="reel-copy">
            <p className="story-kicker">
              {[frame.item.posted_on, frame.item.semester, frame.item.class_name].filter(Boolean).join(" · ")}
              {frame.count > 1 ? ` · ${frame.index + 1} of ${frame.count}` : ""}
            </p>
            <h1>{frame.item.title}</h1>
            {frame.item.body ? <p>{frame.item.body}</p> : null}
            <div className="reel-actions">
              {frame.url ? (
                <button type="button" className="btn-primary" onClick={() => setPhoto({ url: frame.url, title: frame.item.title })}>
                  Open photo
                </button>
              ) : null}
              <button type="button" className="btn-ghost" onClick={() => step(-1)}>Previous</button>
              <button type="button" className="btn-ghost" onClick={() => step(1)}>Next</button>
            </div>
          </div>
        ) : (
          <div className="reel-copy">
            <h1>{page.title || "Activities"}</h1>
            <p>Activities will appear here once they are published from Website settings.</p>
          </div>
        )}
        {frames.length > 1 && !paused && !photo ? <div key={frameIndex} className="reel-bar" /> : null}
      </section>
      <PhotoLightbox photo={photo} onClose={() => setPhoto(null)} />
    </div>
  );
};

export default ActivitiesPage;
