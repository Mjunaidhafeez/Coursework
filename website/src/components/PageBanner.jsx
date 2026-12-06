import { useMemo } from "react";

import { useSite } from "../context/SiteContext";
import { campusPhotoUrls } from "../utils/media";
import PhotoStage from "./PhotoStage";

const PageBanner = ({ kicker, title, intro, image }) => {
  const { site } = useSite();
  const photos = useMemo(() => campusPhotoUrls(site, image), [site, image]);

  return (
    <section className="page-banner">
      <PhotoStage photos={photos} />
      <div className="site-wrap">
        {kicker ? <p className="eyebrow">{kicker}</p> : null}
        <h1>{title}</h1>
        {intro ? <p className="lead">{intro}</p> : null}
      </div>
    </section>
  );
};

export default PageBanner;
