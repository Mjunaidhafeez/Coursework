export const campusPhotoUrls = (site, lead, limit = 8) => {
  const urls = [];
  const push = (url) => {
    const value = String(url || "").trim();
    if (value && !urls.includes(value)) urls.push(value);
  };
  push(lead);
  push(site?.hero_image_url);
  (site?.gallery || []).forEach((item) => push(item.image_url));
  return urls.slice(0, limit);
};

export const activityFrames = (rows = []) =>
  rows.flatMap((item) => {
    const photos = itemImages(item);
    const slides = photos.length ? photos : [""];
    return slides.map((url, index) => ({
      key: `${item.id}-${index}`,
      url,
      item,
      count: slides.length,
      index,
    }));
  });

export const activitiesForPlace = (rows = [], place = "All") => {
  if (!place || place === "All") return rows;
  return rows.filter((item) => (item.places || []).includes(place));
};

export const usedPlaces = (rows = [], catalog = []) =>
  catalog.filter((place) => rows.some((item) => (item.places || []).includes(place.key)));

export const activityPhotoSlides = (rows, limit = 60) =>
  activityFrames(rows)
    .filter((frame) => frame.url)
    .slice(0, limit)
    .map((frame) => ({
      url: frame.url,
      label: frame.item?.title || "",
    }));

export const itemImages = (item) => {
  const urls = [];
  const push = (url) => {
    const value = String(url || "").trim();
    if (value && !urls.includes(value)) urls.push(value);
  };
  (item?.images || []).forEach(push);
  push(item?.image_url);
  (item?.image_urls || []).forEach(push);
  return urls;
};
