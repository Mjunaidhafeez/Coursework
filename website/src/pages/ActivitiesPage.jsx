import { useMemo, useState } from "react";

import CampusStory from "../components/CampusStory";
import PageBanner from "../components/PageBanner";
import PhotoLightbox from "../components/PhotoLightbox";
import { useSite } from "../context/SiteContext";

const ActivitiesPage = () => {
  const { site } = useSite();
  const page = site.pages?.activities || {};
  const rows = site.activities || [];
  const semesters = useMemo(() => ["All", ...new Set(rows.map((item) => item.semester).filter(Boolean))], [rows]);
  const [semester, setSemester] = useState("All");
  const [photo, setPhoto] = useState(null);
  const visible = rows.filter((item) => semester === "All" || item.semester === semester);

  return (
    <div>
      <PageBanner kicker="Campus diary" title={page.title || "Activities"} intro={page.intro} image={page.background_url} />
      <div className="site-wrap site-wide site-section">
        <div className="album-row">
          {semesters.map((name) => (
            <button key={name} type="button" className={semester === name ? "chip is-on" : "chip"} onClick={() => setSemester(name)}>
              {name === "All" ? "All posts" : name}
            </button>
          ))}
        </div>
        {visible.length ? (
          <div className="story-list">
            {visible.map((item, index) => (
              <CampusStory key={item.id} item={item} featured={index === 0} onOpen={setPhoto} />
            ))}
          </div>
        ) : (
          <p className="empty-note">Activities will appear here once they are published from Website settings.</p>
        )}
      </div>
      <PhotoLightbox photo={photo} onClose={() => setPhoto(null)} />
    </div>
  );
};

export default ActivitiesPage;
