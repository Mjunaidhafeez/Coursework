import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { PlaceChips } from "../components/ActivityPlaces";
import PhotoLightbox from "../components/PhotoLightbox";
import PhotoStage from "../components/PhotoStage";
import { useSite } from "../context/SiteContext";
import { activitiesForPlace, activityPhotoSlides, campusPhotoUrls, itemImages } from "../utils/media";

const HomePage = () => {
  const { site } = useSite();
  const home = site.pages?.home || {};
  const latest = (site.announcements || []).slice(0, 3);
  const photos = (site.gallery || []).slice(0, 8);
  const faculty = (site.teachers || []).slice(0, 4);
  const vc = site.pages?.vc || {};
  const flags = site.page_flags || {};
  const counts = site.counts || {};
  const [photo, setPhoto] = useState(null);
  const [place, setPlace] = useState("All");
  const activityRows = flags.activities === false ? [] : site.activities || [];
  const placeOptions = site.activity_places || [];
  const activitySlides = useMemo(
    () => activityPhotoSlides(activitiesForPlace(activityRows, place)),
    [activityRows, place]
  );
  const campusSlides = useMemo(
    () => campusPhotoUrls(site, home.background_url).map((url) => ({ url })),
    [site, home.background_url]
  );
  const backdrop = activitySlides.length ? activitySlides : place === "All" ? campusSlides : [];

  return (
    <div>
      <section className={activitySlides.length ? "site-hero is-film" : "site-hero"}>
        <PhotoStage slides={backdrop} soft={Boolean(activitySlides.length)} liveTo="/activities" />
        <div className="site-wrap hero-copy">
          <p className="eyebrow">{site.tagline}</p>
          <h1>{home.hero_title || site.site_name}</h1>
          <p className="lead">{home.hero_subtitle}</p>
          <div className="hero-actions">
            {flags.admissions !== false ? (
              <Link className="btn-primary" to="/admissions">
                Admissions
              </Link>
            ) : null}
            {flags.programs !== false ? (
              <Link className="btn-ghost" to="/programs">
                Explore programmes
              </Link>
            ) : null}
            {site.show_login_button ? (
              <a className="btn-ghost" href={site.login_path || "/login"}>
                {site.login_label || "Login"}
              </a>
            ) : null}
          </div>
          <div className="album-row hero-places">
            <PlaceChips places={placeOptions} value={place} onChange={setPlace} tone="on-hero" />
          </div>
          {place !== "All" && !activitySlides.length ? <p className="lead">No activities in this section yet.</p> : null}
        </div>
      </section>
      {counts.students || counts.faculty || counts.programmes ? (
        <section className="stat-strip">
          <div className="site-wrap stat-strip-inner">
            <div>
              <strong>{counts.students || 0}</strong>
              <span>Students</span>
            </div>
            <div>
              <strong>{counts.faculty || 0}</strong>
              <span>Faculty</span>
            </div>
            <div>
              <strong>{counts.programmes || 0}</strong>
              <span>Programmes</span>
            </div>
          </div>
        </section>
      ) : null}
      <section className="site-wrap site-section">
        <div className="card-grid">
          {(home.highlights || []).map((item) => (
            <article key={item.title} className="card">
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>
      {flags.announcements !== false && latest.length ? (
        <section className="site-wrap site-section">
          <div className="section-head">
            <h2>Latest announcements</h2>
            <Link to="/announcements">View all</Link>
          </div>
          <div className="card-grid">
            {latest.map((item) => {
              const cover = itemImages(item)[0];
              return (
                <Link key={item.id} to={`/announcements/${item.id}`} className="card">
                  {cover ? <img src={cover} alt="" className="card-media" /> : null}
                  <h3>{item.title}</h3>
                  <p>{item.excerpt || item.body?.slice(0, 140)}</p>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
      {flags.teachers !== false && faculty.length ? (
        <section className="site-wrap site-section">
          <div className="section-head">
            <h2>Faculty highlights</h2>
            <Link to="/teachers">Meet the faculty</Link>
          </div>
          <div className="people-grid">
            {faculty.map((item) => (
              <article key={item.id} className="person-card">
                {item.photo_url ? <img src={item.photo_url} alt={item.name} /> : <div className="person-fallback">{(item.name || "?").trim().slice(0, 1) || "?"}</div>}
                <h3>{item.name}</h3>
                <p className="meta">{item.designation}</p>
                <p>{item.degrees}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      {flags.vc !== false && vc.body ? (
        <section className="site-wrap site-section vc-teaser">
          {vc.photo_url ? <img src={vc.photo_url} alt={vc.name} /> : null}
          <div>
            <p className="eyebrow">{vc.role}</p>
            <h2>{vc.title}</h2>
            <p>{vc.body.length > 240 ? `${vc.body.slice(0, 240)}…` : vc.body}</p>
            <Link to="/vc">Read the full message</Link>
          </div>
        </section>
      ) : null}
      {flags.gallery !== false && photos.length ? (
        <section className="site-wrap site-section">
          <div className="section-head">
            <h2>Campus gallery</h2>
            <Link to="/gallery">Open gallery</Link>
          </div>
          <div className="gallery-grid">
            {photos.map((item) => (
              <figure key={item.id} onClick={() => setPhoto({ url: item.image_url, title: item.title || item.album })}>
                <img src={item.image_url} alt={item.title || item.album} />
                {item.title ? <figcaption>{item.title}</figcaption> : null}
              </figure>
            ))}
          </div>
        </section>
      ) : null}
      <PhotoLightbox photo={photo} onClose={() => setPhoto(null)} />
    </div>
  );
};

export default HomePage;
