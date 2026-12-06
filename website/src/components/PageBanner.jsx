import { useMemo } from "react";

import { useSite } from "../context/SiteContext";
import { activitiesForPlace, activityPhotoSlides, campusPhotoUrls } from "../utils/media";
import { ActivityRail } from "./ActivityPlaces";
import PhotoStage from "./PhotoStage";

const PageBanner = ({ kicker, title, intro, image, place = "" }) => {
  const { site } = useSite();
  const catalog = site.activity_places || [];
  const matched = useMemo(() => activitiesForPlace(site.activities || [], place), [site.activities, place]);
  const ownSlides = useMemo(() => (place ? activityPhotoSlides(matched) : []), [place, matched]);
  const campusSlides = useMemo(
    () => campusPhotoUrls(site, image).map((url) => ({ url })),
    [site, image]
  );
  const slides = ownSlides.length ? ownSlides : campusSlides;
  const placeLabel = catalog.find((item) => item.key === place)?.label || "Campus";

  return (
    <>
      <section className={ownSlides.length ? "page-banner is-film" : "page-banner"}>
        <PhotoStage slides={slides} soft={Boolean(ownSlides.length)} liveTo={ownSlides.length ? `/activities?place=${place}` : ""} />
        <div className="site-wrap">
          {kicker ? <p className="eyebrow">{kicker}</p> : null}
          <h1>{title}</h1>
          {intro ? <p className="lead">{intro}</p> : null}
        </div>
      </section>
      {place ? <ActivityRail rows={matched} label={`${placeLabel} on campus`} /> : null}
    </>
  );
};

export default PageBanner;
