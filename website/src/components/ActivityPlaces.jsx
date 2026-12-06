import { Link } from "react-router-dom";

import { itemImages } from "../utils/media";

export const PlaceChips = ({ places, value, onChange, tone = "" }) => {
  if (!places.length) return null;
  const chip = (key, label) => (
    <button key={key} type="button" className={`chip${tone ? ` ${tone}` : ""}${value === key ? " is-on" : ""}`} onClick={() => onChange(key)}>
      {label}
    </button>
  );
  return (
    <>
      {chip("All", "All")}
      {places.map((place) => chip(place.key, place.label))}
    </>
  );
};

export const ActivityRail = ({ rows, label }) => {
  if (!rows.length) return null;
  return (
    <section className="site-wrap activity-rail">
      <div className="section-head">
        <h2>{label}</h2>
        <Link to="/activities">All activities</Link>
      </div>
      <div className="rail-row">
        {rows.map((item) => {
          const cover = itemImages(item)[0];
          return (
            <article key={item.id} className="rail-card">
              {cover ? <img src={cover} alt="" /> : <div className="rail-blank" />}
              <div>
                <p className="meta">{[item.posted_on, item.semester, item.class_name].filter(Boolean).join(" · ")}</p>
                <h3>{item.title}</h3>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
